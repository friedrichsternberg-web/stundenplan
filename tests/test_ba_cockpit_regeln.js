/* =========================================================================
   Prüft die Regeln des BA-Cockpits (ba-cockpit/regeln/cockpit.js):
   Countdown, Phase, Seitensumme und Stand des digitalen Anhangs.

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
  lies(WURZEL + "/ba-cockpit/regeln/cockpit.js") + "\n" +
  "({ heuteAlsText, tageZwischen, countdownBestimmen, countdownText, termineSortieren," +
  "   phaseBestimmen, PHASEN, seitenSumme, seitenImZielbereich, anhangStand })",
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


/* --- Phase ------------------------------------------------------------- */

const phase = (heute, liste) => regeln.PHASEN[regeln.phaseBestimmen(heute, liste)];
const mitSchreibmonat = termine.map(t =>
  t.schluessel === "schreibmonat" ? Object.assign({}, t, { beginn: "2027-06-01", ende: "2027-06-30" }) : t);

gleich("Phase heute (Dezember 2026)", phase("2026-12-18", termine), "Vorbereitung");
gleich("Phase am Tag vor der Themenvergabe", phase("2027-04-21", termine), "Vorbereitung");
gleich("Phase am Tag der Themenvergabe", phase("2027-04-22", termine), "Bearbeitung");
gleich("Ohne Schreibmonat bleibt es Bearbeitung", phase("2027-06-15", termine), "Bearbeitung");
gleich("Schreibmonat beginnt", phase("2027-06-01", mitSchreibmonat), "Schreibphase");
gleich("Tag vor Schreibmonat", phase("2027-05-31", mitSchreibmonat), "Bearbeitung");
gleich("15 Tage vor Abgabe noch kein Endspurt", phase("2027-06-20", mitSchreibmonat), "Schreibphase");
gleich("14 Tage inklusive Abgabetag: Endspurt ab 22.06.", phase("2027-06-22", mitSchreibmonat), "Endspurt");
gleich("21.06. ist noch kein Endspurt", phase("2027-06-21", mitSchreibmonat), "Schreibphase");
gleich("Abgabetag selbst ist Endspurt", phase("2027-07-05", mitSchreibmonat), "Endspurt");
gleich("Tag nach der Abgabe", phase("2027-07-06", mitSchreibmonat), "Abgegeben");
gleich("Ohne Termine: Vorbereitung", phase("2027-07-06", []), "Vorbereitung");
gleich("Umbenannter Termin zählt über den Schlüssel",
  phase("2027-07-06", [{ bezeichnung: "Upload S.A.M.", beginn: "2027-07-05", schluessel: "abgabe" }]), "Abgegeben");


/* --- Seiten ------------------------------------------------------------ */

const gliederung = [
  { id: "1", parent_id: null, ist_seiten: 2 },        // Einleitung, ohne Unterpunkte
  { id: "2", parent_id: null, ist_seiten: 99 },       // Kapitel mit Unterpunkten: zählt nicht selbst
  { id: "2.1", parent_id: "2", ist_seiten: 10.5 },
  { id: "2.2", parent_id: "2", ist_seiten: "7.5" },   // Zahl als Text, wie sie aus der Datenbank kommen kann
  { id: "3", parent_id: null, ist_seiten: null },
];

gleich("Seiten: nur unterste Punkte", regeln.seitenSumme(gliederung), 20);
gleich("Seiten: leere Gliederung", regeln.seitenSumme([]), 0);
gleich("Seiten: Rundung", regeln.seitenSumme([{ id: "a", ist_seiten: 0.1 }, { id: "b", ist_seiten: 0.2 }]), 0.3);
gleich("Zielbereich: 39,5 zu wenig", regeln.seitenImZielbereich(39.5), false);
gleich("Zielbereich: 40 genau", regeln.seitenImZielbereich(40), true);
gleich("Zielbereich: 50 genau", regeln.seitenImZielbereich(50), true);
gleich("Zielbereich: 50,5 zu viel", regeln.seitenImZielbereich(50.5), false);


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
