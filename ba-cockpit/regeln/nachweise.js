/* =========================================================================
   Regeln für das Modul Nachweise

   Reine Berechnungen ohne Oberfläche: Bezeichnungen der Auswahlwerte,
   Sortierung der offenen Fragen, KI-Erlaubnis und der Export des
   KI-Verzeichnisses im HWR-Format. Getestet in tests/test_ba_nachweise_regeln.js.
   ========================================================================= */

"use strict";

/* Die Werte in der Datenbank und wie sie angezeigt werden. */
const FRAGE_STATUS = [
  ["offen", "offen"],
  ["angefragt", "angefragt"],
  ["geklaert", "geklärt"],
];

const KI_EINSATZFORMEN = [
  ["recherche", "Recherche"],
  ["rechtschreibung", "Rechtschreibung"],
  ["formatierung", "Formatierung"],
];

const KI_ERLAUBNIS_STATUS = [
  ["offen", "offen"],
  ["angefragt", "angefragt"],
  ["erteilt", "erteilt"],
  ["abgelehnt", "abgelehnt"],
];

const GESPRAECH_ARTEN = [
  ["persoenlich", "persönlich"],
  ["telefonisch", "telefonisch"],
];

const PROTOKOLL_ARTEN = [
  ["keins", "noch keins"],
  ["inhaltsprotokoll", "Inhaltsprotokoll"],
  ["wortprotokoll", "Wortprotokoll"],
];

const ANHANG_ARTEN = [
  ["internetquelle", "Internetquelle (PDF)"],
  ["intern", "Interne Datei"],
  ["gespraechsprotokoll", "Gesprächsprotokoll"],
  ["audio", "Audiodatei"],
  ["ki_erlaubnis", "KI-Erlaubnis"],
  ["sonstiges", "Sonstiges"],
];

/* Sucht zu einem gespeicherten Wert die Anzeige, etwa "geklaert" → "geklärt". */
function bezeichnungVon(liste, wert) {
  const treffer = liste.find(([gespeichert]) => gespeichert === wert);
  return treffer ? treffer[1] : "";
}


/* -------------------------------------------------------------------------
   Offene Fragen

   Oben steht, was noch zu tun ist: erst offene, dann angefragte, zuletzt
   geklärte Fragen. Innerhalb einer Gruppe in der Reihenfolge des Anlegens.
   ------------------------------------------------------------------------- */

function fragenSortieren(fragen) {
  const rang = status => FRAGE_STATUS.findIndex(([wert]) => wert === status);
  return [...fragen].sort((erste, zweite) =>
    rang(erste.status) - rang(zweite.status)
    || (erste.erstellt_am || "").localeCompare(zweite.erstellt_am || ""),
  );
}


/* -------------------------------------------------------------------------
   KI-Erlaubnis

   Der Status sagt, was der Gutachter geantwortet hat. Als Nachweis zählt
   erst die Bestätigung als Datei im digitalen Anhang.
   ------------------------------------------------------------------------- */

/* Hinweis bei einem neuen KI-Eintrag. null, wenn die Erlaubnis erteilt ist. */
function kiErlaubnisWarnung(status) {
  if (status === "erteilt") return null;
  return status === "abgelehnt" ? "KI-Erlaubnis wurde abgelehnt." : "KI-Erlaubnis liegt noch nicht vor.";
}

function kiErlaubnisAbgelegt(anhang) {
  return anhang.some(datei => datei.art === "ki_erlaubnis" && datei.abgelegt);
}


/* -------------------------------------------------------------------------
   KI-Verzeichnis

   Die HWR-Vorlage hat vier Spalten. Jeder Eintrag im Protokoll wird eine
   Zeile, nach Datum sortiert. Die Spalte "Bemerkungen" fasst Datum,
   Prompt, Kurzfassung des Outputs, die eigene Prüfung und die Datei mit dem
   Chatverlauf zusammen, damit nichts aus dem Protokoll verloren geht.
   ------------------------------------------------------------------------- */

const KI_VERZEICHNIS_SPALTEN = [
  "KI-basiertes Hilfsmittel inkl. Version",
  "Einsatzform",
  "Betroffene Teile der Arbeit",
  "Bemerkungen",
];

/* "2027-05-03" → "03.05.2027" */
function datumDeutsch(datumText) {
  if (!datumText) return "";
  const [jahr, monat, tag] = datumText.split("-");
  return `${tag}.${monat}.${jahr}`;
}

/* Hängt einen Satzpunkt an, wenn der Text nicht schon mit einem
   Satzzeichen endet. */
function mitPunkt(text) {
  return /[.!?…“"]$/.test(text) ? text : text + ".";
}

/* "anhang" ist das Register, aus dem der Name des Chatverlaufs kommt. */
function kiVerzeichnisZeilen(eintraege, anhang = []) {
  return [...eintraege]
    .sort((erster, zweiter) =>
      (erster.datum || "").localeCompare(zweiter.datum || "")
      || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || ""))
    .map(eintrag => {
      const hilfsmittel = [eintrag.werkzeug, eintrag.version].filter(Boolean).join(", Version ");
      const chatverlauf = eintrag.anhang_id && anhang.find(datei => datei.id === eintrag.anhang_id);
      const bemerkungen = [
        eintrag.datum ? datumDeutsch(eintrag.datum) + "." : "",
        eintrag.prompt ? "Prompt: „" + eintrag.prompt.trim() + "“." : "",
        eintrag.output_kurz ? "Output: " + mitPunkt(eintrag.output_kurz.trim()) : "",
        eintrag.eigene_pruefung ? "Eigene Prüfung: " + mitPunkt(eintrag.eigene_pruefung.trim()) : "",
        chatverlauf ? `Chatverlauf im digitalen Anhang: „${chatverlauf.dateiname}“.` : "",
      ].filter(Boolean).join(" ");
      return [
        hilfsmittel,
        bezeichnungVon(KI_EINSATZFORMEN, eintrag.einsatzform),
        eintrag.betroffene_teile || "",
        bemerkungen,
      ];
    });
}

/* Verhindert, dass Zeichen wie < oder & im Text als HTML gelesen werden. */
function htmlSicher(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* Als HTML-Tabelle: Word macht beim Einfügen daraus eine echte Tabelle
   mit Rahmen, wie die Richtlinie es für Tabellen verlangt. */
function kiVerzeichnisHtml(zeilen) {
  const zelle = (tag, inhalt) =>
    `<${tag} style="border:1px solid #000;padding:4px;vertical-align:top;text-align:left">${htmlSicher(inhalt)}</${tag}>`;
  const kopf = "<tr>" + KI_VERZEICHNIS_SPALTEN.map(spalte => zelle("th", spalte)).join("") + "</tr>";
  const rumpf = zeilen.map(zeile => "<tr>" + zeile.map(inhalt => zelle("td", inhalt)).join("") + "</tr>").join("");
  return `<table style="border-collapse:collapse">${kopf}${rumpf}</table>`;
}

/* Als reiner Text mit Tabulatoren, für Programme ohne HTML-Einfügen.
   Zeilenumbrüche und Tabulatoren im Inhalt werden zu Leerzeichen,
   damit die Spalten nicht verrutschen. */
function kiVerzeichnisText(zeilen) {
  const bereinigt = inhalt => String(inhalt).replace(/[\t\r\n]+/g, " ");
  return [KI_VERZEICHNIS_SPALTEN, ...zeilen]
    .map(zeile => zeile.map(bereinigt).join("\t"))
    .join("\n");
}
