/* =========================================================================
   Prüft die Regeln des Moduls Empirie (ba-cockpit/regeln/empirie.js).

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_empirie_regeln.js
   und ebenso mit Node:
       node tests/test_ba_empirie_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_empirie_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/empirie.js") + "\n" +
  "({ tageJeAuslastung, erhebungstageSortieren, erhebungstagHinweise, datenzugangSortieren, einwilligungFehlt })",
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


const tag = (datum, auslastung = "hoch", status = "geplant", mehr = {}) => ({ id: datum, datum, auslastung, status, daten_gesichert: false, ...mehr });
const HEUTE = "2027-05-10";


/* --- Stand je Auslastung --------------------------------------------------- */

gleich("Erledigt und gesamt, ausgefallene zählen nicht",
  regeln.tageJeAuslastung([tag("2027-05-01", "hoch", "erledigt"), tag("2027-05-02"), tag("2027-05-03", "hoch", "ausgefallen"), tag("2027-05-04", "niedrig")]),
  [{ auslastung: "niedrig", erledigt: 0, gesamt: 1 }, { auslastung: "mittel", erledigt: 0, gesamt: 0 }, { auslastung: "hoch", erledigt: 1, gesamt: 2 }]);
gleich("Ohne Tage stehen trotzdem alle drei da", regeln.tageJeAuslastung([]).map(gruppe => gruppe.gesamt), [0, 0, 0]);


/* --- Liste --------------------------------------------------------------------- */

gleich("Nach Datum, am selben Tag nach dem Anlegen",
  regeln.erhebungstageSortieren([tag("2027-05-09"), { ...tag("2027-05-02"), id: "zweiter", erstellt_am: "2027-01-02" }, { ...tag("2027-05-02"), id: "erster", erstellt_am: "2027-01-01" }]).map(eintrag => eintrag.id),
  ["erster", "zweiter", "2027-05-09"]);
const hinweis = (...angaben) => regeln.erhebungstagHinweise(tag(...angaben), HEUTE).map(([text]) => text).join();
gleich("Geplant in der Zukunft und heute: nichts", [hinweis("2027-05-11"), hinweis(HEUTE)], ["", ""]);
gleich("Geplant, aber vorbei", hinweis("2027-05-09"), "noch offen");
gleich("Erledigt ohne Sicherung", hinweis("2027-05-09", "hoch", "erledigt"), "nicht gesichert");
gleich("Erledigt und gesichert", hinweis("2027-05-09", "hoch", "erledigt", { daten_gesichert: true }), "erledigt");
gleich("Ausgefallen", hinweis("2027-05-09", "hoch", "ausgefallen"), "ausgefallen");


/* --- Datenzugang und Einwilligung -------------------------------------------- */

gleich("Offenes zuerst, freigegeben zuletzt",
  regeln.datenzugangSortieren(["freigegeben", "abgelehnt", "offen", "angefragt"].map(status => ({ status }))).map(eintrag => eintrag.status),
  ["offen", "angefragt", "abgelehnt", "freigegeben"]);
gleich("Einwilligung fehlt nur bei einer Aufnahme",
  [[true, false], [true, true], [false, false], [true, undefined]].map(([audio_vorhanden, einwilligung]) => regeln.einwilligungFehlt({ audio_vorhanden, einwilligung })),
  [true, false, false, true]);


ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Empirie: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Empirie: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
