/* =========================================================================
   Prüft die Datensicherung (ba-cockpit/regeln/sicherung.js): Jede Tabelle
   aus den SQL-Dateien muss in der Sicherung stehen.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_sicherung_regeln.js
   und ebenso mit Node:
       node tests/test_ba_sicherung_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_sicherung_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/sicherung.js") + "\n" +
  "({ SICHERUNG_TABELLEN, sicherungDateiname, sicherungInhalt })",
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


/* --- Vollständigkeit ---------------------------------------------------- */

/* Alle SQL-Dateien im Ordner datenbank/. */
function sqlDateien() {
  const ordner = WURZEL + "/ba-cockpit/datenbank";
  const namen = LAEUFT_IN_NODE
    ? require("fs").readdirSync(ordner)
    : $.NSFileManager.defaultManager.contentsOfDirectoryAtPathError(ordner, null).js.map(function (name) { return name.js; });
  return namen.filter(function (name) { return /\.sql$/.test(name); }).map(function (name) { return lies(ordner + "/" + name); });
}

const angelegt = [];
for (const sql of sqlDateien()) {
  for (const treffer of sql.matchAll(/create table (?:if not exists )?(?:public\.)?(ba_\w+)/gi)) angelegt.push(treffer[1]);
}
const OHNE_SICHERUNG = ["ba_mcp_codes", "ba_mcp_tokens", "ba_quellen_texte"];
const gesichert = regeln.SICHERUNG_TABELLEN.map(eintrag => eintrag[0]);

gleich("SQL-Dateien gefunden", angelegt.length > 10, true);
gleich("Jede Tabelle ist in der Sicherung", angelegt.filter(name => !OHNE_SICHERUNG.includes(name)).sort(), [...gesichert].sort());
gleich("Schlüssel der Claude-Verbindung sind nicht dabei", gesichert.filter(name => OHNE_SICHERUNG.includes(name)), []);
gleich("Jede Tabelle hat eine Sortierung", regeln.SICHERUNG_TABELLEN.every(eintrag => eintrag[1].length > 0), true);


/* --- Datei --------------------------------------------------------------- */

gleich("Dateiname mit Datum", regeln.sicherungDateiname("2027-01-05"), "BA-Cockpit_Sicherung_2027-01-05.json");
gleich("Inhalt lässt sich lesen", JSON.parse(regeln.sicherungInhalt({ ba_fragen: [{ frage: "Größe?" }], ba_anhang: [] }, "2027-01-05T10:00:00Z")),
  { app: "BA-Cockpit", gesichert_am: "2027-01-05T10:00:00Z", tabellen: { ba_fragen: [{ frage: "Größe?" }], ba_anhang: [] } });


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Sicherung: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Sicherung: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
