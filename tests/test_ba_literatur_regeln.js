/* =========================================================================
   Prüft die Regeln des Moduls Literatur (ba-cockpit/regeln/literatur.js):
   Kurzbeleg, Literaturverzeichnis, Ampel, Alter, Warnungen, Zotero-Import.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_literatur_regeln.js
   und ebenso mit Node:
       node tests/test_ba_literatur_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_literatur_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/vorgaben_hwr.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/literatur.js") + "\n" +
  "({ personenAusText, personenAlsText, personenKurz, jahresZusaetze, seitenText, kurzbeleg," +
  "   doiAdresse, verzeichnisEintrag, literaturverzeichnis, bausteinAmpeln, durchschnittsalter," +
  "   quellenWarnungen, csvLesen, zoteroImport, auflageAusschreiben, importVorschau, fehlendeAngaben," +
  "   doiKern, titelVergleichbar, istDieselbeQuelle, quellenOhneZitat, quellePasstZumFilter, OHNE_BAUSTEIN, LESESTATUS })",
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


/* --- Personen ---------------------------------------------------------- */

const mueller = regeln.personenAusText("Müller, Anna");
gleich("Person lesen", mueller, [{ nachname: "Müller", vorname: "Anna" }]);
gleich("Personen hin und zurück", regeln.personenAlsText(regeln.personenAusText(" Müller, Anna ; Schmidt ,Bernd;")), "Müller, Anna; Schmidt, Bernd");
gleich("Kurz: ohne Verfasser", regeln.personenKurz([]), "o.V.");
gleich("Kurz: zwei", regeln.personenKurz(regeln.personenAusText("Müller, A; Schmidt, B")), "Müller/Schmidt");
gleich("Kurz: drei", regeln.personenKurz(regeln.personenAusText("Müller, A; Schmidt, B; Lang, C")), "Müller u.a.");


/* --- Seiten und Kurzbeleg ---------------------------------------------- */

gleich("Seite einzeln", regeln.seitenText(45, null), "S. 45");
gleich("Seite gleich", regeln.seitenText(45, 45), "S. 45");
gleich("Zwei Seiten mit f.", regeln.seitenText(45, 46), "S. 45 f.");
gleich("Bereich ohne ff.", regeln.seitenText(45, 48), "S. 45-48");
gleich("Keine Seite", regeln.seitenText(null, null), "");

const q1 = { id: "1", typ: "buch", autoren: mueller, jahr: 2020, titel: "Beta", status: "kernquelle" };
const q2 = { id: "2", typ: "buch", autoren: mueller, jahr: 2020, titel: "Alpha", status: "ergaenzung" };
const q3 = { id: "3", typ: "buch", autoren: mueller, jahr: 2020, titel: "Gamma", status: "aussortiert" };
const zusaetze = regeln.jahresZusaetze([q1, q2, q3]);
gleich("Zusatz a/b nach Titel, aussortiert zählt nicht", zusaetze, { 2: "a", 1: "b" });
gleich("Kurzbeleg sinngemäß", regeln.kurzbeleg(q1, zusaetze, 45, null, false), "Vgl. Müller (2020b), S. 45.");
gleich("Kurzbeleg wörtlich", regeln.kurzbeleg(q1, zusaetze, 45, 46, true), "Müller (2020b), S. 45 f.");
gleich("Kurzbeleg ohne Jahr und Verfasser", regeln.kurzbeleg({ id: "x", autoren: [], titel: "T" }, {}, null, null, false), "Vgl. o.V. (o.J.).");


/* --- Verzeichnis ------------------------------------------------------- */

gleich("DOI aus Adresse", regeln.doiAdresse("https://dx.doi.org/10.1/abc"), "https://doi.org/10.1/abc");
gleich("DOI mit Präfix", regeln.doiAdresse("doi: 10.1/abc"), "https://doi.org/10.1/abc");

gleich("Buch", regeln.verzeichnisEintrag({ typ: "buch", autoren: mueller, jahr: 2020, titel: "Freizeitparks", ort: "Berlin", auflage: "2. Aufl.", doi: "10.1/x" }, {}),
  "Müller, Anna (2020): Freizeitparks, Berlin, 2. Aufl. (DOI: https://doi.org/10.1/x).");
gleich("Buch ohne Ort und Jahr", regeln.verzeichnisEintrag({ typ: "buch", autoren: [], titel: "Ohne" }, {}),
  "o.V. (o.J.): Ohne, o.O.");
gleich("Artikel", regeln.verzeichnisEintrag({ typ: "zeitschriftenartikel", autoren: regeln.personenAusText("Kemperman, Astrid; Borgers, Aloys"), jahr: 2000, titel: "Crowding", zeitschrift: "Tourism Management", jahrgang: "21", heft: "3", seite_von: 223, seite_bis: 235, doi: "10.1016/x" }, {}),
  "Kemperman, Astrid/Borgers, Aloys (2000): Crowding, in: Tourism Management, Jg. 21, Nr. 3, 2000, S. 223-235 (https://doi.org/10.1016/x).");
gleich("Sammelwerk", regeln.verzeichnisEintrag({ typ: "sammelwerksbeitrag", autoren: mueller, jahr: 2019, titel: "Kapitel", herausgeber: regeln.personenAusText("Lang, Carl"), sammelwerk: "Handbuch", ort: "Wiesbaden", seite_von: 10, seite_bis: 11 }, {}),
  "Müller, Anna (2019): Kapitel, in: Lang, Carl (Hrsg.): Handbuch, Wiesbaden, 2019, S. 10 f.");
gleich("Internetquelle", regeln.verzeichnisEintrag({ typ: "internetquelle", autoren: [], jahr: 2024, titel: "Statistik", website_name: "Statista", url: "https://statista.com/x", abrufdatum: "2027-05-03" }, {}),
  "o.V. (2024): Statistik, Statista, https://statista.com/x. Abgerufen am 03.05.2027.");

const verzeichnis = regeln.literaturverzeichnis([
  q1, q2, q3,
  { id: "4", typ: "buch", autoren: regeln.personenAusText("Abel, Zoe"), jahr: 2022, titel: "Z", ort: "Köln", status: "ergaenzung" },
  { id: "5", typ: "buch", autoren: mueller, jahr: 2018, titel: "Früh", ort: "Köln", status: "ergaenzung" },
]);
gleich("Verzeichnis: alphabetisch, chronologisch, a vor b, ohne aussortierte", verzeichnis.map(({ text }) => text.slice(0, text.indexOf(":"))), [
  "Abel, Zoe (2022)", "Müller, Anna (2018)", "Müller, Anna (2020a)", "Müller, Anna (2020b)",
]);


/* --- Prüfungen --------------------------------------------------------- */

const bausteine = [{ id: "b1", name: "Crowding" }, { id: "b2", name: "Methodik" }, { id: "b3", name: "Leer" }];
const quellen = [1, 2, 3, 4].map(n => ({ id: "k" + n, status: n < 4 ? "kernquelle" : "ergaenzung" }));
const zuordnungen = [
  { quelle_id: "k1", baustein_id: "b1" }, { quelle_id: "k2", baustein_id: "b1" }, { quelle_id: "k3", baustein_id: "b1" },
  { quelle_id: "k1", baustein_id: "b2" }, { quelle_id: "k4", baustein_id: "b2" }, { quelle_id: "k4", baustein_id: "b3" },
];
gleich("Ampeln", regeln.bausteinAmpeln(bausteine, quellen, zuordnungen).map(z => z.ampel + z.anzahl), ["gruen3", "gelb1", "rot0"]);
gleich("Ampeln: nur gelesene Kernquellen zählen als gelesen", regeln.bausteinAmpeln(bausteine, [
  { id: "k1", status: "kernquelle", lesestatus: "gelesen" }, { id: "k2", status: "kernquelle", lesestatus: "angelesen" },
  { id: "k3", status: "kernquelle", lesestatus: "ungelesen" }, { id: "k4", status: "ergaenzung", lesestatus: "gelesen" },
], zuordnungen).map(z => `${z.gelesen}/${z.anzahl}`), ["1/3", "1/1", "0/0"]);


/* --- Ohne Zitat ---------------------------------------------------------- */

const ohneZitat = (quellenHier, zitate) => [...regeln.quellenOhneZitat(quellenHier, zitate)];
gleich("Ohne Zitat: nur Quellen, aus denen keins eingetragen ist",
  ohneZitat([{ id: "a", status: "kernquelle" }, { id: "b", status: "ergaenzung" }], [{ quelle_id: "a" }, { quelle_id: "a" }]), ["b"]);
gleich("Ohne Zitat: aussortierte stehen nicht im Verzeichnis", ohneZitat([{ id: "a", status: "aussortiert" }], []), []);
gleich("Ohne Zitat: noch gar keine Zitate", ohneZitat([{ id: "a", status: "kernquelle" }], []), ["a"]);


/* --- Filter ---------------------------------------------------------------- */

const gefiltert = filter => [
  { id: "a", status: "kernquelle", lesestatus: "gelesen", bausteine: ["b1", "b2"] },
  { id: "b", status: "kernquelle", lesestatus: "ungelesen", bausteine: [] },
  { id: "c", status: "ergaenzung", lesestatus: "gelesen" },
].filter(quelle => regeln.quellePasstZumFilter(quelle, { status: "", lesestatus: "", baustein: "", ...filter })).map(quelle => quelle.id).join("");
gleich("Filter: leer lässt alles durch", gefiltert({}), "abc");
gleich("Filter: Status", gefiltert({ status: "kernquelle" }), "ab");
gleich("Filter: Lesestatus", gefiltert({ lesestatus: "gelesen" }), "ac");
gleich("Filter: einer von mehreren Bausteinen", gefiltert({ baustein: "b2" }), "a");
gleich("Filter: ohne Baustein", gefiltert({ baustein: regeln.OHNE_BAUSTEIN }), "bc");
gleich("Filter: alle müssen zutreffen", gefiltert({ status: "kernquelle", lesestatus: "gelesen", baustein: regeln.OHNE_BAUSTEIN }), "");

gleich("Alter ohne Standardwerk und aussortierte", regeln.durchschnittsalter([
  { jahr: 2020, status: "kernquelle" }, { jahr: 2024, status: "ergaenzung" },
  { jahr: 1980, status: "kernquelle", standardwerk: true }, { jahr: 1990, status: "aussortiert" }, { status: "kernquelle" },
], 2027), 5);
gleich("Alter ohne Quellen", regeln.durchschnittsalter([], 2027), null);

gleich("Warnungen Internetquelle", regeln.quellenWarnungen({ typ: "internetquelle", wissenschaftlich: false, primaerquelle: false, pdf_vorhanden: false, status: "ergaenzung" }),
  ["nicht wissenschaftlich", "Sekundärquelle", "Abrufdatum fehlt", "PDF fehlt"]);
gleich("Keine Warnung bei gutem Buch", regeln.quellenWarnungen({ typ: "buch", wissenschaftlich: true, primaerquelle: true, status: "kernquelle" }), []);
gleich("Aussortierte ohne Warnung", regeln.quellenWarnungen({ typ: "buch", wissenschaftlich: false, status: "aussortiert" }), []);


/* --- Zotero ------------------------------------------------------------ */

gleich("CSV mit Komma und Umbruch im Feld", regeln.csvLesen('a,b\n"x, y","z\nw"\n'), [["a", "b"], ["x, y", "z\nw"]]);
const csv = '\uFEFF"Key","Item Type","Publication Year","Author","Title","Publication Title","Pages","Volume","Issue","DOI","Url","Access Date","Place","Editor"\r\n' +
  '"A1","journalArticle","2000","Kemperman, Astrid; Borgers, Aloys","Crowding","Tourism Management","223-235","21","3","10.1016/x","","","",""\r\n' +
  '"A2","webpage","2024","","Statistik","Statista","","","","","https://statista.com/x","2027-05-03 10:00:00","",""\r\n';
const importiert = regeln.zoteroImport(csv);
gleich("Zotero: zwei Quellen", importiert.length, 2);
gleich("Zotero: Artikel", [importiert[0].typ, importiert[0].autoren.length, importiert[0].zeitschrift, importiert[0].seite_von, importiert[0].seite_bis, importiert[0].jahrgang],
  ["zeitschriftenartikel", 2, "Tourism Management", 223, 235, "21"]);
gleich("Zotero: Internetquelle", [importiert[1].typ, importiert[1].website_name, importiert[1].abrufdatum, importiert[1].autoren],
  ["internetquelle", "Statista", "2027-05-03", []]);

gleich("Zotero: Auflage und Schlagwörter", regeln.zoteroImport('"Item Type","Title","Edition","Manual Tags"\n"book","T","3","Crowding; Berlin "\n').map(q => [q.auflage, q.schlagwoerter]),
  [["3. Aufl.", ["Crowding", "Berlin"]]]);
gleich("Auflage: Zahl, Zahl mit Punkt, ausgeschrieben, leer", ["3", "3.", "2., überarb. Aufl.", "3. Aufl.", "", null].map(regeln.auflageAusschreiben),
  ["3. Aufl.", "3. Aufl.", "2., überarb. Aufl.", "3. Aufl.", null, null]);


/* --- Vorschau vor dem Import -------------------------------------------- */

const vorhanden = [
  { titel: "Crowding in Parks", jahr: 2000, doi: "https://doi.org/10.1016/ABC" },
  { titel: "Ohne DOI", jahr: 2010, doi: null },
];
const vorschau = (gelesene, bausteineHier = []) => regeln.importVorschau(gelesene, vorhanden, bausteineHier);
const kurz = ergebnisHier => [ergebnisHier.neu.length, ergebnisHier.doppelt.length];
gleich("Doppelt: gleiche DOI, andere Schreibweise und anderer Titel", kurz(vorschau([{ titel: "Anders", jahr: 1999, doi: "10.1016/abc" }])), [0, 1]);
gleich("Neu: gleicher Titel, aber andere DOI", kurz(vorschau([{ titel: "Crowding in Parks", jahr: 2000, doi: "10.9/x" }])), [1, 0]);
gleich("Doppelt: Titel und Jahr, wenn eine DOI fehlt", kurz(vorschau([{ titel: "crowding in  parks.", jahr: 2000 }, { titel: "Ohne DOI", jahr: 2010, doi: "10.5/y" }])), [0, 2]);
gleich("Neu: gleicher Titel, anderes Jahr", kurz(vorschau([{ titel: "Ohne DOI", jahr: 2011 }])), [1, 0]);
gleich("Doppelt innerhalb der Datei", kurz(vorschau([{ titel: "Neu", jahr: 2020 }, { titel: "Neu", jahr: 2020 }])), [1, 1]);
gleich("Ohne Titel gilt nicht als doppelt", kurz(vorschau([{ titel: "o.T.", jahr: null }, { titel: "o.T.", jahr: null }])), [2, 0]);
gleich("Schlagwort wird Baustein, unbekanntes nicht", vorschau([{ titel: "S", jahr: 2020, schlagwoerter: ["CROWDING", "crowding", "Sonstiges"] }], [{ id: "b1", name: "Crowding" }]).neu[0].bausteine, ["b1"]);
gleich("Schlagwörter gehen nicht in die Datenbank", "schlagwoerter" in vorschau([{ titel: "S", jahr: 2020, schlagwoerter: [] }]).neu[0].quelle, false);
gleich("Unvollständiger Artikel", regeln.fehlendeAngaben({ typ: "zeitschriftenartikel", titel: "T", autoren: [], jahr: null }), ["Autor", "Jahr", "Zeitschrift"]);
gleich("Internetquelle ohne Autor ist in Ordnung", regeln.fehlendeAngaben({ typ: "internetquelle", titel: "T", autoren: [], jahr: 2024, url: "u", abrufdatum: "2027-01-01" }), []);


/* --- Connector ----------------------------------------------------------

   Der Claude-Connector enthält dieselben Regeln noch einmal, dort mit
   Typangaben. Ohne diese müssen beide Fassungen Zeichen für Zeichen
   übereinstimmen. */

const connector = lies(WURZEL + "/supabase/functions/ba-mcp/index.ts").replace(/: any(\[\])?/g, "");
for (const name of "doiKern, titelVergleichbar, istDieselbeQuelle, fehlendeAngaben".split(", ")) {
  gleich("Connector: gleiche Regel " + name, connector.includes(regeln[name].toString()), true);
}


/* --- Ergebnis ---------------------------------------------------------- */

ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Literatur: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Literatur: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
