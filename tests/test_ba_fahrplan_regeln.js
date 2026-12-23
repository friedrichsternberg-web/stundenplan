/* =========================================================================
   Prüft die Regeln des Fahrplans (ba-cockpit/regeln/fahrplan.js):
   Zustand der Etappen, Überschneidungen, Hinweise und nächste Schritte.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_fahrplan_regeln.js
   und ebenso mit Node:
       node tests/test_ba_fahrplan_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_fahrplan_regeln\.js$/.test(wert); });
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
  "({ etappeZustand, etappenSortieren, etappenUeberlappen, gleichzeitigeEtappen, etappeHinweise," +
  "   schritteZaehlen, schritteSortieren, schrittUeberfaellig, schrittFrist, naechsteSchritte })",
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


/* --- Zustand einer Etappe ------------------------------------------------ */

const zustand = etappe => regeln.etappeZustand(etappe, HEUTE);
gleich("Mitten im Zeitraum läuft", zustand({ beginn: "2027-02-01", ende: "2027-04-25" }), "laeuft");
gleich("Am ersten Tag läuft", zustand({ beginn: HEUTE, ende: "2027-04-25" }), "laeuft");
gleich("Am letzten Tag läuft noch", zustand({ beginn: "2027-01-01", ende: HEUTE }), "laeuft");
gleich("Einen Tag nach dem Ende überfällig", zustand({ beginn: "2027-01-01", ende: "2027-02-09" }), "ueberfaellig");
gleich("Ohne Beginn läuft schon", zustand({ beginn: null, ende: "2027-04-22" }), "laeuft");
gleich("Ohne Ende läuft weiter", zustand({ beginn: "2027-01-01", ende: null }), "laeuft");
gleich("Beginn morgen ist geplant", zustand({ beginn: "2027-02-11", ende: null }), "geplant");
gleich("Ohne Zeitraum ist geplant", zustand({ beginn: null, ende: null }), "geplant");
gleich("Abgeschlossen ist nie überfällig", zustand({ beginn: null, ende: "2027-01-01", abgeschlossen: true }), "abgeschlossen");


/* --- Überschneidungen ---------------------------------------------------- */

const ueberlappen = regeln.etappenUeberlappen;
gleich("Gemeinsame Wochen", ueberlappen({ beginn: "2027-01-04", ende: "2027-04-18" }, { beginn: "2027-02-01", ende: "2027-04-25" }), true);
gleich("Ein gemeinsamer Tag genügt", ueberlappen({ beginn: "2027-01-01", ende: "2027-01-31" }, { beginn: "2027-01-31", ende: "2027-02-28" }), true);
gleich("Direkt nacheinander überlappt nicht", ueberlappen({ beginn: "2027-01-01", ende: "2027-01-31" }, { beginn: "2027-02-01", ende: "2027-02-28" }), false);
gleich("Reihenfolge ist egal", ueberlappen({ beginn: "2027-02-01", ende: "2027-02-28" }, { beginn: "2027-01-01", ende: "2027-01-31" }), false);
gleich("Fehlender Beginn heißt schon immer", ueberlappen({ beginn: null, ende: "2027-04-22" }, { beginn: "2027-01-04", ende: "2027-04-18" }), true);
gleich("Ohne Zeitraum keine Überschneidung", ueberlappen({ beginn: null, ende: null }, { beginn: "2027-01-04", ende: "2027-04-18" }), false);

const A = { id: "a", name: "A", beginn: "2027-01-01", ende: "2027-02-28", reihenfolge: 1 };
const B = { id: "b", name: "B", beginn: "2027-02-01", ende: "2027-03-31", reihenfolge: 2 };
const C = { id: "c", name: "C", beginn: "2027-04-01", ende: "2027-04-30", reihenfolge: 3 };
gleich("Gleichzeitig ohne sich selbst", regeln.gleichzeitigeEtappen(A, [C, B, A]), ["B"]);
gleich("Abgeschlossene zählen nicht", regeln.gleichzeitigeEtappen(A, [A, { ...B, abgeschlossen: true }]), []);
gleich("Sortiert nach Reihenfolge", regeln.etappenSortieren([C, A, B]).map(etappe => etappe.id), ["a", "b", "c"]);


/* --- Hinweise ------------------------------------------------------------ */

const hinweise = regeln.etappeHinweise;
gleich("Nichts zu melden", hinweise(A, [{ erledigt: false, faellig_am: "2027-02-28" }], "2027-07-05"), []);
gleich("Schritt erst nach dem Ende fällig", hinweise(A, [{ erledigt: false, faellig_am: "2027-03-01" }], "2027-07-05"), ["1 Schritt erst nach dem Ende fällig"]);
gleich("Erledigter Schritt zählt nicht", hinweise(A, [{ erledigt: true, faellig_am: "2027-03-01" }], "2027-07-05"), []);
gleich("Ende am Abgabetag ist in Ordnung", hinweise({ ...A, ende: "2027-07-05" }, [], "2027-07-05"), []);
gleich("Ende nach der Abgabe", hinweise({ ...A, ende: "2027-07-06" }, [], "2027-07-05"), ["Ende liegt nach der Abgabe"]);
gleich("Ohne Abgabedatum kein Hinweis", hinweise({ ...A, ende: "2027-07-06" }, [], null), []);
gleich("Abgeschlossen mit offenen Schritten", hinweise({ ...A, abgeschlossen: true }, [{ erledigt: false }, { erledigt: false }, { erledigt: true }], null), ["2 Schritte noch offen"]);
gleich("Abgeschlossen und alles erledigt", hinweise({ ...A, abgeschlossen: true }, [{ erledigt: true }], null), []);


/* --- Schritte ------------------------------------------------------------ */

gleich("Zählen", regeln.schritteZaehlen([{ erledigt: true }, { erledigt: false }]), { erledigt: 1, gesamt: 2 });
gleich("Zählen ohne Schritte", regeln.schritteZaehlen([]), { erledigt: 0, gesamt: 0 });
gleich("Gestern fällig ist überfällig", regeln.schrittUeberfaellig({ faellig_am: "2027-02-09" }, HEUTE), true);
gleich("Heute fällig ist nicht überfällig", regeln.schrittUeberfaellig({ faellig_am: HEUTE }, HEUTE), false);
gleich("Erledigt ist nie überfällig", regeln.schrittUeberfaellig({ faellig_am: "2027-02-09", erledigt: true }, HEUTE), false);
gleich("Frist: überfällig", regeln.schrittFrist({ faellig_am: "2027-02-09" }, HEUTE), "überfällig");
gleich("Frist: heute", regeln.schrittFrist({ faellig_am: HEUTE }, HEUTE), "heute");
gleich("Frist: in Tagen", regeln.schrittFrist({ faellig_am: "2027-02-15" }, HEUTE), "in 5 Tagen");
gleich("Frist: ohne Datum leer", regeln.schrittFrist({ faellig_am: null }, HEUTE), "");


/* --- Nächste Schritte ------------------------------------------------------ */

const schritt = (id, etappe_id, faellig_am, reihenfolge, erledigt = false) => ({ id, etappe_id, faellig_am, reihenfolge, erledigt });
const alle = [
  schritt("laufend", "a", null, 1),
  schritt("geplant", "c", null, 2),
  schritt("eigener", null, null, 3),
  schritt("spaeter", "c", "2027-04-10", 4),
  schritt("ueberfaellig", "a", "2027-02-01", 5),
  schritt("fertig", "a", "2027-01-01", 6, true),
];
const naechste = (schritte, hoechstens) => regeln.naechsteSchritte(schritte, [C, A, B], HEUTE, hoechstens).map(eintrag => eintrag.id);
gleich("Überfällige, dann nach Datum, dann eigene, dann laufende", naechste(alle, 9), ["ueberfaellig", "spaeter", "eigener", "laufend"]);
gleich("Höchstens drei", naechste(alle), ["ueberfaellig", "spaeter", "eigener"]);
gleich("Schritte geplanter Etappen ohne Datum fehlen", naechste([schritt("geplant", "c", null, 1)]), []);
gleich("Erledigte fehlen", naechste([schritt("fertig", "a", null, 1, true)]), []);
gleich("Laufende Etappen nach ihrer Reihenfolge", naechste([schritt("b1", "b", null, 1), schritt("a2", "a", null, 3), schritt("a1", "a", null, 2)]), ["a1", "a2", "b1"]);
gleich("Überfällige Etappe bleibt sichtbar",
  regeln.naechsteSchritte([schritt("x", "a", null, 1)], [{ ...A, ende: "2027-02-01" }], HEUTE).map(eintrag => eintrag.id), ["x"]);
gleich("Abgeschlossene Etappe ohne Datum fehlt",
  regeln.naechsteSchritte([schritt("x", "a", null, 1)], [{ ...A, abgeschlossen: true }], HEUTE), []);


/* --- Connector ----------------------------------------------------------

   Der Claude-Connector enthält dieselben Regeln noch einmal, dort mit
   Typangaben. Ohne diese müssen beide Fassungen Zeichen für Zeichen
   übereinstimmen. */

const connector = lies(WURZEL + "/supabase/functions/ba-mcp/index.ts").replace(/: any(\[\])?/g, "");
for (const name of "etappeZustand, etappenSortieren, schritteSortieren, schrittUeberfaellig, naechsteSchritte".split(", ")) {
  gleich("Connector: gleiche Regel " + name, connector.includes(regeln[name].toString()), true);
}


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Fahrplan: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Fahrplan: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
