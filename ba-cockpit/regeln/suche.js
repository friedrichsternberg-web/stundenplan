/* =========================================================================
   Regeln für die Suche über alles (Lupe im Kopf)

   - Eingabe verstehen
   - aus den geladenen Tabellen einen Bestand zum Durchsuchen machen
   - Treffer nach Art gruppiert, jeder mit der Adresse seines Eintrags

   Groß und klein, Umlaute und Akzente spielen keine Rolle, dafür sorgt
   suchtext() aus regeln/quellensuche.js. Den Text der PDFs durchsucht die
   Suche im Reiter Quellen.

   Getestet in tests/test_ba_suche_regeln.js.
   ========================================================================= */

"use strict";

/* So viele Treffer je Art stehen gleich da, der Rest auf Knopfdruck. */
const TREFFER_JE_ART = 5;


/* -------------------------------------------------------------------------
   Sucheingabe

   Alle Wörter müssen im selben Eintrag vorkommen. Gesucht wird schon beim
   Tippen: Kurze Wörter und Zahlen gelten deshalb als Wortanfang, "KI" findet
   auch "Kinder", aber nicht "Skizze". Längere finden sich auch mitten im Wort.
   Was ohne Leerzeichen zusammensteht, bleibt zusammen, etwa "2.1". Ebenso
   Text in Anführungszeichen. null heißt: zu wenig zum Suchen.
   ------------------------------------------------------------------------- */

function allesSucheVerstehen(eingabe) {
  const stuecke = String(eingabe || "").match(/["„“”»«][^"„“”»«]+["„“”»«]|[^\s,;"„“”»«]+/g) || [];
  const einfache = stuecke.map(stueck => suchtext(stueck).trim()).filter(Boolean);
  if (!einfache.some(stueck => stueck.length >= 2)) return null;
  const teile = einfache.map(stueck => stueck.length <= KURZES_WORT || /^\d/.test(stueck) ? " " + stueck : stueck);
  return { teile: [...new Set(teile)], stelle: null };
}


/* -------------------------------------------------------------------------
   Bestand

   Je Art eine Gruppe mit ihren Einträgen: { titel, detail, texte, adresse }.
   Durchsucht werden Titel und "texte". Das Detail zeigt nur, wohin ein Eintrag
   gehört. Sonst fände der Name eines Kapitels alles, was darin steht.
   ------------------------------------------------------------------------- */

const verbunden = (...teile) => teile.filter(Boolean).join(" · ");

function suchbestand({ quellen, zitate, gliederung, etappen, schritte, fragen, tage, gespraeche, datenzugang, ki, anhang, notizen, boards }) {
  const kapitel = new Map(kapitelAuswahl(gliederung));
  const quelleVon = new Map(quellen.map(quelle => [quelle.id, quelle]));
  const etappeVon = new Map(etappen.map(etappe => [etappe.id, etappe.name]));
  const boardVon = new Map(boards.map(board => [board.id, board.name]));
  const zusaetze = jahresZusaetze(quellen);

  const gruppe = (titel, adresse, eintraege, beschreiben) => ({
    titel,
    eintraege: eintraege.map(eintrag => {
      const { texte = [], ...beschreibung } = beschreiben(eintrag);
      const felder = texte.filter(Boolean).map(String);
      // Der Strich trennt die Felder. Eine genaue Wortfolge soll nicht über
      // zwei Felder hinweg gelten.
      return { ...beschreibung, texte: felder, adresse: adresse + eintrag.id, such: [beschreibung.titel, ...felder].map(suchtext).join("|") };
    }),
  });

  return [
    gruppe("Quellen", "#/literatur/quellen/", quellen, quelle => ({
      titel: quelle.titel,
      detail: verbunden(`${personenKurz(quelle.autoren)} (${jahrMitZusatz(quelle, zusaetze)})`, bezeichnungVon(QUELLEN_TYPEN, quelle.typ),
        quelle.status === "aussortiert" && "aussortiert"),
      texte: [personenAlsText(quelle.autoren), quelle.jahr, quelle.kernaussage],
    })),
    gruppe("Zitate", "#/literatur/zitate/", zitate, zitat => {
      const quelle = quelleVon.get(zitat.quelle_id);
      const beleg = quelle ? kurzbeleg(quelle, zusaetze, zitat.seite_von, zitat.seite_bis, zitat.woertlich) : "";
      return { titel: zitat.inhalt, detail: verbunden(beleg, kapitel.get(zitat.kapitel_id)), texte: [beleg] };
    }),
    gruppe("Kapitel", "#/schreiben/kapitel/", gliederungBaum(gliederung).map(({ punkt }) => punkt), punkt => ({
      titel: kapitel.get(punkt.id),
      detail: bezeichnungVon(GLIEDERUNG_STATUS, punkt.status),
    })),
    gruppe("Schritte", "#/cockpit/fahrplan/", schritteSortieren(schritte), schritt => ({
      titel: schritt.text,
      detail: verbunden(schritt.erledigt ? "erledigt" : schritt.faellig_am && "fällig " + datumAnzeigen(schritt.faellig_am), etappeVon.get(schritt.etappe_id)),
    })),
    gruppe("Fragen", "#/nachweise/fragen/", fragenSortieren(fragen), frage => ({
      titel: frage.frage,
      detail: verbunden(bezeichnungVon(FRAGE_STATUS, frage.status), frage.ansprechpartner, frage.thema),
      texte: [frage.ansprechpartner, frage.thema, frage.ergebnis],
    })),
    gruppe("Erhebungstage", "#/empirie/tage/", erhebungstageSortieren(tage), tag => ({
      titel: datumAnzeigen(tag.datum),
      detail: verbunden("Auslastung " + bezeichnungVon(AUSLASTUNGEN, tag.auslastung), bezeichnungVon(ERHEBUNG_STATUS, tag.status)),
      texte: [tag.attraktionen, tag.notiz],
    })),
    gruppe("Gespräche", "#/empirie/gespraeche/", gespraeche, gespraech => ({
      titel: gespraech.partner,
      detail: verbunden(gespraech.unternehmen, gespraech.datum && datumAnzeigen(gespraech.datum)),
      texte: [gespraech.unternehmen],
    })),
    gruppe("Datenzugang", "#/empirie/datenzugang/", datenzugangSortieren(datenzugang), eintrag => ({
      titel: eintrag.bezeichnung,
      detail: bezeichnungVon(DATENZUGANG_STATUS, eintrag.status),
    })),
    gruppe("KI", "#/nachweise/ki/", ki, eintrag => ({
      titel: [eintrag.werkzeug, eintrag.version].filter(Boolean).join(" "),
      detail: verbunden(eintrag.datum && datumAnzeigen(eintrag.datum), eintrag.betroffene_teile),
      texte: [eintrag.betroffene_teile, eintrag.prompt, eintrag.output_kurz, eintrag.eigene_pruefung],
    })),
    gruppe("Anhang", "#/nachweise/anhang/", anhang, datei => ({
      titel: datei.dateiname,
      detail: bezeichnungVon(ANHANG_ARTEN, datei.art),
    })),
    gruppe("Notizen", "#/notizen/notiz/", notizen.filter(notiz => notiz.text.trim()), notiz => {
      const [ersteZeile] = notiz.text.trim().split("\n");
      return { titel: ersteZeile, detail: boardVon.get(notiz.board_id) || "", texte: [notiz.text] };
    }),
  ];
}


/* -------------------------------------------------------------------------
   Treffer
   ------------------------------------------------------------------------- */

/* Nur Gruppen mit Treffern. Zuerst Einträge, bei denen alles im Titel steht. */
function allesDurchsuchen(bestand, suche) {
  return bestand
    .map(({ titel, eintraege }) => {
      const treffer = eintraege.filter(eintrag => suche.teile.every(teil => eintrag.such.includes(teil)));
      const imTitel = eintrag => suchePasst(suche, eintrag.titel);
      return { titel, treffer: [...treffer.filter(imTitel), ...treffer.filter(eintrag => !imTitel(eintrag))] };
    })
    .filter(({ treffer }) => treffer.length);
}

/* Ein Text als [{ text, treffer }]. Von langen Texten bleibt die Stelle um
   den Treffer, ohne Treffer der Anfang. */
function trefferMarkieren(text, suche, laenge = 160) {
  const funde = fundstellen(text, suche);
  if (text.length > laenge) {
    return funde.length ? ausschnitt(text, suche, laenge) : [{ text: text.slice(0, laenge).replace(/\s+\S*$/, "") + " …", treffer: false }];
  }
  const teile = [];
  let stelle = 0;
  for (const { von, bis } of funde) {
    if (von > stelle) teile.push({ text: text.slice(stelle, von), treffer: false });
    teile.push({ text: text.slice(von, bis), treffer: true });
    stelle = bis;
  }
  if (stelle < text.length) teile.push({ text: text.slice(stelle), treffer: false });
  return teile;
}

/* Steht ein Suchwort weder im Titel noch im Detail, zeigt eine weitere Zeile
   die Stelle, an der es steht. Sonst null. */
function weitereFundstelle(eintrag, suche) {
  const sichtbar = suchtext(eintrag.titel) + "|" + suchtext(eintrag.detail);
  const offen = suche.teile.filter(teil => !sichtbar.includes(teil));
  if (!offen.length) return null;
  const text = eintrag.texte.find(anderer => offen.some(teil => suchtext(anderer).includes(teil)));
  return text ? trefferMarkieren(text, { teile: offen, stelle: null }, 110) : null;
}
