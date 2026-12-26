/* =========================================================================
   Regel: keine Zahlen von Karls

   Erkennt Geldbeträge, Zahlen zu Umsatz, Kosten oder Gehältern und
   Besucherzahlen. Solche Angaben gehören nicht in die App. Das Stichwort
   allein ist erlaubt, ebenso Jahre, Daten, Zeiträume und Verweise: "Umsatz
   der letzten 3 Jahre?" oder "Besucherzahlen 2026, siehe Kapitel 4".

   Kleine Zahlen neben "Besucher" sind auch erlaubt, sonst ließe sich keine
   Stichprobe planen ("30 Besucher befragen"). Quellen und Zitate prüft
   niemand, denn in der Literatur stehen solche Zahlen.

   Der Claude-Connector hat dieselben Regeln, weil er diese Datei nicht laden
   kann. Getestet in tests/test_ba_firmenzahlen_regeln.js.
   ========================================================================= */

"use strict";

/* Bausteine der Suchmuster. Die Lücke steht zwischen Stichwort und Zahl. */
const FZ_JAHR = "(?:19|20)\\d\\d\\b";
const FZ_KEINE_MENGE = `(?!${FZ_JAHR}|\\d{1,2}\\.\\s?(?:\\d{1,2}\\.|jan|feb|mär|apr|mai|jun|jul|aug|sep|okt|nov|dez)`
  + "|\\d{1,2}\\s*(?:jahr|monat|woche|tag|saison|quartal|stunde|uhr))";
const FZ_LUECKE = "(?:(?!kapitel|abschnitt|seite|frage|schritt|anhang|tabelle|\\bq[1-4]\\b)[^\\d?!;\\n]){0,25}";
const FZ_ABSTAND = `${FZ_LUECKE}(?:${FZ_JAHR}${FZ_LUECKE})?${FZ_KEINE_MENGE}`;
const FZ_GROSSE_ZAHL = "(?:\\d{1,3}(?:[. ]\\d{3})+|\\d{4,}|\\d+(?:,\\d+)?\\s*(?:tsd|tausend|mio|millionen))\\b\\.?";
const FZ_BESUCHER = "[a-zäöü]*(?:besucher|gäste|besucherinnen|personen|eintritte|tickets)n?\\b";

/* Steht neben Notizfeldern. */
const OHNE_FIRMENZAHLEN = "keine Zahlen von Karls";

const FIRMENZAHLEN = [
  // 4.500 €, 3 Mio.
  "\\d[\\d.,]*\\s*(?:€|eur\\b|euro\\b|tsd\\.?\\s*€|mio\\b)|(?:€|\\beuro?)\\s*\\d[\\d.,]*",
  // Personalkosten: 40. "Festgehalten" und "Erkenntnisgewinn" sind keine Stichworte.
  `(?:umsatz|umsätze|erlös|personalkosten|lohnkosten|stundenlohn|\\b(?:brutto|netto|monats|jahres)?gehalt(?!en)|gehälter|\\b(?:jahres|roh|rein|netto)?gewinne?\\b|\\bebit)${FZ_ABSTAND}\\d[\\d.,]*`,
  // Besucherzahl 2026: 850
  `(?:besucherzahl|gästezahl|besucheraufkommen)${FZ_ABSTAND}(?:${FZ_GROSSE_ZAHL}|\\d{3,})`,
  // Besucher am Samstag: 4.500
  `${FZ_BESUCHER}${FZ_ABSTAND}${FZ_GROSSE_ZAHL}`,
  // 12.000 zahlende Besucher
  `(?:^|[^\\d.,])(?!${FZ_JAHR})${FZ_GROSSE_ZAHL}\\s*(?:[a-zäöüß]+\\s+)?${FZ_BESUCHER}`,
  // 800 Gäste pro Stunde
  `\\d{3,}\\s*(?:[a-zäöüß]+\\s+)?${FZ_BESUCHER}\\s*(?:/|pro\\b|je\\b|täglich|stündlich)`,
].map(muster => new RegExp(muster, "i"));

/* Die erste gefundene Stelle als Text, sonst null. */
function firmenzahlFinden(text) {
  for (const muster of FIRMENZAHLEN) {
    const treffer = muster.exec(String(text || ""));
    if (treffer) return treffer[0].replace(/^[^\wäöü€]+/i, "").trim();
  }
  return null;
}

/* Meldung für die Oberfläche, null wenn alles in Ordnung ist. */
function keineFirmenzahlen(text) {
  const stelle = firmenzahlFinden(text);
  return stelle ? `Keine Zahlen von Karls: „${stelle}“` : null;
}
