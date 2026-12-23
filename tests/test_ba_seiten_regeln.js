/* =========================================================================
   Prüft die Seitenzahlen der Gliederung (ba-cockpit/regeln/seiten.js) und
   ob die HWR-Vorgaben im Claude-Connector dieselben sind wie in der App.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_seiten_regeln.js
   und ebenso mit Node:
       node tests/test_ba_seiten_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_seiten_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/vorgaben_hwr.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/seiten.js") + "\n" +
  "({ gliederungSeiten, gliederungSumme, seitenStand, SEITEN_MINIMUM, SEITEN_MAXIMUM, BEWERTUNGSFELDER })",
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


/* --- Summe ------------------------------------------------------------- */

const punkt = (id, parent_id, soll_seiten, ist_seiten = 0) => ({ id, parent_id, soll_seiten, ist_seiten });
const wertVon = (punkte, id, feld = "soll_seiten") => regeln.gliederungSeiten(punkte, feld).jePunkt.get(id);

gleich("Leere Gliederung", regeln.gliederungSumme([], "ist_seiten"), 0);
gleich("Rundung", regeln.gliederungSumme([punkt("a", null, 0.1), punkt("b", null, 0.2)], "soll_seiten"), 0.3);
gleich("Zahl als Text, wie sie aus der Datenbank kommen kann", regeln.gliederungSumme([punkt("a", null, "7.5"), punkt("b", null, null)], "soll_seiten"), 7.5);

const ohneWerte = [punkt("t", null, 12), punkt("t1", "t", null), punkt("t2", "t", null)];
gleich("Unterpunkte ohne Wert: das Oberkapitel zählt", regeln.gliederungSumme(ohneWerte, "soll_seiten"), 12);
gleich("Unterpunkte ohne Wert: keine Abweichung", wertVon(ohneWerte, "t").weichtAb, false);

const mitWerten = [punkt("t", null, 12), punkt("t1", "t", 5), punkt("t2", "t", 4.5)];
gleich("Unterpunkte mit Wert: ihre Summe zählt", regeln.gliederungSumme(mitWerten, "soll_seiten"), 9.5);
gleich("Unterpunkte mit Wert: Abweichung gemeldet", wertVon(mitWerten, "t"), { wert: 9.5, eigener: 12, ausUnterpunkten: true, weichtAb: true });

gleich("Nur ein Unterpunkt hat einen Wert", regeln.gliederungSumme([punkt("t", null, 12), punkt("t1", "t", 5), punkt("t2", "t", null)], "soll_seiten"), 5);
gleich("Gleiche Summe ist keine Abweichung", wertVon([punkt("t", null, 0.3), punkt("t1", "t", 0.1), punkt("t2", "t", 0.2)], "t").weichtAb, false);
gleich("Oberkapitel ohne Wert ist keine Abweichung", wertVon([punkt("t", null, null), punkt("t1", "t", 3)], "t").weichtAb, false);
gleich("Null Seiten gelten als kein Wert", regeln.gliederungSumme([punkt("t", null, 12), punkt("t1", "t", 0)], "soll_seiten"), 12);
gleich("Ist rechnet genauso", regeln.gliederungSumme([punkt("t", null, null, 8), punkt("t1", "t", null, 0)], "ist_seiten"), 8);

const dreiEbenen = [punkt("a", null, 20), punkt("a1", "a", 6), punkt("a11", "a1", null), punkt("a2", "a", null), punkt("a21", "a2", 3)];
gleich("Mehrere Ebenen", [wertVon(dreiEbenen, "a1").wert, wertVon(dreiEbenen, "a2").wert, regeln.gliederungSumme(dreiEbenen, "soll_seiten")], [6, 3, 9]);


/* --- Anzeige ------------------------------------------------------------ */

gleich("Stand: zu wenig, viel Zeit", regeln.seitenStand(0, 200), "neutral");
gleich("Stand: 14 Tage vorher noch neutral", regeln.seitenStand(39.5, 14), "neutral");
gleich("Stand: 13 Tage vorher rot", regeln.seitenStand(39.5, 13), "fehler");
gleich("Stand: zu wenig, kein Datum", regeln.seitenStand(10, null), "neutral");
gleich("Stand: 40 genau", regeln.seitenStand(40, 3), "gut");
gleich("Stand: 50 genau", regeln.seitenStand(50, 200), "gut");
gleich("Stand: über 50 immer rot", regeln.seitenStand(50.5, 200), "fehler");


/* --- Connector ---------------------------------------------------------- */

const connector = lies(WURZEL + "/supabase/functions/ba-mcp/index.ts");
const zahlImConnector = name => Number((connector.match(new RegExp("const " + name + " = (\\d+);")) || [])[1]);
gleich("Connector: Seitenziel", [zahlImConnector("SEITEN_MINIMUM"), zahlImConnector("SEITEN_MAXIMUM")], [regeln.SEITEN_MINIMUM, regeln.SEITEN_MAXIMUM]);
gleich("Connector: Bewertungsfelder", JSON.parse((connector.match(/const BEWERTUNGSFELDER = (\[.*\]);/) || [])[1] || "null"), regeln.BEWERTUNGSFELDER);


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Seiten: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Seiten: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
