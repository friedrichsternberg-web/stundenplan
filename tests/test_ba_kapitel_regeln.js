/* =========================================================================
   Prüft die Regeln der Kapitelseite (ba-cockpit/regeln/kapitel.js): Was
   gehört zu einem Kapitel, wenn seine Unterpunkte mitzählen?

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_kapitel_regeln.js
   und ebenso mit Node:
       node tests/test_ba_kapitel_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_kapitel_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/vorgaben_hwr.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/nachweise.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/schreiben.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/kapitel.js") + "\n" +
  "({ kapitelAuswahl, kapitelName, kapitelMitUnterpunkten, quellenImKapitel, kapitelZaehlen })",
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


const punkt = (id, parent_id, position, titel = id) => ({ id, parent_id, position, titel });
const quelle = (id, kapitel_id = null) => ({ id, kapitel_id });
const zitat = (quelle_id, kapitel_id = null) => ({ quelle_id, kapitel_id });

// 1 Einleitung, 2 Theorie mit 2.1 Crowding (2.1.1 Dichte) und 2.2 Yield
const punkte = [
  punkt("dichte", "crowding", 1, "Dichte"),
  punkt("theorie", null, 2, "Theorie"),
  punkt("yield", "theorie", 2, "Yield"),
  punkt("crowding", "theorie", 1, "Crowding"),
  punkt("einleitung", null, 1, "Einleitung"),
];
const zusammen = kennung => [...regeln.kapitelMitUnterpunkten(punkte, kennung)].sort().join();


/* --- Auswahl und Name --------------------------------------------------- */

gleich("Auswahl in Reihenfolge der Gliederung", regeln.kapitelAuswahl(punkte), [
  ["einleitung", "1 Einleitung"], ["theorie", "2 Theorie"], ["crowding", "2.1 Crowding"], ["dichte", "2.1.1 Dichte"], ["yield", "2.2 Yield"],
]);
gleich("Leere Gliederung", regeln.kapitelAuswahl([]), []);
gleich("Name mit Nummer", regeln.kapitelName(punkte, "yield"), "2.2 Yield");
gleich("Kein Kapitel zugeordnet", regeln.kapitelName(punkte, null), "");
gleich("Kapitel gibt es nicht mehr", regeln.kapitelName(punkte, "weg"), "");


/* --- Unterpunkte --------------------------------------------------------- */

gleich("Oberkapitel über alle Ebenen", zusammen("theorie"), "crowding,dichte,theorie,yield");
gleich("Mittlere Ebene ohne Geschwister", zusammen("crowding"), "crowding,dichte");
gleich("Kapitel ohne Unterpunkte", zusammen("einleitung"), "einleitung");
gleich("Unbekannte Kennung", zusammen("weg"), "weg");
gleich("Kreis in den Daten bleibt nicht hängen",
  [...regeln.kapitelMitUnterpunkten([punkt("a", "b", 1), punkt("b", "a", 1)], "a")].sort(), ["a", "b"]);


/* --- Quellen und Anzahl --------------------------------------------------- */

const quellen = [quelle("q1", "crowding"), quelle("q2", "einleitung"), quelle("q3"), quelle("q4", "yield")];
const zitate = [
  zitat("q1", "crowding"), zitat("q1", "dichte"),  // Quelle hat das Kapitel auch selbst
  zitat("q2", "yield"),                             // Quelle gehört sonst zur Einleitung
  zitat("q3"),                                      // Zitat ohne Kapitel
];
const quellenVon = kennung => regeln.quellenImKapitel(quellen, zitate, regeln.kapitelMitUnterpunkten(punkte, kennung)).map(eintrag => eintrag.id).join();

gleich("Über Hauptkapitel und über Zitat, jede Quelle einmal", quellenVon("theorie"), "q1,q2,q4");
gleich("Nur über ein Zitat im Unterpunkt", quellenVon("dichte"), "q1");
gleich("Nur über das Hauptkapitel", quellenVon("einleitung"), "q2");
gleich("Einträge ohne Kapitel zählen nirgends",
  ["einleitung", "theorie"].some(kennung => quellenVon(kennung).includes("q3")), false);

gleich("Anzahl am Oberkapitel", regeln.kapitelZaehlen(punkte, quellen, zitate, "theorie"), { quellen: 3, zitate: 3 });
gleich("Anzahl am Unterpunkt", regeln.kapitelZaehlen(punkte, quellen, zitate, "yield"), { quellen: 2, zitate: 1 });
gleich("Ohne Quellen und Zitate", regeln.kapitelZaehlen(punkte, [], [], "theorie"), { quellen: 0, zitate: 0 });


ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Kapitel: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Kapitel: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
