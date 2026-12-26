/* =========================================================================
   Prüft die Regel "keine Zahlen von Karls" (ba-cockpit/regeln/firmenzahlen.js).

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_firmenzahlen_regeln.js
   und ebenso mit Node:
       node tests/test_ba_firmenzahlen_regeln.js
   ========================================================================= */

const LAEUFT_IN_NODE = typeof process !== "undefined" && !!(process.versions && process.versions.node);

/* Liest eine Datei, je nachdem, womit der Test gestartet wurde. */
function lies(pfad) {
  if (LAEUFT_IN_NODE) return require("fs").readFileSync(pfad, "utf8");
  return $.NSString.stringWithContentsOfFileEncodingError(pfad, 4, null).js;
}

/* Der Ordner des Repositorys, ermittelt aus dem Pfad dieser Datei. */
const WURZEL = (function () {
  if (LAEUFT_IN_NODE) return require("path").resolve(__dirname, "..");
  const argumente = $.NSProcessInfo.processInfo.arguments.js.map(function (wert) { return wert.js; });
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_firmenzahlen_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/firmenzahlen.js") + "\n" +
  "({ firmenzahlFinden, keineFirmenzahlen })",
);

let fehlschlaege = 0;
let geprueft = 0;
const ausgabe = [];

function gleich(beschreibung, erhalten, erwartet) {
  geprueft++;
  const a = JSON.stringify(erhalten);
  const b = JSON.stringify(erwartet);
  if (a !== b) {
    fehlschlaege++;
    ausgabe.push("FEHL " + beschreibung + "\n     erhalten: " + a + "\n     erwartet: " + b);
  }
}


/* --- Verboten: der Text und die Stelle, die gemeldet wird ----------------- */

for (const [text, stelle] of [
  ["Ticket kostet 45,50 €", "45,50 €"],
  ["EUR 20", "EUR 20"],
  ["Umsatz 4,2 Mio. im Jahr", "4,2 Mio"],
  ["Umsatz 2025: 12000000", "Umsatz 2025: 12000000"],
  ["Personalkosten bei 40 %", "Personalkosten bei 40"],
  ["GEHÄLTER: 2800", "GEHÄLTER: 2800"],
  ["Gewinn 2026 etwa 5%", "Gewinn 2026 etwa 5"],
  ["Heute 12.000 Besucher", "12.000 Besucher"],
  ["5000 bis 6000 Gäste am Samstag", "6000 Gäste"],
  ["12.000 zahlende Besucher", "12.000 zahlende Besucher"],
  ["3 Millionen Besucher", "3 Millionen Besucher"],
  ["Besucher am Samstag 4.500", "Besucher am Samstag 4.500"],
  ["Tagesgäste ca. 7.300", "Tagesgäste ca. 7.300"],
  ["Besucherzahl 2026: 850", "Besucherzahl 2026: 850"],
  ["Mai 2027 kamen 4 500 Besucherinnen", "4 500 Besucherinnen"],
  ["800 Gäste pro Stunde", "800 Gäste pro"],
  ["Wetter gut\n2.000 Besucher", "2.000 Besucher"],
]) gleich("Verboten: " + text, regeln.firmenzahlFinden(text), stelle);


/* --- Erlaubt -------------------------------------------------------------- */

for (const text of [
  "Umsatz der letzten 3 Jahre?", "Umsatz 2025 und 2026?", "Umsatz Q1 2026", "Umsatzdaten am 12.3. angefragt",
  "Umsatzdaten seit 12. Mai angefragt", "Personalkosten, siehe Kapitel 4.2", "Kassendaten einer Saison",
  "Besucherzahlen 2025/2026", "Besucherzahlen an 2 Tagen zählen", "30 Besucher befragen", "20 Gäste je Erhebungstag befragen",
  "Saison 2027 Besucher befragen", "Am 12.05.2027 Besucher zählen", "Ergebnisse festgehalten: 3 Punkte",
  "Erkenntnisgewinn aus 3 Gesprächen", "Gewinnung von 5 Interviewpartnern", "Mit Ingenieur 2 sprechen", "45 min Wartezeit",
  "Besuchergruppen 3 bis 5", "Umsatz? Dann 3 Interviews", "Umsatz klären\n3 Interviews", "S. 1200 lesen", "Abgabe 05.07.2027",
]) gleich("Erlaubt: " + text, regeln.firmenzahlFinden(text), null);
gleich("Leer", [regeln.firmenzahlFinden(""), regeln.firmenzahlFinden(null), regeln.firmenzahlFinden(undefined)], [null, null, null]);
gleich("Meldung nennt die Stelle", regeln.keineFirmenzahlen("Heute 12.000 Besucher"), "Keine Zahlen von Karls: „12.000 Besucher“");
gleich("Keine Meldung", regeln.keineFirmenzahlen("30 Besucher befragen"), null);


/* --- Kopie im Connector ------------------------------------------------- */

const quelltext = lies(WURZEL + "/ba-cockpit/regeln/firmenzahlen.js");
const connector = lies(WURZEL + "/supabase/functions/ba-mcp/index.ts").replace(/: any(\[\])?/g, "");
gleich("Connector hat dieselben Regeln",
  [["/* Bausteine der Suchmuster", "/* Steht neben"], ["const FIRMENZAHLEN", "/* Meldung"]].map(function (grenzen) {
    const beginn = quelltext.indexOf(grenzen[0]);
    const teil = quelltext.slice(beginn, quelltext.indexOf(grenzen[1], beginn)).trim();
    return beginn > 0 && teil.length > 200 && connector.includes(teil);
  }), [true, true]);


ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Firmenzahlen: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Firmenzahlen: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
