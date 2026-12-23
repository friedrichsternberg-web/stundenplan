/* =========================================================================
   Prüft die Regeln des Notizbretts (ba-cockpit/regeln/notizen.js): Raster,
   Reihenfolge und Aufräumen.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_notizen_regeln.js
   und ebenso mit Node:
       node tests/test_ba_notizen_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_notizen_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/notizen.js") +
  "\n({ notizEinrasten, notizBreite, notizenReihenfolge, notizenAufraeumen, notizenPlatzieren })",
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


const feld = (id, x, y, breite = 280, hoehe = 90, erstellt_am = "") => ({ id, x, y, breite, hoehe, erstellt_am });
const plaetze = ergebnis => [...ergebnis].map(([id, { x, y }]) => `${id} ${x},${y}`).sort();

gleich("Einrasten auf 20 Pixel", [0, 9, 10, 47, -30].map(regeln.notizEinrasten), [0, 0, 20, 40, 0]);
gleich("Breite bleibt in den Grenzen", [10, 305, 5000].map(regeln.notizBreite), [160, 300, 800]);

gleich("Reihenfolge: oben vor unten, links vor rechts, ohne Platz zuletzt",
  regeln.notizenReihenfolge([feld("neu2", null, null, 280, 90, "2027-02"), feld("unten", 0, 300), feld("rechts", 400, 20), feld("neu1", null, null, 280, 90, "2027-01"), feld("links", 0, 20)]).map(n => n.id),
  ["links", "rechts", "unten", "neu1", "neu2"]);
gleich("Reihenfolge: leeres Brett", regeln.notizenReihenfolge([]), []);

gleich("Aufräumen: Spalten bleiben, Überlappung verschwindet",
  plaetze(regeln.notizenAufraeumen([feld("a", 60, 40), feld("b", 100, 60), feld("c", 460, 200)])),
  ["a 20,20", "b 20,140", "c 320,20"]);
gleich("Aufräumen: breites Feld schiebt die nächste Spalte weiter",
  plaetze(regeln.notizenAufraeumen([feld("a", 0, 0, 400), feld("b", 500, 0)])), ["a 20,20", "b 440,20"]);
gleich("Aufräumen: zweimal ändert nichts mehr", (() => {
  const felder = [feld("a", 60, 40), feld("b", 100, 60), feld("c", 460, 200), feld("d", 380, 700, 500, 33)];
  const einmal = regeln.notizenAufraeumen(felder);
  return JSON.stringify(plaetze(regeln.notizenAufraeumen(felder.map(f => ({ ...f, ...einmal.get(f.id) }))))) === JSON.stringify(plaetze(einmal));
})(), true);
gleich("Aufräumen: leeres Brett", plaetze(regeln.notizenAufraeumen([])), []);

gleich("Platz auf dem leeren Brett", plaetze(regeln.notizenPlatzieren([feld("a", null, null)], 1000)), ["a 20,20"]);
gleich("Ohne Platz: in Reihen unter den vorhandenen",
  plaetze(regeln.notizenPlatzieren([feld("alt", 200, 100), feld("a", null, null, 280, 90, "1"), feld("b", null, null, 280, 200, "2"), feld("c", null, null, 280, 90, "3")], 700)),
  ["a 20,220", "b 320,220", "c 20,440"]);
gleich("Schmales Brett: alles untereinander, keine Endlosschleife",
  plaetze(regeln.notizenPlatzieren([feld("a", null, null, 280, 90, "1"), feld("b", null, null, 280, 90, "2")], 100)), ["a 20,20", "b 20,140"]);
gleich("Alle haben Platz: nichts zu tun", plaetze(regeln.notizenPlatzieren([feld("a", 0, 0)], 1000)), []);


ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Notizen: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Notizen: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
