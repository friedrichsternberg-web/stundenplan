/* =========================================================================
   Prüft die Regeln des BA-Cockpits (ba-cockpit/regeln/cockpit.js):
   Countdown, Abgabe-Checkliste und Stand des digitalen Anhangs.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_cockpit_regeln.js
   und ebenso mit Node:
       node tests/test_ba_cockpit_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_cockpit_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/vorgaben_hwr.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/cockpit.js") + "\n" +
  "({ heuteAlsText, tageZwischen, countdownBestimmen, countdownText, termineSortieren," +
  "   checklisteOffen, anhangStand })",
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


/* --- Datum ------------------------------------------------------------- */

gleich("heuteAlsText mit führenden Nullen", regeln.heuteAlsText(new Date(2027, 0, 5, 23, 59)), "2027-01-05");
gleich("Tage im selben Monat", regeln.tageZwischen("2027-07-01", "2027-07-05"), 4);
gleich("Tage rückwärts sind negativ", regeln.tageZwischen("2027-07-05", "2027-07-01"), -4);
gleich("Zeitumstellung im März verschluckt keinen Tag", regeln.tageZwischen("2027-03-27", "2027-03-29"), 2);
gleich("Zeitumstellung im Oktober verschluckt keinen Tag", regeln.tageZwischen("2026-10-24", "2026-10-26"), 2);
gleich("Schaltjahr 2028", regeln.tageZwischen("2028-02-28", "2028-03-01"), 2);
gleich("Bearbeitungszeit 26.04. bis 05.07.2027 sind 10 Wochen", regeln.tageZwischen("2027-04-26", "2027-07-05"), 70);


/* --- Countdown --------------------------------------------------------- */

const abgabe = { beginn: "2027-07-05", ende: null };
const pruefung = { beginn: "2027-09-13", ende: "2027-09-30" };

gleich("Countdown ohne Datum", regeln.countdownBestimmen("2027-01-01", { beginn: null }), { zustand: "offen", tage: null });
gleich("Countdown in der Zukunft", regeln.countdownBestimmen("2027-07-01", abgabe), { zustand: "bevorstehend", tage: 4 });
gleich("Countdown heute", regeln.countdownBestimmen("2027-07-05", abgabe), { zustand: "heute", tage: 0 });
gleich("Countdown vorbei", regeln.countdownBestimmen("2027-07-06", abgabe), { zustand: "vorbei", tage: 1 });
gleich("Zeitraum beginnt heute", regeln.countdownBestimmen("2027-09-13", pruefung).zustand, "heute");
gleich("Zeitraum läuft", regeln.countdownBestimmen("2027-09-20", pruefung), { zustand: "laeuft", tage: 10 });
gleich("Zeitraum letzter Tag läuft noch", regeln.countdownBestimmen("2027-09-30", pruefung).zustand, "laeuft");
gleich("Zeitraum danach vorbei", regeln.countdownBestimmen("2027-10-01", pruefung).zustand, "vorbei");

gleich("Text: morgen", regeln.countdownText({ zustand: "bevorstehend", tage: 1 }), "morgen");
gleich("Text: in Tagen", regeln.countdownText({ zustand: "bevorstehend", tage: 12 }), "in 12 Tagen");
gleich("Text: ohne Datum", regeln.countdownText({ zustand: "offen", tage: null }), "festlegen");


/* --- Sortierung -------------------------------------------------------- */

const termine = [
  { bezeichnung: "Themenvergabe", beginn: "2027-04-22", schluessel: "themenvergabe", reihenfolge: 1 },
  { bezeichnung: "Beginn Praxisphase", beginn: "2027-04-26", schluessel: "praxisbeginn", reihenfolge: 2 },
  { bezeichnung: "Schreibmonat", beginn: null, schluessel: "schreibmonat", reihenfolge: 3 },
  { bezeichnung: "Abgabe", beginn: "2027-07-05", schluessel: "abgabe", reihenfolge: 4 },
  { bezeichnung: "Mündliche Prüfung", beginn: "2027-09-13", ende: "2027-09-30", schluessel: "pruefung", reihenfolge: 5 },
];

gleich("Sortierung vor allem: nach Datum, ohne Datum am Ende",
  regeln.termineSortieren("2026-12-18", termine).map(t => t.bezeichnung),
  ["Themenvergabe", "Beginn Praxisphase", "Abgabe", "Mündliche Prüfung", "Schreibmonat"]);
gleich("Sortierung im Mai: Vergangenes ans Ende",
  regeln.termineSortieren("2027-05-01", termine).map(t => t.bezeichnung),
  ["Abgabe", "Mündliche Prüfung", "Schreibmonat", "Themenvergabe", "Beginn Praxisphase"]);


/* --- Checkliste ---------------------------------------------------------- */

gleich("31 Tage vorher noch zu", regeln.checklisteOffen("2027-06-04", "2027-07-05"), false);
gleich("30 Tage vorher offen", regeln.checklisteOffen("2027-06-05", "2027-07-05"), true);
gleich("Nach der Abgabe weiter offen", regeln.checklisteOffen("2027-07-06", "2027-07-05"), true);
gleich("Ohne Abgabedatum zu", regeln.checklisteOffen("2027-06-05", null), false);


/* --- Anhang ------------------------------------------------------------ */

gleich("Anhang leer ist nicht vollständig", regeln.anhangStand([]), { gesamt: 0, abgelegt: 0, vollstaendig: false });
gleich("Anhang teilweise", regeln.anhangStand([{ abgelegt: true }, { abgelegt: false }]), { gesamt: 2, abgelegt: 1, vollstaendig: false });
gleich("Anhang komplett", regeln.anhangStand([{ abgelegt: true }, { abgelegt: true }]), { gesamt: 2, abgelegt: 2, vollstaendig: true });


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Regeln: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Regeln: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
