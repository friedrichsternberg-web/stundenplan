/* =========================================================================
   Regeln für die Word-Datei

   bausteine/word_lesen.js macht aus der Datei eine Liste von Blöcken. Hier
   wird daraus gerechnet: Was steht auf welcher Seite, welche Kapitel gibt
   es, wie lang sind sie, und was ändert sich dadurch in der Gliederung?

   Ein Block ist ein Absatz oder eine Tabelle:
     { art: "absatz", id, ebene, vorlage, nummer, teile: [Teil, …] }
     { art: "tabelle", zeilen: [[{ bloecke: [Block, …] }, …], …] }
   ebene ist 0 für "Überschrift 1", 1 für "Überschrift 2", null für Text.
   Ein Teil ist { art: "text", text, … }, { art: "bild", hoehe, … } oder
   eine Marke: "seite" (hier begann beim letzten Speichern in Word eine
   neue Seite) und "seitenumbruch" (ein von Hand gesetzter Umbruch).

   Braucht seitenRunden, rolleVon und gliederungBaum aus den anderen
   Regeldateien. Getestet in tests/test_ba_word_regeln.js.
   ========================================================================= */

"use strict";

/* Diese Überschriften gehören zur Arbeit, aber nicht zum Haupttext. Sie
   zählen nicht zu den 40 bis 50 Seiten und kommen nicht in die Gliederung. */
const WORD_RAHMENTEILE = /^(\S*verzeichnis(se)?\b|verzeichnis der |inhalt$|quellen$|literatur$|anhang|anlagen?\b|ehrenwörtliche|eidesstattliche|selbstständigkeits|sperrvermerk|abstract\b|vorwort|danksagung|glossar)/i;


/* -------------------------------------------------------------------------
   Seiten
   ------------------------------------------------------------------------- */

function wordEnthaelt(bloecke, art) {
  return bloecke.some(block => block.art === "tabelle"
    ? block.zeilen.some(zeile => zeile.some(zelle => wordEnthaelt(zelle.bloecke, art)))
    : block.teile.some(teil => teil.art === art));
}

function wordZaehlen(bloecke, art) {
  return bloecke.reduce((summe, block) => summe + (block.art === "tabelle"
    ? block.zeilen.reduce((zeilen, zeile) => zeilen + wordWechselInZeile(zeile, art), 0)
    : block.teile.filter(teil => teil.art === art).length), 0);
}

/* Läuft eine Tabellenzeile über zwei Seiten, steht die Marke in jeder ihrer
   Zellen. Es ist trotzdem nur ein Seitenwechsel. */
function wordWechselInZeile(zeile, art) {
  return Math.max(0, ...zeile.map(zelle => wordZaehlen(zelle.bloecke, art)));
}

/* Word merkt sich beim Speichern, wo Seiten beginnen. Diese Marken fehlen
   zum Beispiel in Dateien aus Google Docs. */
const wordSeitenGenau = bloecke => wordEnthaelt(bloecke, "seite");

/* Verteilt die Blöcke auf Seiten: [[Block, …], [Block, …], …]. Ohne die
   Marken von Word gelten die Umbrüche von Hand. */
function wordSeiten(bloecke) {
  const marke = wordSeitenGenau(bloecke) ? "seite" : "seitenumbruch";
  const seiten = [[]];
  const ablegen = block => seiten[seiten.length - 1].push(block);

  for (const block of bloecke) {
    if (block.art === "tabelle") {
      let stueck = { ...block, zeilen: [] };
      for (const zeile of block.zeilen) {
        const wechsel = wordWechselInZeile(zeile, marke);
        if (wechsel) {
          if (stueck.zeilen.length) ablegen(stueck);
          for (let mal = 0; mal < wechsel; mal++) seiten.push([]);
          stueck = { ...block, zeilen: [] };
        }
        stueck.zeilen.push(zeile);
      }
      if (stueck.zeilen.length) ablegen(stueck);
      continue;
    }

    if (marke === "seitenumbruch" && block.neueSeite && seiten[seiten.length - 1].length) seiten.push([]);
    // Ein Absatz über den Seitenrand wird geteilt. Der zweite Teil ist als
    // Fortsetzung markiert, damit er später wieder zum ersten gehört.
    let stueck = { ...block, teile: [] };
    let geteilt = false;
    for (const teil of block.teile) {
      if (teil.art !== marke) { stueck.teile.push(teil); continue; }
      if (stueck.teile.length) { ablegen(stueck); geteilt = true; }
      seiten.push([]);
      stueck = { ...block, teile: [], fortsetzung: geteilt };
    }
    if (stueck.teile.length || !block.teile.length) ablegen(stueck);
  }
  return seiten;
}

/* Wie viel Platz braucht ein Block ungefähr, gemessen in Zeichen? Damit wird
   geschätzt, auf welcher Höhe einer Seite eine Überschrift steht. Eine
   Zeile fasst etwa 80 Zeichen und ist mit Abstand etwa 20 Punkt hoch. */
function wordPlatz(block) {
  if (block.art === "tabelle") {
    return block.zeilen.reduce((summe, zeile) =>
      summe + 40 + Math.max(0, ...zeile.map(zelle => zelle.bloecke.reduce((zellen, innen) => zellen + wordPlatz(innen), 0))), 0);
  }
  return 40 + block.teile.reduce((summe, teil) =>
    summe + (teil.art === "text" ? teil.text.length : teil.art === "bild" ? (teil.hoehe || 200) * 4 : 0), 0);
}


/* -------------------------------------------------------------------------
   Kapitel
   ------------------------------------------------------------------------- */

/* Der Titel ohne getippte Nummer: "2.1 Crowding" wird zu "Crowding", aber
   nur, wenn die Nummer wirklich die des Kapitels ist. So bleibt der Titel
   "7 Thesen" ganz. */
function wordTitel(text, nummer) {
  const titel = text.replace(/\s+/g, " ").trim();
  const getippt = titel.match(/^(\d+(?:\.\d+)*)\.?\s+(\S.*)$/);
  return getippt && getippt[1] === nummer ? getippt[2] : titel;
}

function wordAbsatzText(block) {
  return block.teile.map(teil => teil.art === "text" ? teil.text : ["tab", "zeile"].includes(teil.art) ? " " : "").join("");
}

/* Alle Überschriften mit Länge. "seitenGesamt" ist die Zahl aus Word, null
   wenn sie fehlt. "genau" sagt, ob die Seiten von Word stammen; sonst wird
   nach Textmenge geschätzt. Ergebnis je Überschrift:
     stelle   die wievielte Überschrift der Datei
     id, titel, ebene, nummer
     eltern   stelle des Oberkapitels oder null
     haupttext false bei Verzeichnissen, Anhang und Ähnlichem
     seiten   Länge auf eine Nachkommastelle, null wenn unbekannt

   Bei Oberkapiteln ist "seiten" die Summe der Unterpunkte, so rechnet auch
   die Gliederung. Text zwischen "2" und "2.1" zählt deshalb bei 2.1 mit,
   sonst ginge er in der Summe verloren. */
function wordKapitel(seiten, seitenGesamt, genau) {
  const alleBloecke = seiten.flat();
  if (!alleBloecke.length) return [];

  // Wo steht jede Überschrift, gemessen in Seiten ab dem Anfang?
  const platzGesamt = alleBloecke.reduce((summe, block) => summe + wordPlatz(block), 0);
  const laengeGemessen = genau ? seiten.length : platzGesamt;
  // Weichen Marken und Seitenzahl aus Word voneinander ab, gilt die Zahl.
  const massstab = seitenGesamt ? seitenGesamt / laengeGemessen : genau ? 1 : null;

  const ueberschriften = [];
  let platzDavor = 0;
  seiten.forEach((bloecke, seite) => {
    const platzDerSeite = bloecke.reduce((summe, block) => summe + wordPlatz(block), 0);
    let platzAufSeite = 0;
    for (const block of bloecke) {
      const text = block.art === "absatz" && block.ebene !== null && !block.fortsetzung ? wordAbsatzText(block) : "";
      if (text.trim()) {
        const gemessen = genau ? seite + platzAufSeite / platzDerSeite : platzDavor + platzAufSeite;
        ueberschriften.push({ block, text, beginn: massstab === null ? null : gemessen * massstab });
      }
      platzAufSeite += wordPlatz(block);
    }
    platzDavor += platzDerSeite;
  });
  const ende = massstab === null ? null : laengeGemessen * massstab;

  // Oberkapitel ist die letzte Überschrift davor mit kleinerer Ebene. Das
  // geht auch, wenn eine Ebene übersprungen wurde.
  const offen = [];
  const zaehler = new Map();
  const ergebnis = ueberschriften.map(({ block, text, beginn }, stelle) => {
    while (offen.length && offen[offen.length - 1].wordEbene >= block.ebene) offen.pop();
    const eltern = offen.length ? offen[offen.length - 1] : null;
    const haupttext = eltern ? eltern.haupttext : !WORD_RAHMENTEILE.test(text.trim().replace(/^[\d.]+\s+/, ""));
    let nummer = "";
    if (haupttext) {
      const schluessel = eltern ? eltern.stelle : null;
      zaehler.set(schluessel, (zaehler.get(schluessel) || 0) + 1);
      nummer = (eltern ? eltern.nummer + "." : "") + zaehler.get(schluessel);
    }
    const naechste = ueberschriften[stelle + 1];
    const kapitel = {
      stelle, id: block.id || null, titel: wordTitel(text, nummer), nummer, haupttext,
      ebene: offen.length, wordEbene: block.ebene, eltern: eltern ? eltern.stelle : null,
      seiten: beginn === null ? null : (naechste ? naechste.beginn : ende) - beginn,
    };
    offen.push(kapitel);
    return kapitel;
  });

  // Text direkt unter einem Oberkapitel zum ersten Unterpunkt rechnen, von
  // oben nach unten. Danach von unten nach oben die Summen bilden.
  const kinder = kapitel => ergebnis.filter(anderes => anderes.eltern === kapitel.stelle);
  for (const kapitel of ergebnis) {
    const erstes = kinder(kapitel)[0];
    if (erstes && kapitel.seiten !== null) { erstes.seiten += kapitel.seiten; kapitel.seiten = 0; }
  }
  for (const kapitel of [...ergebnis].reverse()) {
    if (kapitel.seiten === null) continue;
    const unterpunkte = kinder(kapitel);
    kapitel.seiten = seitenRunden(unterpunkte.length
      ? unterpunkte.reduce((summe, unterpunkt) => summe + unterpunkt.seiten, 0)
      : kapitel.seiten);
  }
  return ergebnis;
}

/* Der Fließtext eines Kapitels samt Unterpunkten für den Stilcheck, ein
   Absatz je Zeile. Ohne Überschriften, Beschriftungen und Tabellen. */
function wordKapitelText(seiten, stelle) {
  const absaetze = [];
  let zaehler = -1;
  let grenze = null;
  for (const block of seiten.flat()) {
    if (block.art !== "absatz") continue;
    if (block.ebene !== null) {
      if (block.fortsetzung || !wordAbsatzText(block).trim()) continue;
      zaehler++;
      if (zaehler === stelle) grenze = block.ebene;
      else if (grenze !== null && block.ebene <= grenze) break;
      continue;
    }
    if (grenze === null || block.vorlage !== "text") continue;
    const text = wordAbsatzText(block);
    if (block.fortsetzung && absaetze.length) absaetze[absaetze.length - 1] += text;
    else absaetze.push(text);
  }
  return absaetze.map(text => text.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}


/* -------------------------------------------------------------------------
   Abgleich mit der Gliederung

   Titel, Reihenfolge, Ebene und Ist-Seiten kommen aus Word. Soll-Seiten,
   Status und Rolle gehören der App und bleiben. Gelöscht wird nie: Fehlt
   ein Kapitel in Word, steht es in "fehlt" und behält seine Einträge.
   ------------------------------------------------------------------------- */

const wordVergleichstitel = titel => String(titel || "").toLowerCase().replace(/\s+/g, " ").trim();

/* "neueKennung" liefert eine frische Kennung. Ergebnis:
     zeilen     vollständige Zeilen für ba_gliederung, die sich ändern
     neu        Titel der neuen Kapitel
     fehlt      Punkte der App, die nicht in Word stehen
     zuordnung  stelle in Word → Kennung in der App */
function wordAbgleich(kapitel, punkte, neueKennung) {
  const haupttext = kapitel.filter(eintrag => eintrag.haupttext);
  const frei = new Set(gliederungBaum(punkte).map(({ punkt }) => punkt));
  // Punkte, deren Oberkapitel fehlt, stehen nicht im Baum, zählen aber mit.
  for (const punkt of punkte) frei.add(punkt);

  // Erst über die Kennung aus Word, dann über den Titel.
  const gefunden = new Map();
  const suchen = passt => {
    for (const eintrag of haupttext) {
      if (gefunden.has(eintrag.stelle)) continue;
      const punkt = [...frei].find(anderer => passt(eintrag, anderer));
      if (!punkt) continue;
      gefunden.set(eintrag.stelle, punkt);
      frei.delete(punkt);
    }
  };
  suchen((eintrag, punkt) => eintrag.id !== null && punkt.word_id === eintrag.id);
  suchen((eintrag, punkt) => wordVergleichstitel(punkt.titel) === wordVergleichstitel(eintrag.titel));

  const zuordnung = new Map();
  const zeilen = [];
  const neu = [];
  const positionen = new Map();
  const naechstePosition = eltern => {
    positionen.set(eltern, (positionen.get(eltern) || 0) + 1);
    return positionen.get(eltern);
  };
  /* Merkt die ganze Zeile vor, wenn sich etwas ändert. Die Datenbank liefert
     Seiten mal als 2.5 und mal als "2.5"; verglichen wird die Zahl. */
  const ZAHLENFELDER = ["position", "soll_seiten", "ist_seiten"];
  const FELDER = ["parent_id", "titel", "status", "rolle", "word_id", ...ZAHLENFELDER];
  const wert = (quelle, feld) => {
    const inhalt = quelle[feld] ?? null;
    return inhalt !== null && ZAHLENFELDER.includes(feld) ? Number(inhalt) : inhalt;
  };
  function vormerken(punkt, werte) {
    const zeile = Object.fromEntries(FELDER.map(feld => [feld, wert(feld in werte ? werte : punkt, feld)]));
    if (FELDER.some(feld => zeile[feld] !== wert(punkt, feld))) zeilen.push({ id: punkt.id, ...zeile });
  }

  for (const eintrag of haupttext) {
    const vorhanden = gefunden.get(eintrag.stelle);
    const punkt = vorhanden || { id: neueKennung(), soll_seiten: null, ist_seiten: 0, status: "offen" };
    zuordnung.set(eintrag.stelle, punkt.id);
    const parent_id = eintrag.eltern === null ? null : zuordnung.get(eintrag.eltern);
    vormerken(punkt, {
      parent_id,
      position: naechstePosition(parent_id),
      titel: eintrag.titel,
      ist_seiten: eintrag.seiten === null ? punkt.ist_seiten : eintrag.seiten,
      rolle: vorhanden ? punkt.rolle : rolleVon({ titel: eintrag.titel }, eintrag.ebene),
      word_id: eintrag.id === null ? punkt.word_id ?? null : eintrag.id,
    });
    if (!vorhanden) neu.push(eintrag.titel);
  }

  // Was nicht in Word steht, rückt hinter die Kapitel aus Word. Stand es
  // früher dort, hat es jetzt keine Seiten mehr.
  const fehlt = [...frei];
  for (const punkt of fehlt) {
    vormerken(punkt, {
      position: naechstePosition(punkt.parent_id || null),
      ist_seiten: punkt.word_id ? 0 : punkt.ist_seiten,
    });
  }
  return { zeilen, neu, fehlt, zuordnung };
}


/* -------------------------------------------------------------------------
   In Word öffnen

   Eine Webseite darf Word nur mit einer Internetadresse starten, nicht mit
   einem Pfad auf der Festplatte. Diese Adresse hat jede Datei in OneDrive.
   Word gibt sie unter Datei > Informationen > Pfad kopieren heraus.
   ------------------------------------------------------------------------- */

/* Prüft, was aus Word kopiert wurde. Ergebnis: { adresse } oder { fehler }. */
function wordAdressePruefen(eingabe) {
  const text = eingabe.trim().replace(/^["„“]+|["“”]+$/g, "").trim();
  if (/^([a-z]:\\|\\\\|\/|file:)/i.test(text)) return { fehler: "Das ist ein Pfad auf dem PC. Die Datei muss in OneDrive liegen." };
  let adresse;
  try { adresse = new URL(text); } catch { return { fehler: "Das ist keine Adresse. Bitte den Pfad aus Word einfügen." }; }
  if (adresse.protocol !== "https:") return { fehler: "Die Adresse muss mit https:// beginnen." };
  // Ein Freigabelink führt in den Browser, nicht zur Datei.
  if (!/\.docx$/i.test(adresse.pathname)) return { fehler: "Das ist ein Freigabelink. Bitte in Word „Pfad kopieren“ verwenden." };
  // "?web=1" würde Word im Browser öffnen.
  return { adresse: adresse.origin + adresse.pathname.replaceAll("|", "%7C") };
}

/* Mit "ofe" öffnet Word die Datei zum Bearbeiten, "u" kündigt die Adresse an. */
const wordStartlink = adresse => "ms-word:ofe|u|" + adresse;
