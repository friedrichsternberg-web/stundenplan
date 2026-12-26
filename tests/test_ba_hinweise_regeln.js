/* =========================================================================
   Prüft die Regeln für "Hakt gerade" (ba-cockpit/regeln/hinweise.js).

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_hinweise_regeln.js
   und ebenso mit Node:
       node tests/test_ba_hinweise_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_hinweise_regeln\.js$/.test(wert); });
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
  lies(WURZEL + "/ba-cockpit/regeln/fahrplan.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/hinweise.js") + "\n" +
  "({ haktGerade, namenAufzaehlen, frageWartetSeit, HOECHSTENS_HINWEISE, FRAGE_GEDULD_TAGE })",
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

const HEUTE = "2027-02-10";


/* Füllt fehlende Bereiche mit leeren Listen auf. */
const LEER = { etappen: [], fragen: [], bausteine: [], quellen: [], zuordnungen: [], gespraeche: [], kiEintraege: [], anhang: [] };
const hakt = daten => regeln.haktGerade(Object.assign({}, LEER, daten), HEUTE);
const kurz = daten => hakt(daten).map(hinweis => hinweis.text + " | " + hinweis.details);

gleich("Ohne Daten nichts", hakt({}), []);


/* --- Etappen --------------------------------------------------------------- */

gleich("Etappe gestern zu Ende", hakt({ etappen: [{ name: "Literatur", ende: "2027-02-09" }] }),
  [{ text: "Etappe überfällig", details: "Literatur", ziel: "#/cockpit/fahrplan" }]);
gleich("Letzter Tag ist nicht überfällig", kurz({ etappen: [{ name: "Literatur", ende: HEUTE }] }), []);
gleich("Abgeschlossene Etappe hakt nicht", kurz({ etappen: [{ name: "Literatur", ende: "2027-01-01", abgeschlossen: true }] }), []);


/* --- KI-Erlaubnis ------------------------------------------------------------ */

gleich("KI-Eintrag ohne Erlaubnis", hakt({ kiEintraege: [{}] }),
  [{ text: "KI-Erlaubnis fehlt im Anhang", details: "1 KI-Eintrag", ziel: "#/nachweise/anhang" }]);
gleich("Mehrere KI-Einträge", kurz({ kiEintraege: [{}, {}] }), ["KI-Erlaubnis fehlt im Anhang | 2 KI-Einträge"]);
gleich("Erlaubnis nur vorgemerkt, nicht abgelegt", kurz({ kiEintraege: [{}], anhang: [{ art: "ki_erlaubnis", abgelegt: false }] }).length, 1);
gleich("Erlaubnis abgelegt", kurz({ kiEintraege: [{}], anhang: [{ art: "ki_erlaubnis", abgelegt: true }] }), []);
gleich("Andere Datei zählt nicht", kurz({ kiEintraege: [{}], anhang: [{ art: "intern", abgelegt: true }] }).length, 1);
gleich("Ohne KI-Einträge kein Hinweis", kurz({ anhang: [] }), []);


/* --- Fragen ------------------------------------------------------------------ */

const frage = (status, angelegt, datum = null) => ({ frage: "F", status, erstellt_am: angelegt + "T10:00:00Z", datum });
gleich("Frage seit 15 Tagen offen", kurz({ fragen: [frage("offen", "2027-01-26")] }), ["Frage länger als 14 Tage offen | F"]);
gleich("Genau 14 Tage sind noch in Ordnung", kurz({ fragen: [frage("offen", "2027-01-27")] }), []);
gleich("Geklärte Frage hakt nicht", kurz({ fragen: [frage("geklaert", "2026-01-01")] }), []);
gleich("Angefragt zählt ab der Anfrage", kurz({ fragen: [frage("angefragt", "2026-12-01", "2027-02-01")] }), []);
gleich("Angefragt und lange her", kurz({ fragen: [frage("angefragt", "2026-12-01", "2027-01-10")] }).length, 1);
gleich("Angefragt ohne Datum zählt ab dem Anlegen", kurz({ fragen: [frage("angefragt", "2026-12-01")] }).length, 1);


/* --- Literatur ---------------------------------------------------------------- */

const bausteine = [{ id: "b1", name: "Yield" }, { id: "b2", name: "Crowding" }];
gleich("Beide Bausteine ohne Kernquelle", hakt({ bausteine }),
  [{ text: "2 Theoriebausteine ohne Kernquelle", details: "Yield, Crowding", ziel: "#/literatur/pruefung" }]);
gleich("Einer versorgt, einer nicht", kurz({
  bausteine, quellen: [{ id: "q", status: "kernquelle" }], zuordnungen: [{ quelle_id: "q", baustein_id: "b1" }],
}), ["Theoriebaustein ohne Kernquelle | Crowding"]);
gleich("Zugeordnete Quelle ist keine Kernquelle", kurz({
  bausteine: [bausteine[0]], quellen: [{ id: "q", status: "gesichtet" }], zuordnungen: [{ quelle_id: "q", baustein_id: "b1" }],
}).length, 1);

const seite = werte => Object.assign({ id: "q", titel: "Seite", typ: "internetquelle", status: "gesichtet", pdf_vorhanden: true, abrufdatum: "2027-01-01" }, werte);
gleich("Internetquelle vollständig", kurz({ quellen: [seite({})] }), []);
gleich("Ohne PDF", hakt({ quellen: [seite({ pdf_vorhanden: false })] }),
  [{ text: "Internetquelle ohne PDF oder Abrufdatum", details: "Seite", ziel: "#/literatur/pruefung" }]);
gleich("Ohne Abrufdatum", kurz({ quellen: [seite({ abrufdatum: null })] }).length, 1);
gleich("Aussortierte Quelle hakt nicht", kurz({ quellen: [seite({ pdf_vorhanden: false, status: "aussortiert" })] }), []);
gleich("Buch braucht kein Abrufdatum", kurz({ quellen: [seite({ typ: "buch", pdf_vorhanden: false, abrufdatum: null })] }), []);


/* --- Gespräche ------------------------------------------------------------------ */

gleich("Gespräch heute ohne Protokoll", hakt({ gespraeche: [{ partner: "Leitung", datum: HEUTE, protokollart: "keins" }] }),
  [{ text: "Gespräch ohne Protokoll", details: "Leitung", ziel: "#/empirie/gespraeche" }]);
gleich("Geplantes Gespräch braucht noch keins", kurz({ gespraeche: [{ partner: "Leitung", datum: "2027-02-11", protokollart: "keins" }] }), []);
gleich("Gespräch ohne Datum", kurz({ gespraeche: [{ partner: "Leitung", datum: null, protokollart: "keins" }] }).length, 1);
gleich("Mit Protokoll", kurz({ gespraeche: [{ partner: "Leitung", datum: HEUTE, protokollart: "inhaltsprotokoll" }] }), []);


/* --- Alles zusammen ---------------------------------------------------------------- */

const alles = {
  etappen: [{ name: "E", ende: "2027-01-01" }], kiEintraege: [{}], fragen: [frage("offen", "2026-12-01")],
  bausteine, quellen: [seite({ pdf_vorhanden: false })], gespraeche: [{ partner: "P", datum: null, protokollart: "keins" }],
};
gleich("Sechs Regeln treffen zu, fünf werden gezeigt", hakt(alles).map(hinweis => hinweis.text.split(" ").slice(0, 2).join(" ")),
  ["Etappe überfällig", "KI-Erlaubnis fehlt", "Frage länger", "2 Theoriebausteine", "Internetquelle ohne"]);

gleich("Zwei Namen ganz", regeln.namenAufzaehlen(["A", "B"]), "A, B");
gleich("Ab drei Namen gekürzt", regeln.namenAufzaehlen(["A", "B", "C"]), "A, B und 1 weitere");
gleich("Viele Namen", regeln.namenAufzaehlen(["A", "B", "C", "D"]), "A, B und 2 weitere");


/* --- Connector ----------------------------------------------------------

   Der Claude-Connector enthält dieselben Regeln noch einmal, dort mit
   Typangaben. Ohne diese müssen beide Fassungen Zeichen für Zeichen
   übereinstimmen. */

const connector = lies(WURZEL + "/supabase/functions/ba-mcp/index.ts").replace(/: (any(\[\])?|Record<string, any\[\]>)/g, "");
for (const name of ["haktGerade", "namenAufzaehlen", "frageWartetSeit"]) {
  gleich("Connector: gleiche Regel " + name, connector.includes(regeln[name].toString()), true);
}
for (const name of ["HOECHSTENS_HINWEISE", "FRAGE_GEDULD_TAGE"]) {
  gleich("Connector: gleicher Wert " + name, connector.includes("const " + name + " = " + regeln[name] + ";"), true);
}


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Hinweise: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Hinweise: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
