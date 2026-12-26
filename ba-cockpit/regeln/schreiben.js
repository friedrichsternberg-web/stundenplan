/* =========================================================================
   Regeln für das Modul Schreiben

   Reine Berechnungen ohne Oberfläche:
   - Gliederung: Nummerierung und die Regeln des Leitfadens
   - Stilcheck: markiert nach festen Regeln, schreibt nichts um
   - Selbstcheck: Ampel je Bewertungsfeld

   Getestet in tests/test_ba_schreiben_regeln.js.
   ========================================================================= */

"use strict";

const GLIEDERUNG_STATUS = [
  ["offen", "offen"],
  ["entwurf", "Entwurf"],
  ["ueberarbeitet", "überarbeitet"],
  ["fertig", "fertig"],
];

const GLIEDERUNG_ROLLEN = [
  ["normal", "normal"],
  ["einleitung", "Einleitung"],
  ["schluss", "Schluss"],
];

const AMPELN = [
  ["gruen", "grün"],
  ["gelb", "gelb"],
  ["rot", "rot"],
];


/* -------------------------------------------------------------------------
   Gliederung

   Jeder Punkt kennt seinen übergeordneten Punkt (parent_id) und seine
   Stelle darin (position). Daraus entsteht die Reihenfolge von oben nach
   unten und die Nummer wie "2.3.1".
   ------------------------------------------------------------------------- */

function gliederungBaum(punkte) {
  const kinderVon = new Map();
  for (const punkt of punkte) {
    const schluessel = punkt.parent_id || "";
    if (!kinderVon.has(schluessel)) kinderVon.set(schluessel, []);
    kinderVon.get(schluessel).push(punkt);
  }
  for (const kinder of kinderVon.values()) {
    kinder.sort((erster, zweiter) =>
      (erster.position || 0) - (zweiter.position || 0)
      || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || ""));
  }

  const ergebnis = [];
  function durchlaufen(elternKennung, vorsatz, ebene) {
    (kinderVon.get(elternKennung) || []).forEach((punkt, stelle) => {
      const nummer = vorsatz + (stelle + 1);
      const kinder = (kinderVon.get(punkt.id) || []).length;
      ergebnis.push({ punkt, nummer, ebene, kinder });
      durchlaufen(punkt.id, nummer + ".", ebene + 1);
    });
  }
  durchlaufen("", "", 0);
  return ergebnis;
}

/* Die Rolle steht im Punkt. Ist sie nicht gesetzt, zählen Kapitel der
   obersten Ebene namens "Einleitung", "Schluss" oder "Fazit" trotzdem
   als solche. */
function rolleVon(punkt, ebene) {
  if (punkt.rolle && punkt.rolle !== "normal") return punkt.rolle;
  if (ebene !== 0) return "normal";
  const titel = String(punkt.titel || "").trim().toLowerCase();
  if (/^einleitung\b/.test(titel)) return "einleitung";
  if (/^(schluss|fazit)/.test(titel)) return "schluss";
  return "normal";
}

/* Hinweise nach dem Leitfaden. Leere Liste heißt: alles in Ordnung. */
function gliederungPruefen(punkte) {
  const hinweise = [];
  if (!punkte.length) return hinweise;

  const komma = wert => String(wert).replace(".", ",");
  const soll = gliederungSeiten(punkte, "soll_seiten");
  const ist = gliederungSeiten(punkte, "ist_seiten");

  for (const { punkt, nummer, ebene, kinder } of gliederungBaum(punkte)) {
    const name = `${nummer} ${punkt.titel}`;
    const sollHier = soll.jePunkt.get(punkt.id);
    const istHier = ist.jePunkt.get(punkt.id);
    if (ebene >= HOECHSTE_EBENEN) hinweise.push(`${name}: mehr als ${HOECHSTE_EBENEN} Ebenen`);
    if (kinder === 1) hinweise.push(`${name}: nur ein Unterpunkt`);
    // Kapitel und Unterpunkte sagen Verschiedenes: Gezählt werden die Unterpunkte.
    if (sollHier.weichtAb) hinweise.push(`${name}: Soll ${komma(sollHier.eigener)}, Unterpunkte ${komma(sollHier.wert)} Seiten`);
    if (istHier.weichtAb) hinweise.push(`${name}: Ist ${komma(istHier.eigener)}, Unterpunkte ${komma(istHier.wert)} Seiten`);

    const sollBekannt = sollHier.wert > 0 || (punkt.soll_seiten !== null && punkt.soll_seiten !== undefined);
    if (!sollBekannt) continue;
    if (!kinder && sollHier.wert < PUNKT_MINDESTSEITEN) hinweise.push(`${name}: unter ${PUNKT_MINDESTSEITEN} Seite`);
    const rolle = rolleVon(punkt, ebene);
    if (rolle !== "normal" && (sollHier.wert < RAHMEN_MINDESTSEITEN || sollHier.wert > RAHMEN_HOECHSTSEITEN)) {
      hinweise.push(`${name}: ${rolle === "einleitung" ? "Einleitung" : "Schluss"} ${RAHMEN_MINDESTSEITEN}–${RAHMEN_HOECHSTSEITEN} Seiten`);
    }
  }

  if (soll.summe && (soll.summe < SEITEN_MINIMUM || soll.summe > SEITEN_MAXIMUM)) {
    hinweise.push(`Soll gesamt ${komma(soll.summe)} statt ${SEITEN_MINIMUM}–${SEITEN_MAXIMUM} Seiten`);
  }
  return hinweise;
}


/* -------------------------------------------------------------------------
   Stilcheck

   Markiert nur, schreibt nichts um. Der Text wird nicht gespeichert.

   Arten von Markierungen:
     person      ich, wir, man, Sie …
     doppelpunkt Doppelpunkt im Fließtext
     strich      Gedankenstrich – oder —
     fuellwort   Wörter aus der eigenen Füllwortliste
     ff          "ff." statt genauer Seitenangabe
     anfang      gleicher Satzanfang wie der Satz davor
   Dazu zu lange Sätze und Absätze aus nur einem Satz.
   ------------------------------------------------------------------------- */

const STIL_ARTEN = [
  ["person", "Ich/wir/man/Sie"],
  ["doppelpunkt", "Doppelpunkt"],
  ["strich", "Gedankenstrich"],
  ["fuellwort", "Füllwort"],
  ["ff", "ff."],
  ["lang", `Satz über ${LAENGSTER_SATZ} Wörter`],
  ["einSatz", "Ein-Satz-Absatz"],
  ["anfang", "Gleicher Satzanfang"],
];

/* Abkürzungen, nach denen kein neuer Satz beginnt. */
const ABKUERZUNGEN = ["z.b", "d.h", "u.a", "vgl", "s", "nr", "jg", "ca", "bzw", "usw", "etc", "o.v", "o.j", "o.o", "hrsg", "bspw", "ggf", "inkl", "evtl", "sog", "abb", "tab", "kap", "dr", "prof"];

const BUCHSTABE = "A-Za-zÄÖÜäöüß";

/* Teilt einen Absatz in Sätze, ohne bei "z. B." oder "Vgl." zu trennen. */
function saetzeTeilen(absatz) {
  const saetze = [];
  let anfang = 0;
  const muster = /[.!?]+["“”»)]*\s+/g;
  let treffer;
  while ((treffer = muster.exec(absatz))) {
    const ende = treffer.index + treffer[0].length;
    const davor = absatz.slice(anfang, treffer.index + 1);
    const letztesWort = (davor.match(new RegExp(`([${BUCHSTABE}.]+)\\.$`)) || [, ""])[1].toLowerCase().replace(/\s/g, "");
    const danach = absatz.slice(ende);
    const grossDanach = new RegExp(`^["„»(]?[A-ZÄÖÜ]`).test(danach);
    // "z. B." mit Leerzeichen besteht aus zwei Teilen; das prüft der zweite Ausdruck.
    const zweiteilig = /(?:^|[^A-Za-zÄÖÜäöüß])[a-zA-Z]\.\s?[a-zA-Z]\.$/.test(davor);
    // Ein einzelner Kleinbuchstabe mit Punkt ("z." in "z. B.") beendet keinen Satz.
    const einzelbuchstabe = /^[a-zäöü]$/.test(letztesWort);
    if (!grossDanach || ABKUERZUNGEN.includes(letztesWort) || zweiteilig || einzelbuchstabe) continue;
    saetze.push(absatz.slice(anfang, ende).trim());
    anfang = ende;
  }
  const rest = absatz.slice(anfang).trim();
  if (rest) saetze.push(rest);
  return saetze;
}

function woerterZaehlen(satz) {
  return (satz.match(new RegExp(`[${BUCHSTABE}0-9]+`, "g")) || []).length;
}

function ersteWort(satz) {
  return ((satz.match(new RegExp(`[${BUCHSTABE}]+`)) || [""])[0]).toLowerCase();
}

/* Findet alle Stellen eines Musters als { start, ende, art }. */
function stellenFinden(text, muster, art) {
  const stellen = [];
  let treffer;
  muster.lastIndex = 0;
  while ((treffer = muster.exec(text))) {
    const versatz = treffer[1] ? treffer[0].indexOf(treffer[1]) : 0;
    const laenge = (treffer[1] || treffer[0]).length;
    stellen.push({ start: treffer.index + versatz, ende: treffer.index + versatz + laenge, art });
    if (!treffer[0].length) muster.lastIndex++;
  }
  return stellen;
}

function wortMuster(woerter, grossKlein) {
  const geschuetzt = woerter
    .map(wort => wort.trim())
    .filter(Boolean)
    .map(wort => wort.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!geschuetzt.length) return null;
  return new RegExp(`(?<![${BUCHSTABE}])(${geschuetzt.join("|")})(?![${BUCHSTABE}])`, grossKlein ? "g" : "gi");
}

function satzMarkieren(satz, fuellwoerter, gleicherAnfang) {
  let stellen = [];
  stellen.push(...stellenFinden(satz, wortMuster(["ich", "wir", "man", "mich", "mir", "uns", "unser", "unsere", "unserer", "unseren", "mein", "meine", "meiner", "meinen"], false), "person"));
  // "Sie" und "Ihnen" nur groß und nicht am Satzanfang: Das ist die Anrede.
  stellen.push(...stellenFinden(satz, wortMuster(["Sie", "Ihnen", "Ihr", "Ihre"], true), "person").filter(stelle => stelle.start > 0));
  stellen.push(...stellenFinden(satz, /:/g, "doppelpunkt"));
  stellen.push(...stellenFinden(satz, /[–—]/g, "strich"));
  const fuellMuster = wortMuster(fuellwoerter, false);
  if (fuellMuster) stellen.push(...stellenFinden(satz, fuellMuster, "fuellwort"));
  stellen.push(...stellenFinden(satz, /(?<![A-Za-z])ff\./g, "ff"));
  if (gleicherAnfang) {
    const wort = satz.match(new RegExp(`[${BUCHSTABE}]+`));
    if (wort) stellen.push({ start: wort.index, ende: wort.index + wort[0].length, art: "anfang" });
  }

  // Überlappungen: Die erste Markierung gewinnt.
  stellen.sort((erste, zweite) => erste.start - zweite.start);
  const ohneUeberlappung = [];
  for (const stelle of stellen) {
    const letzte = ohneUeberlappung[ohneUeberlappung.length - 1];
    if (!letzte || stelle.start >= letzte.ende) ohneUeberlappung.push(stelle);
  }

  const teile = [];
  let position = 0;
  for (const stelle of ohneUeberlappung) {
    if (stelle.start > position) teile.push({ text: satz.slice(position, stelle.start), art: null });
    teile.push({ text: satz.slice(stelle.start, stelle.ende), art: stelle.art });
    position = stelle.ende;
  }
  if (position < satz.length) teile.push({ text: satz.slice(position), art: null });
  return teile;
}

function stilcheck(text, fuellwoerter) {
  const zaehler = Object.fromEntries(STIL_ARTEN.map(([art]) => [art, 0]));
  const absaetze = String(text || "")
    .split(/\n+/)
    .map(absatz => absatz.trim())
    .filter(Boolean)
    .map(absatz => {
      let vorherigesWort = "";
      const saetze = saetzeTeilen(absatz).map(satz => {
        const wort = ersteWort(satz);
        const gleicherAnfang = Boolean(wort) && wort === vorherigesWort;
        vorherigesWort = wort;
        const teile = satzMarkieren(satz, fuellwoerter || [], gleicherAnfang);
        for (const teil of teile) if (teil.art) zaehler[teil.art]++;
        const zuLang = woerterZaehlen(satz) > LAENGSTER_SATZ;
        if (zuLang) zaehler.lang++;
        return { teile, zuLang };
      });
      // Überschriften enden ohne Satzzeichen und zählen nicht als Absatz.
      const einSatz = saetze.length === 1 && /[.!?]["“”»)]*$/.test(absatz);
      if (einSatz) zaehler.einSatz++;
      return { saetze, einSatz };
    });
  return { absaetze, zaehler };
}


/* -------------------------------------------------------------------------
   Selbstcheck

   Ampel eines Bewertungsfelds: rot, sobald ein Punkt rot ist; gelb, wenn
   ein Punkt gelb oder noch nicht bewertet ist; grün, wenn alle grün sind.
   Solange kein Punkt bewertet ist, gibt es keine Ampel.
   ------------------------------------------------------------------------- */

function feldAmpel(punkte) {
  if (!punkte.some(punkt => punkt.ampel)) return null;
  if (punkte.some(punkt => punkt.ampel === "rot")) return "rot";
  if (punkte.every(punkt => punkt.ampel === "gruen")) return "gruen";
  return "gelb";
}
