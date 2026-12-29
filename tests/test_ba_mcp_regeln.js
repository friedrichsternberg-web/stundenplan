/* =========================================================================
   Prüft den Quelltext des Claude-Connectors (supabase/functions/ba-mcp):
   Er arbeitet mit dem Dienstschlüssel und umgeht damit die Zeilenrechte der
   Datenbank. Deshalb muss jede Anfrage selbst nach dem Nutzer filtern. Der
   Test schlägt fehl, sobald eine neue Anfrage das vergisst.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_mcp_regeln.js
   und ebenso mit Node:
       node tests/test_ba_mcp_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_mcp_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

let fehlschlaege = 0;
const ausgabe = [];
function pruefe(was, ok, zusatz) {
  if (!ok) fehlschlaege++;
  ausgabe.push((ok ? "  OK   " : "  FEHL ") + was + (ok ? "" : "  -> " + zusatz));
}

/* Alle Stellen, an denen der Quelltext die Datenbank anspricht, je mit den
   folgenden Zeichen bis zum Ende der Anweisung. Die Hilfsfunktion rest()
   selbst zählt nicht, sie bekommt den Pfad fertig übergeben. */
function anfragen(quelltext) {
  return [...quelltext.matchAll(/\brest\("[\s\S]*?;|fetch\(`\$\{URL_BASIS\}\/(?:rest|storage)\/[\s\S]*?\}\);/g)]
    .map(treffer => treffer[0])
    .filter(stelle => !stelle.includes("/rest/v1/${pfad}"));
}

/* Anfragen, die den Nutzer nicht nennen. Die Tabellen mit den Schlüsseln
   (ba_mcp_…) sind ausgenommen: Dort steht der Nutzer erst im Ergebnis. */
function ohneNutzer(quelltext) {
  return anfragen(quelltext).filter(stelle => {
    if (/ba_mcp_(codes|tokens)/.test(stelle)) return false;
    // Lesen, Ändern und Löschen filtern über die Adresse.
    if (/rest\("(GET|PATCH|DELETE)"|method: "HEAD"/.test(stelle)) return !stelle.includes("user_id=eq.${nutzer}");
    // Anlegen und Suchen schicken den Nutzer mit, Dateien liegen in seinem Ordner.
    return !/user_id: nutzer|, nutzer \}|[`/]\$\{nutzer\}\//.test(stelle);
  });
}

const QUELLTEXT = lies(WURZEL + "/supabase/functions/ba-mcp/index.ts");

ausgabe.push("Jede Anfrage nennt den Nutzer");
pruefe("Anfragen werden gefunden", anfragen(QUELLTEXT).length >= 15, anfragen(QUELLTEXT).length);
pruefe("keine Anfrage ohne user_id", !ohneNutzer(QUELLTEXT).length, ohneNutzer(QUELLTEXT).join(" | "));
[["GET", "`ba_fragen?select=*`"], ["PATCH", "`ba_fragen?id=eq.${kennung}`, werte"], ["DELETE", "`ba_fragen?id=eq.${kennung}`"], ["POST", "\"ba_fragen\", werte"]].forEach(function (fall) {
  const luecke = "await rest(\"" + fall[0] + "\", " + fall[1] + ");";
  pruefe("eine Lücke bei " + fall[0] + " fällt auf", ohneNutzer(QUELLTEXT + luecke).length === 1, luecke);
});
const FREMDER_ORDNER = "await fetch(`${URL_BASIS}/storage/v1/object/ba-quellen/${kennung}.pdf`, {});";
pruefe("eine Datei außerhalb des eigenen Ordners fällt auf", ohneNutzer(QUELLTEXT + FREMDER_ORDNER).length === 1, FREMDER_ORDNER);
pruefe("user_id ist kein Feld, das Claude setzen kann", !/user_id: \{ art:/.test(QUELLTEXT), "Feld user_id gefunden");

ausgabe.push("Bereiche und Felder sind vollständig");
["etappen", "erhebungstage", "datenzugang", "gespraeche", "dateien"].forEach(function (bereich) {
  pruefe("Bereich " + bereich, new RegExp("\\b" + bereich + ": \"\\w+\"").test(QUELLTEXT), "fehlt");
});
["faellig_am", "kapitel_id", "lesestatus", "kernaussage", "einwilligung", "anhang_id"].forEach(function (feld) {
  pruefe("Feld " + feld, new RegExp("\\b" + feld + ": \\{ art:").test(QUELLTEXT), "fehlt");
});
["Laufende Etappen:", "Überfällige Schritte:", "Hakt gerade:", "KI-Erlaubnis:"].forEach(function (abschnitt) {
  pruefe("Überblick nennt „" + abschnitt + "“", QUELLTEXT.includes(abschnitt), "fehlt");
});

ausgabe.push(fehlschlaege ? fehlschlaege + " fehlgeschlagen" : "Alles bestanden.");
if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
