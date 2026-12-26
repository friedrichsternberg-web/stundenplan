/* =========================================================================
   Prüft die Regeln des Moduls Nachweise (ba-cockpit/regeln/nachweise.js):
   Sortierung der offenen Fragen und Export des KI-Verzeichnisses.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_nachweise_regeln.js
   und ebenso mit Node:
       node tests/test_ba_nachweise_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_nachweise_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/nachweise.js") + "\n" +
  "({ bezeichnungVon, FRAGE_STATUS, KI_EINSATZFORMEN, fragenSortieren, datumDeutsch," +
  "   kiVerzeichnisZeilen, kiVerzeichnisHtml, kiVerzeichnisText, kiErlaubnisWarnung, kiErlaubnisAbgelegt })",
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


/* --- Bezeichnungen ----------------------------------------------------- */

gleich("Status geklärt mit Umlaut", regeln.bezeichnungVon(regeln.FRAGE_STATUS, "geklaert"), "geklärt");
gleich("Unbekannter Wert bleibt leer", regeln.bezeichnungVon(regeln.FRAGE_STATUS, "weg"), "");
gleich("Einsatzform groß geschrieben", regeln.bezeichnungVon(regeln.KI_EINSATZFORMEN, "recherche"), "Recherche");


/* --- Fragen ------------------------------------------------------------ */

const fragen = [
  { id: "g", status: "geklaert", erstellt_am: "2027-01-01" },
  { id: "o2", status: "offen", erstellt_am: "2027-01-03" },
  { id: "a", status: "angefragt", erstellt_am: "2027-01-01" },
  { id: "o1", status: "offen", erstellt_am: "2027-01-02" },
];
gleich("Fragen: offen, angefragt, geklärt", regeln.fragenSortieren(fragen).map(frage => frage.id), ["o1", "o2", "a", "g"]);
gleich("Fragen: Original bleibt unverändert", fragen.map(frage => frage.id), ["g", "o2", "a", "o1"]);


/* --- KI-Erlaubnis -------------------------------------------------------- */

gleich("Hinweis, solange die Erlaubnis nicht erteilt ist",
  ["offen", "angefragt", "abgelehnt", "erteilt", undefined].map(regeln.kiErlaubnisWarnung),
  ["KI-Erlaubnis liegt noch nicht vor.", "KI-Erlaubnis liegt noch nicht vor.", "KI-Erlaubnis wurde abgelehnt.", null, "KI-Erlaubnis liegt noch nicht vor."]);
gleich("Nachweis zählt erst, wenn er abgelegt ist",
  [[], [{ art: "ki_erlaubnis", abgelegt: false }], [{ art: "sonstiges", abgelegt: true }], [{ art: "ki_erlaubnis", abgelegt: true }]].map(regeln.kiErlaubnisAbgelegt),
  [false, false, false, true]);
const mitChat = { werkzeug: "Claude", datum: "2027-05-03", einsatzform: "recherche", eigene_pruefung: "geprüft", anhang_id: "a1" };
gleich("Export nennt den Chatverlauf", regeln.kiVerzeichnisZeilen([mitChat], [{ id: "a1", dateiname: "Chat_Mai.pdf" }])[0][3],
  "03.05.2027. Eigene Prüfung: geprüft. Chatverlauf im digitalen Anhang: „Chat_Mai.pdf“.");
gleich("Export ohne die Datei im Register", regeln.kiVerzeichnisZeilen([mitChat], [])[0][3], "03.05.2027. Eigene Prüfung: geprüft.");


/* --- KI-Verzeichnis ---------------------------------------------------- */

gleich("Datum deutsch", regeln.datumDeutsch("2027-05-03"), "03.05.2027");
gleich("Datum leer", regeln.datumDeutsch(null), "");

const protokoll = [
  {
    werkzeug: "DeepL Write", version: "", datum: "2027-06-10", einsatzform: "rechtschreibung",
    betroffene_teile: "Kapitel 3", prompt: "", output_kurz: "Kommas korrigiert", eigene_pruefung: "",
    erstellt_am: "2027-06-10T10:00",
  },
  {
    werkzeug: "ChatGPT", version: "GPT-5", datum: "2027-05-03", einsatzform: "recherche",
    betroffene_teile: "Kapitel 2.1", prompt: "Studien zu Crowding in Freizeitparks?",
    output_kurz: "Fünf Titel genannt", eigene_pruefung: "Alle in Primo gesucht, zwei existierten nicht!",
    erstellt_am: "2027-05-03T09:00",
  },
];
const zeilen = regeln.kiVerzeichnisZeilen(protokoll);
gleich("KI: nach Datum sortiert", zeilen.map(zeile => zeile[0]), ["ChatGPT, Version GPT-5", "DeepL Write"]);
gleich("KI: vollständige Zeile", zeilen[0], [
  "ChatGPT, Version GPT-5",
  "Recherche",
  "Kapitel 2.1",
  "03.05.2027. Prompt: „Studien zu Crowding in Freizeitparks?“. Output: Fünf Titel genannt. Eigene Prüfung: Alle in Primo gesucht, zwei existierten nicht!",
]);
gleich("KI: leere Felder fallen weg", zeilen[1][3], "10.06.2027. Output: Kommas korrigiert.");

const html = regeln.kiVerzeichnisHtml([["A <b>", "B & C", "", ""]]);
gleich("HTML: vier Spaltenköpfe", (html.match(/<th /g) || []).length, 4);
gleich("HTML: Sonderzeichen entschärft", html.includes("A &lt;b&gt;") && html.includes("B &amp; C") && !html.includes("<b>"), true);

const text = regeln.kiVerzeichnisText([["Zeile\nmit Umbruch", "Tab\there", "x", "y"]]);
gleich("Text: Kopfzeile mit Tabulatoren", text.split("\n")[0].split("\t").length, 4);
gleich("Text: Umbruch und Tab im Inhalt werden Leerzeichen", text.split("\n")[1], "Zeile mit Umbruch\tTab here\tx\ty");
gleich("Text: genau zwei Zeilen", text.split("\n").length, 2);


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Nachweise: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Nachweise: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
