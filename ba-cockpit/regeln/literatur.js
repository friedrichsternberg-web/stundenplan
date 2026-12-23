/* =========================================================================
   Regeln für das Modul Literatur

   Reine Berechnungen ohne Oberfläche:
   - Kurzbeleg und Literaturverzeichnis nach dem HWR-Leitfaden
   - Ampel je Theoriebaustein, Durchschnittsalter, Warnungen je Quelle
   - Import einer Zotero-CSV-Datei

   Getestet in tests/test_ba_literatur_regeln.js.
   ========================================================================= */

"use strict";

const QUELLEN_TYPEN = [
  ["buch", "Buch"],
  ["zeitschriftenartikel", "Zeitschriftenartikel"],
  ["sammelwerksbeitrag", "Beitrag in Sammelwerk"],
  ["dissertation", "Dissertation"],
  ["internetquelle", "Internetquelle"],
  ["datenquelle", "Datenquelle"],
  ["unternehmensintern", "Unternehmensintern"],
];

const QUELLEN_STATUS = [
  ["kernquelle", "Kernquelle"],
  ["ergaenzung", "Ergänzung"],
  ["aussortiert", "aussortiert"],
];

const LESESTATUS = [
  ["ungelesen", "ungelesen"],
  ["angelesen", "angelesen"],
  ["gelesen", "gelesen"],
];

/* Filter für Quellen, die noch keinem Theoriebaustein zugeordnet sind. */
const OHNE_BAUSTEIN = "ohne";


/* -------------------------------------------------------------------------
   Personen

   Gespeichert als Liste [{ nachname, vorname }]. Eingegeben und angezeigt
   als "Nachname, Vorname; Nachname, Vorname".
   ------------------------------------------------------------------------- */

function personenAusText(text) {
  return String(text || "")
    .split(";")
    .map(teil => teil.trim())
    .filter(Boolean)
    .map(teil => {
      const komma = teil.indexOf(",");
      if (komma < 0) return { nachname: teil, vorname: "" };
      return { nachname: teil.slice(0, komma).trim(), vorname: teil.slice(komma + 1).trim() };
    });
}

function personenAlsText(personen) {
  return (personen || [])
    .map(person => person.vorname ? `${person.nachname}, ${person.vorname}` : person.nachname)
    .join("; ");
}

/* Für das Verzeichnis: "Nachname, Vorname/Nachname, Vorname". */
function personenVoll(personen) {
  return (personen || [])
    .map(person => person.vorname ? `${person.nachname}, ${person.vorname}` : person.nachname)
    .join("/");
}

/* Für den Kurzbeleg: ein Name, zwei mit Schrägstrich, ab drei "u.a.". */
function personenKurz(personen) {
  const namen = (personen || []).map(person => person.nachname).filter(Boolean);
  if (namen.length === 0) return "o.V.";
  if (namen.length === 1) return namen[0];
  if (namen.length === 2) return namen.join("/");
  return namen[0] + " u.a.";
}


/* -------------------------------------------------------------------------
   Gleicher Autor, gleiches Jahr: 2020a, 2020b

   Gilt für alle Quellen außer den aussortierten. Innerhalb einer Gruppe
   entscheidet der Titel über die Reihenfolge, damit sich die Buchstaben
   nicht ändern, wenn eine Quelle später angelegt wird.
   ------------------------------------------------------------------------- */

function jahresZusaetze(quellen) {
  const gruppen = new Map();
  for (const quelle of quellen) {
    if (quelle.status === "aussortiert") continue;
    const schluessel = personenKurz(quelle.autoren) + "|" + (quelle.jahr || "o.J.");
    if (!gruppen.has(schluessel)) gruppen.set(schluessel, []);
    gruppen.get(schluessel).push(quelle);
  }
  const zusaetze = {};
  for (const gruppe of gruppen.values()) {
    if (gruppe.length < 2) continue;
    gruppe
      .sort((erste, zweite) => (erste.titel || "").localeCompare(zweite.titel || "", "de"))
      .forEach((quelle, stelle) => { zusaetze[quelle.id] = String.fromCharCode(97 + stelle); });
  }
  return zusaetze;
}

function jahrMitZusatz(quelle, zusaetze) {
  return (quelle.jahr ? String(quelle.jahr) : "o.J.") + ((zusaetze && zusaetze[quelle.id]) || "");
}


/* -------------------------------------------------------------------------
   Seitenangaben

   Eine Seite: "S. 45". Zwei aufeinanderfolgende: "S. 45 f.".
   Mehr: "S. 45-48". "ff." gibt es nach dem Leitfaden nicht.
   ------------------------------------------------------------------------- */

function seitenText(von, bis) {
  if (!von) return "";
  if (!bis || bis === von) return `S. ${von}`;
  if (bis === von + 1) return `S. ${von} f.`;
  return `S. ${von}-${bis}`;
}


/* -------------------------------------------------------------------------
   Kurzbeleg für die Fußnote

   Sinngemäß:  "Vgl. Müller (2020a), S. 45."
   Wörtlich:   "Müller (2020a), S. 45."
   ------------------------------------------------------------------------- */

function kurzbeleg(quelle, zusaetze, seiteVon, seiteBis, woertlich) {
  const seiten = seitenText(seiteVon, seiteBis);
  const kern = `${personenKurz(quelle.autoren)} (${jahrMitZusatz(quelle, zusaetze)})` + (seiten ? `, ${seiten}` : "");
  return mitSchlusspunkt((woertlich ? "" : "Vgl. ") + kern);
}


/* -------------------------------------------------------------------------
   Literaturverzeichnis

   DOI immer als https://doi.org/…. Fehlende Angaben werden zu o.V.
   (ohne Verfasser), o.J. (ohne Jahr) und o.O. (ohne Ort). Quellen aus
   Datenbanken wie SpringerNature Link gelten als gedruckt, haben also
   kein Abrufdatum.
   ------------------------------------------------------------------------- */

/* Die DOI ohne Adresse und Vorsatz: "https://doi.org/10.1/x" → "10.1/x". */
function doiKern(doi) {
  return String(doi || "").trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim();
}

function doiAdresse(doi) {
  const rein = doiKern(doi);
  return rein ? "https://doi.org/" + rein : "";
}

function datumPunkte(datumText) {
  if (!datumText) return "";
  const [jahr, monat, tag] = String(datumText).slice(0, 10).split("-");
  return `${tag}.${monat}.${jahr}`;
}

/* Beendet einen Eintrag mit Punkt, aber nicht doppelt: "S. 45 f." und
   "o.O." enden schon mit einem. */
function mitSchlusspunkt(text) {
  return text.endsWith(".") ? text : text + ".";
}

/* Setzt Teile mit Komma zusammen und lässt leere weg. */
function mitKomma(...teile) {
  return teile.filter(teil => teil !== null && teil !== undefined && String(teil).trim() !== "").join(", ");
}

function verzeichnisEintrag(quelle, zusaetze) {
  const kopf = `${(quelle.autoren || []).length ? personenVoll(quelle.autoren) : "o.V."} (${jahrMitZusatz(quelle, zusaetze)}): ${quelle.titel}`;
  const jahr = quelle.jahr ? String(quelle.jahr) : "o.J.";
  const ort = quelle.ort || "o.O.";
  const seiten = seitenText(quelle.seite_von, quelle.seite_bis);
  const doi = doiAdresse(quelle.doi);

  switch (quelle.typ) {
    case "zeitschriftenartikel":
      return eintragAbschliessen(mitKomma(
        kopf,
        "in: " + (quelle.zeitschrift || "o.T."),
        quelle.jahrgang ? "Jg. " + quelle.jahrgang : "",
        quelle.heft ? "Nr. " + quelle.heft : "",
        jahr,
        seiten,
      ), doi ? ` (${doi})` : "");

    case "sammelwerksbeitrag": {
      const herausgeber = (quelle.herausgeber || []).length ? personenVoll(quelle.herausgeber) : "o.V.";
      return eintragAbschliessen(mitKomma(
        kopf,
        `in: ${herausgeber} (Hrsg.): ${quelle.sammelwerk || "o.T."}`,
        ort,
        quelle.auflage,
        jahr,
        seiten,
      ), doi ? ` (${doi})` : "");
    }

    case "internetquelle":
      return internetEintrag(kopf, quelle);

    case "datenquelle":
    case "unternehmensintern":
      // Mit Adresse wie eine Internetquelle, ohne wie ein gedrucktes Werk.
      if (quelle.url) return internetEintrag(kopf, quelle);
      return eintragAbschliessen(mitKomma(kopf, ort, quelle.auflage), doi ? ` (DOI: ${doi})` : "");

    default:
      // Buch und Dissertation.
      return eintragAbschliessen(mitKomma(kopf, ort, quelle.auflage), doi ? ` (DOI: ${doi})` : "");
  }
}

function internetEintrag(kopf, quelle) {
  const abruf = quelle.abrufdatum ? ` Abgerufen am ${datumPunkte(quelle.abrufdatum)}.` : "";
  return mitSchlusspunkt(mitKomma(kopf, quelle.website_name, quelle.url)) + abruf;
}

/* Hängt die DOI in Klammern an und setzt den Schlusspunkt. Ohne DOI
   endet der Eintrag direkt mit Punkt. */
function eintragAbschliessen(text, doiTeil) {
  return doiTeil ? text + doiTeil + "." : mitSchlusspunkt(text);
}

/* Ganzes Verzeichnis: alphabetisch nach Verfasser, gleicher Verfasser
   chronologisch, gleiches Jahr nach Zusatz a, b, c. Jeder Eintrag nennt
   seine Quelle und den fertigen Text. */
function literaturverzeichnis(quellen) {
  const zusaetze = jahresZusaetze(quellen);
  return quellen
    .filter(quelle => quelle.status !== "aussortiert")
    .map(quelle => ({ quelle, sortierung: (quelle.autoren || []).length ? personenVoll(quelle.autoren) : "o.V." }))
    .sort((erster, zweiter) =>
      erster.sortierung.localeCompare(zweiter.sortierung, "de", { sensitivity: "base" })
      || (erster.quelle.jahr || 0) - (zweiter.quelle.jahr || 0)
      || jahrMitZusatz(erster.quelle, zusaetze).localeCompare(jahrMitZusatz(zweiter.quelle, zusaetze)))
    .map(({ quelle }) => ({ quelle, text: verzeichnisEintrag(quelle, zusaetze) }));
}

/* Kennungen der Quellen, aus denen noch kein Zitat eingetragen ist. Ins
   Verzeichnis gehört nur, was in der Arbeit verwendet wird. Aussortierte
   stehen dort ohnehin nicht. */
function quellenOhneZitat(quellen, zitate) {
  const zitiert = new Set(zitate.map(zitat => zitat.quelle_id));
  return new Set(quellen.filter(quelle => quelle.status !== "aussortiert" && !zitiert.has(quelle.id)).map(quelle => quelle.id));
}


/* -------------------------------------------------------------------------
   Filter der Quellenliste

   Ein leerer Filter lässt alles durch. Sind mehrere gesetzt, müssen alle
   zutreffen.
   ------------------------------------------------------------------------- */

function quellePasstZumFilter(quelle, { status, lesestatus, baustein }) {
  const zugeordnet = quelle.bausteine || [];
  return (!status || quelle.status === status)
    && (!lesestatus || quelle.lesestatus === lesestatus)
    && (!baustein || (baustein === OHNE_BAUSTEIN ? !zugeordnet.length : zugeordnet.includes(baustein)));
}


/* -------------------------------------------------------------------------
   Prüfungen
   ------------------------------------------------------------------------- */

/* Ampel je Baustein: grün ab 3 Kernquellen, gelb bei weniger, rot bei 0.
   "gelesen" sagt, wie viele dieser Kernquellen schon gelesen sind. */
function bausteinAmpeln(bausteine, quellen, zuordnungen) {
  const kernquellen = new Map(quellen.filter(quelle => quelle.status === "kernquelle").map(quelle => [quelle.id, quelle]));
  return bausteine.map(baustein => {
    const zugeordnet = zuordnungen
      .filter(zuordnung => zuordnung.baustein_id === baustein.id && kernquellen.has(zuordnung.quelle_id))
      .map(zuordnung => kernquellen.get(zuordnung.quelle_id));
    const anzahl = zugeordnet.length;
    const gelesen = zugeordnet.filter(quelle => quelle.lesestatus === "gelesen").length;
    return { baustein, anzahl, gelesen, ampel: anzahl >= KERNQUELLEN_JE_BAUSTEIN ? "gruen" : anzahl >= 1 ? "gelb" : "rot" };
  });
}

/* Durchschnittsalter in Jahren, ohne Standardwerke, aussortierte Quellen
   und Quellen ohne Jahr. null, wenn keine Quelle zählt. */
function durchschnittsalter(quellen, aktuellesJahr) {
  const jahre = quellen
    .filter(quelle => quelle.status !== "aussortiert" && !quelle.standardwerk && quelle.jahr)
    .map(quelle => aktuellesJahr - quelle.jahr);
  if (!jahre.length) return null;
  return Math.round(jahre.reduce((summe, alter) => summe + alter, 0) / jahre.length * 10) / 10;
}

/* Kurze Warnungen zu einer Quelle, leer, wenn alles passt. */
function quellenWarnungen(quelle) {
  if (quelle.status === "aussortiert") return [];
  const warnungen = [];
  if (!quelle.wissenschaftlich) warnungen.push("nicht wissenschaftlich");
  if (!quelle.primaerquelle) warnungen.push("Sekundärquelle");
  if (quelle.typ === "internetquelle") {
    if (!quelle.abrufdatum) warnungen.push("Abrufdatum fehlt");
    if (!quelle.pdf_vorhanden) warnungen.push("PDF fehlt");
  }
  return warnungen;
}


/* -------------------------------------------------------------------------
   Zotero-Import

   Zotero exportiert eine CSV-Datei mit englischen Spaltennamen. Felder in
   Anführungszeichen dürfen Kommas und Zeilenumbrüche enthalten.
   ------------------------------------------------------------------------- */

function csvLesen(text) {
  const zeilen = [];
  let zeile = [], feld = "", inZitat = false;
  const rein = String(text).replace(/^\uFEFF/, "");
  for (let stelle = 0; stelle < rein.length; stelle++) {
    const zeichen = rein[stelle];
    if (inZitat) {
      if (zeichen === '"' && rein[stelle + 1] === '"') { feld += '"'; stelle++; }
      else if (zeichen === '"') inZitat = false;
      else feld += zeichen;
    } else if (zeichen === '"') inZitat = true;
    else if (zeichen === ",") { zeile.push(feld); feld = ""; }
    else if (zeichen === "\n" || zeichen === "\r") {
      if (zeichen === "\r" && rein[stelle + 1] === "\n") stelle++;
      zeile.push(feld); zeilen.push(zeile); zeile = []; feld = "";
    } else feld += zeichen;
  }
  if (feld !== "" || zeile.length) { zeile.push(feld); zeilen.push(zeile); }
  return zeilen.filter(werte => werte.some(wert => wert.trim() !== ""));
}

const ZOTERO_TYPEN = {
  book: "buch",
  journalArticle: "zeitschriftenartikel",
  magazineArticle: "zeitschriftenartikel",
  newspaperArticle: "zeitschriftenartikel",
  bookSection: "sammelwerksbeitrag",
  conferencePaper: "sammelwerksbeitrag",
  thesis: "dissertation",
  webpage: "internetquelle",
  blogPost: "internetquelle",
  dataset: "datenquelle",
  report: "buch",
};

/* Zotero speichert die Auflage oft nur als Zahl: "3" wird zu "3. Aufl.".
   Ausgeschriebene Angaben bleiben, wie sie sind. */
function auflageAusschreiben(auflage) {
  const text = String(auflage || "").trim();
  if (!text) return null;
  const nurZahl = text.match(/^(\d+)\.?$/);
  return nurZahl ? `${nurZahl[1]}. Aufl.` : text;
}

/* Liest die Quellen aus der CSV-Datei. Jede Quelle bekommt zusätzlich
   "schlagwoerter" aus der Spalte "Manual Tags". Das ist keine Spalte der
   Datenbank, sondern hilft nur beim Zuordnen der Theoriebausteine. */
function zoteroImport(text) {
  const [kopf, ...daten] = csvLesen(text);
  if (!kopf) return [];
  const spalte = name => kopf.indexOf(name);
  const wert = (werte, name) => (spalte(name) >= 0 ? (werte[spalte(name)] || "").trim() : "");

  return daten.map(werte => {
    const typ = ZOTERO_TYPEN[wert(werte, "Item Type")] || "buch";
    const jahr = parseInt(wert(werte, "Publication Year") || wert(werte, "Date").slice(0, 4), 10);
    const [seiteVon, seiteBis] = wert(werte, "Pages").split(/[-–]/).map(teil => parseInt(teil, 10));
    const abruf = wert(werte, "Access Date").slice(0, 10);
    const quelleTitel = wert(werte, "Publication Title");
    return {
      typ,
      autoren: personenAusText(wert(werte, "Author")),
      jahr: jahr >= 1500 && jahr <= 2100 ? jahr : null,
      titel: wert(werte, "Title") || OHNE_TITEL,
      herausgeber: personenAusText(wert(werte, "Editor")),
      sammelwerk: typ === "sammelwerksbeitrag" ? quelleTitel || null : null,
      zeitschrift: typ === "zeitschriftenartikel" ? quelleTitel || null : null,
      website_name: typ === "internetquelle" ? quelleTitel || wert(werte, "Website Title") || null : null,
      jahrgang: wert(werte, "Volume") || null,
      heft: wert(werte, "Issue") || null,
      ort: wert(werte, "Place") || null,
      auflage: auflageAusschreiben(wert(werte, "Edition")),
      seite_von: seiteVon > 0 ? seiteVon : null,
      seite_bis: seiteVon > 0 && seiteBis >= seiteVon ? seiteBis : null,
      doi: wert(werte, "DOI") || null,
      url: wert(werte, "Url") || null,
      abrufdatum: /^\d{4}-\d{2}-\d{2}$/.test(abruf) ? abruf : null,
      schlagwoerter: wert(werte, "Manual Tags").split(";").map(tag => tag.trim()).filter(Boolean),
    };
  });
}


/* -------------------------------------------------------------------------
   Vorschau vor dem Import

   Teilt die Quellen aus der Datei in neue und doppelte. Doppelt ist eine
   Quelle, wenn die DOI übereinstimmt. Fehlt bei einer der beiden die DOI,
   entscheiden Titel und Jahr. Auch innerhalb der Datei wird geprüft.
   ------------------------------------------------------------------------- */

const OHNE_TITEL = "o.T.";

/* Titel zum Vergleichen: Groß- und Kleinschreibung, Satzzeichen und
   doppelte Leerzeichen spielen keine Rolle. */
function titelVergleichbar(titel) {
  return String(titel || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function istDieselbeQuelle(erste, zweite) {
  const ersteDoi = doiKern(erste.doi).toLowerCase();
  const zweiteDoi = doiKern(zweite.doi).toLowerCase();
  if (ersteDoi && zweiteDoi) return ersteDoi === zweiteDoi;
  // Zwei Quellen ohne Titel sind nicht automatisch dieselbe.
  if (erste.titel === OHNE_TITEL || zweite.titel === OHNE_TITEL) return false;
  return titelVergleichbar(erste.titel) === titelVergleichbar(zweite.titel)
    && (erste.jahr || null) === (zweite.jahr || null);
}

/* Was fehlt einer Quelle für den Eintrag im Literaturverzeichnis? */
function fehlendeAngaben(quelle) {
  const fehlt = [];
  if (!quelle.titel || quelle.titel === OHNE_TITEL) fehlt.push("Titel");
  // Internetseiten haben oft keinen Verfasser, dafür brauchen sie Adresse und Abrufdatum.
  if (!(quelle.autoren || []).length && quelle.typ !== "internetquelle") fehlt.push("Autor");
  if (!quelle.jahr) fehlt.push("Jahr");
  if (quelle.typ === "zeitschriftenartikel" && !quelle.zeitschrift) fehlt.push("Zeitschrift");
  if (quelle.typ === "sammelwerksbeitrag" && !quelle.sammelwerk) fehlt.push("Sammelwerk");
  if (["buch", "sammelwerksbeitrag", "dissertation"].includes(quelle.typ) && !quelle.ort) fehlt.push("Ort");
  if (quelle.typ === "internetquelle" && !quelle.url) fehlt.push("URL");
  if (quelle.typ === "internetquelle" && !quelle.abrufdatum) fehlt.push("Abrufdatum");
  return fehlt;
}

/* Ergebnis:
   - neu:      [{ quelle, bausteine: [Kennung], fehlt: [Text] }]
   - doppelt:  [quelle]
   Die Schlagwörter werden hier in Bausteine übersetzt und entfernt, damit
   "quelle" nur noch Spalten der Datenbank enthält. */
function importVorschau(gelesene, vorhandene, bausteine) {
  const bausteinNach = new Map(bausteine.map(baustein => [baustein.name.trim().toLowerCase(), baustein.id]));
  const neu = [], doppelt = [];
  for (const { schlagwoerter = [], ...quelle } of gelesene) {
    const bekannte = [...vorhandene, ...neu.map(eintrag => eintrag.quelle)];
    if (bekannte.some(andere => istDieselbeQuelle(andere, quelle))) {
      doppelt.push(quelle);
      continue;
    }
    const kennungen = schlagwoerter.map(wort => bausteinNach.get(wort.toLowerCase())).filter(Boolean);
    neu.push({ quelle, bausteine: [...new Set(kennungen)], fehlt: fehlendeAngaben(quelle) });
  }
  return { neu, doppelt };
}
