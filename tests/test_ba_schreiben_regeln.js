/* =========================================================================
   Prüft die Regeln des Moduls Schreiben (ba-cockpit/regeln/schreiben.js):
   Gliederung, Stilcheck und Ampel im Selbstcheck.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_schreiben_regeln.js
   und ebenso mit Node:
       node tests/test_ba_schreiben_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_schreiben_regeln\.js$/.test(wert); });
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
  lies(WURZEL + "/ba-cockpit/regeln/schreiben.js") + "\n" +
  "({ gliederungBaum, gliederungSumme, gliederungPruefen, saetzeTeilen, stilcheck, feldAmpel })",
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


/* --- Gliederung -------------------------------------------------------- */

const p = (id, parent_id, position, titel, soll_seiten, extra = {}) => ({ id, parent_id, position, titel, soll_seiten, ist_seiten: 0, rolle: "normal", ...extra });
const gliederung = [
  p("e", null, 1, "Einleitung", 3, { rolle: "einleitung" }),
  p("t", null, 2, "Theorie", null),
  p("t1", "t", 1, "Crowding", 10),
  p("t2", "t", 2, "Kapazität", 0.5),
  p("m", null, 3, "Methodik", null),
  p("m1", "m", 1, "Einziger", 5),
  p("a", null, 4, "Tief", null), p("a1", "a", 1, "A1", null), p("a2", "a", 2, "A2", 2),
  p("a11", "a1", 1, "A11", null), p("a12", "a1", 2, "A12", 1),
  p("a111", "a11", 1, "A111", 1), p("a112", "a11", 2, "A112", 1),
];
const baum = regeln.gliederungBaum(gliederung);
gleich("Nummern", baum.map(z => z.nummer), ["1", "2", "2.1", "2.2", "3", "3.1", "4", "4.1", "4.1.1", "4.1.1.1", "4.1.1.2", "4.1.2", "4.2"]);
gleich("Ebenen", baum.find(z => z.punkt.id === "a111").ebene, 3);
gleich("Summe Soll nur unterste", regeln.gliederungSumme(gliederung, "soll_seiten"), 3 + 10 + 0.5 + 5 + 1 + 1 + 1 + 2);
gleich("Hinweise", regeln.gliederungPruefen(gliederung), [
  "1 Einleitung: Einleitung 1–2 Seiten",
  "2.2 Kapazität: unter 1 Seite",
  "3 Methodik: nur ein Unterpunkt",
  "Soll gesamt 23,5 statt 40–50 Seiten",
]);
const zuTief = [...gliederung, p("a1111", "a111", 1, "Fünf", 1), p("a1112", "a111", 2, "Fünf b", 1)];
gleich("Fünfte Ebene", regeln.gliederungPruefen(zuTief).filter(h => h.includes("Ebenen")), ["4.1.1.1.1 Fünf: mehr als 4 Ebenen", "4.1.1.1.2 Fünf b: mehr als 4 Ebenen"]);
gleich("Leere Gliederung", regeln.gliederungPruefen([]), []);
gleich("Oberkapitel weicht von Unterpunkten ab", regeln.gliederungPruefen([p("t", null, 1, "Theorie", 12, { ist_seiten: 3 }), p("t1", "t", 1, "A", 25), p("t2", "t", 2, "B", 20, { ist_seiten: 2 })]),
  ["1 Theorie: Soll 12, Unterpunkte 45 Seiten", "1 Theorie: Ist 3, Unterpunkte 2 Seiten"]);
gleich("Soll nur am Oberkapitel zählt", regeln.gliederungPruefen([p("t", null, 1, "Theorie", 12), p("t1", "t", 1, "A", null), p("t2", "t", 2, "B", null)]),
  ["Soll gesamt 12 statt 40–50 Seiten"]);
gleich("Einleitung mit Unterpunkten: Summe entscheidet", regeln.gliederungPruefen([p("e", null, 1, "Einleitung", null), p("e1", "e", 1, "A", 2), p("e2", "e", 2, "B", 2), p("h", null, 2, "Hauptteil", 40)]),
  ["1 Einleitung: Einleitung 1–2 Seiten"]);
gleich("Fazit am Titel erkannt", regeln.gliederungPruefen([p("f", null, 1, "Fazit und Ausblick", 4), p("g", null, 2, "Hauptteil", 40)]),
  ["1 Fazit und Ausblick: Schluss 1–2 Seiten"]);


/* --- Sätze ------------------------------------------------------------- */

gleich("Sätze mit Abkürzungen", regeln.saetzeTeilen("Das ist z. B. wichtig. Vgl. Müller (2020), S. 45. Danach u.a. mehr! Ende"),
  ["Das ist z. B. wichtig.", "Vgl. Müller (2020), S. 45.", "Danach u.a. mehr!", "Ende"]);


/* --- Stilcheck --------------------------------------------------------- */

const markiert = ergebnis => ergebnis.absaetze.flatMap(a => a.saetze.flatMap(s => s.teile.filter(t => t.art).map(t => t.art + ":" + t.text)));
const lang = Array.from({ length: 36 }, (_, i) => "Wort" + i).join(" ") + ".";
const ergebnis = regeln.stilcheck(
  "Wir untersuchen das. Ich denke: quasi klar – siehe S. 3 ff. Sie sehen es. Dabei hilft Ihnen das.\n" +
  "Der Park ist voll. Der Park ist leer.\n" +
  "Überschrift ohne Punkt\n" + lang, ["quasi"]);
gleich("Stil: Markierungen", markiert(ergebnis), [
  "person:Wir", "person:Ich", "doppelpunkt::", "fuellwort:quasi", "strich:–", "ff:ff.", "person:Ihnen",
  "anfang:Der",
]);
gleich("Stil: Sie am Satzanfang nicht markiert", ergebnis.absaetze[0].saetze[2].teile.length, 1);
gleich("Stil: langer Satz", ergebnis.absaetze[3].saetze[0].zuLang, true);
gleich("Stil: Ein-Satz-Absatz, Überschrift zählt nicht", ergebnis.absaetze.map(a => a.einSatz), [false, false, false, true]);
gleich("Stil: Zähler", [ergebnis.zaehler.person, ergebnis.zaehler.lang, ergebnis.zaehler.einSatz, ergebnis.zaehler.anfang], [3, 1, 1, 1]);
gleich("Stil: Wortteile nicht markiert", markiert(regeln.stilcheck("Manche Wirte mancher Art.", ["auch"])), []);
gleich("Stil: Text bleibt vollständig", ergebnis.absaetze[0].saetze.map(s => s.teile.map(t => t.text).join("")).join(" "),
  "Wir untersuchen das. Ich denke: quasi klar – siehe S. 3 ff. Sie sehen es. Dabei hilft Ihnen das.");


/* --- Selbstcheck ------------------------------------------------------- */

gleich("Ampel leer", regeln.feldAmpel([]), null);
gleich("Ampel fehlt, solange nichts bewertet ist", regeln.feldAmpel([{ ampel: null }, { ampel: null }]), null);
gleich("Ampel rot", regeln.feldAmpel([{ ampel: "gruen" }, { ampel: "rot" }]), "rot");
gleich("Ampel gelb bei unbewertet", regeln.feldAmpel([{ ampel: "gruen" }, { ampel: null }]), "gelb");
gleich("Ampel grün", regeln.feldAmpel([{ ampel: "gruen" }]), "gruen");


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Schreiben: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Schreiben: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
