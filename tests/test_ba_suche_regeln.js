/* =========================================================================
   Prüft die Regeln der Suche über alles (ba-cockpit/regeln/suche.js): Was
   wird gefunden, wohin führt ein Treffer und was wird davon gezeigt?

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_suche_regeln.js
   und ebenso mit Node:
       node tests/test_ba_suche_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_suche_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/hilfen.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/vorgaben_hwr.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/fahrplan.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/nachweise.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/empirie.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/literatur.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/quellensuche.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/schreiben.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/kapitel.js") + "\n" +
  lies(WURZEL + "/ba-cockpit/regeln/suche.js") + "\n" +
  "({ allesSucheVerstehen, suchbestand, allesDurchsuchen, trefferMarkieren, weitereFundstelle })",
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


const daten = {
  quellen: [
    { id: "q1", typ: "buch", autoren: [{ nachname: "Müller", vorname: "Hanna" }], jahr: 2016, titel: "Kapazitätsauslastung in Parks", status: "kernquelle", kernaussage: "Dichte senkt erst ab einer Schwelle das Erlebnis" },
    { id: "q2", typ: "zeitschriftenartikel", autoren: [{ nachname: "Kim", vorname: "Sun" }, { nachname: "Øst", vorname: "Ole" }, { nachname: "Weiß", vorname: "Ida" }], jahr: 2021, titel: "Waiting Lines", status: "aussortiert", kernaussage: null },
  ],
  zitate: [
    { id: "z1", quelle_id: "q1", kapitel_id: "crowding", seite_von: 12, seite_bis: 14, inhalt: "Schwelle bei hoher Dichte", woertlich: false },
    { id: "z2", quelle_id: "weg", kapitel_id: null, seite_von: null, seite_bis: null, inhalt: "Zitat ohne Quelle", woertlich: true },
  ],
  gliederung: [
    { id: "theorie", parent_id: null, position: 2, titel: "Theorie", status: "offen" },
    { id: "crowding", parent_id: "theorie", position: 1, titel: "Crowding", status: "entwurf" },
    { id: "einleitung", parent_id: null, position: 1, titel: "Einleitung", status: "fertig" },
  ],
  etappen: [{ id: "e1", name: "Methodik" }],
  schritte: [
    { id: "s1", text: "Messplan zeigen", erledigt: false, faellig_am: null, etappe_id: "e1", reihenfolge: 1 },
    { id: "s2", text: "Interviews führen", erledigt: true, faellig_am: null, etappe_id: null, reihenfolge: 2 },
  ],
  fragen: [{ id: "f1", frage: "Werden Tagesgäste gezählt?", status: "offen", ansprechpartner: "Controlling", thema: "Daten", ergebnis: "Ja, am Drehkreuz" }],
  tage: [{ id: "t1", datum: "2027-05-08", auslastung: "hoch", attraktionen: "Achterbahn, Wildwasser", status: "geplant", notiz: "Feiertag" }],
  gespraeche: [{ id: "g1", partner: "Parkleitung", unternehmen: "Karls Erlebnis-Dorf", datum: "2027-03-01" }],
  datenzugang: [{ id: "d1", bezeichnung: "Kassendaten einer Saison", status: "angefragt" }],
  ki: [{ id: "k1", werkzeug: "DeepL Write", version: "2", datum: "2027-02-01", betroffene_teile: "Kapitel 2.1", prompt: "Rechtschreibung prüfen", output_kurz: null, eigene_pruefung: "alles gelesen" }],
  anhang: [{ id: "a1", dateiname: "Interview_Parkleitung.pdf", art: "sonstiges" }],
  notizen: [
    { id: "n1", board_id: "b1", text: "\nIdeen zur Methode\nWartezeit an der Achterbahn messen" },
    { id: "n2", board_id: null, text: "   " },
  ],
  boards: [{ id: "b1", name: "Brainstorming" }],
};
const bestand = regeln.suchbestand(daten);

/* "Quellen: q1" für jeden Treffer. Die Kennung steht am Ende der Adresse. */
function gefunden(eingabe, worin = bestand) {
  const suche = regeln.allesSucheVerstehen(eingabe);
  if (!suche) return "zu kurz";
  return regeln.allesDurchsuchen(worin, suche).map(({ titel, treffer }) => titel + ": " + treffer.map(eintrag => eintrag.adresse.split("/").pop()).join(",")).join(" | ");
}
const einzig = eingabe => {
  const suche = regeln.allesSucheVerstehen(eingabe);
  return { suche, eintrag: regeln.allesDurchsuchen(bestand, suche)[0].treffer[0] };
};
const alsText = teile => teile && teile.map(teil => teil.treffer ? "[" + teil.text + "]" : teil.text).join("");


/* --- Eingabe verstehen ---------------------------------------------------- */

gleich("Lange Wörter auch mitten im Wort", regeln.allesSucheVerstehen("Auslastung").teile, ["auslastung"]);
gleich("Kurze Wörter nur am Wortanfang", regeln.allesSucheVerstehen("KI").teile, [" ki"]);
gleich("Kapitelnummer bleibt zusammen", regeln.allesSucheVerstehen("2.1").teile, [" 2 1"]);
gleich("Anführungszeichen halten Wörter zusammen", regeln.allesSucheVerstehen("„hoher Dichte“ Park").teile, ["hoher dichte", "park"]);
gleich("Komma trennt", regeln.allesSucheVerstehen("Müller,Hanna").teile, ["mueller", "hanna"]);
gleich("Doppelte Wörter zählen einmal", regeln.allesSucheVerstehen("Park park").teile, ["park"]);
gleich("Leer", regeln.allesSucheVerstehen("  "), null);
gleich("Ein Buchstabe reicht nicht", regeln.allesSucheVerstehen("a"), null);
gleich("Nur Satzzeichen", regeln.allesSucheVerstehen("?! …"), null);
gleich("Offenes Anführungszeichen beim Tippen", regeln.allesSucheVerstehen("„hoher Dich").teile, ["hoher", "dich"]);


/* --- Jede Art wird gefunden --------------------------------------------------- */

gleich("Quelle über den Titel", gefunden("waiting"), "Quellen: q2");
gleich("Quelle über den Vornamen", gefunden("Hanna"), "Quellen: q1");
gleich("Quelle über die Kernaussage, Zitat über den Inhalt", gefunden("Schwelle"), "Quellen: q1 | Zitate: z1");
gleich("Zitat auch über seinen Beleg", gefunden("Müller 2016"), "Quellen: q1 | Zitate: z1");
gleich("Kapitel über die Nummer, KI-Eintrag über den betroffenen Teil", gefunden("2.1"), "Kapitel: crowding | KI: k1");
gleich("Kapitelname findet nicht alles im Kapitel", gefunden("Crowding"), "Kapitel: crowding");
gleich("Schritt", gefunden("Messplan"), "Schritte: s1");
gleich("Etappenname findet nicht alle Schritte", gefunden("Methodik"), "");
gleich("Frage über das Ergebnis", gefunden("Drehkreuz"), "Fragen: f1");
gleich("Gespräch und Datei im Anhang", gefunden("Parkleitung"), "Gespräche: g1 | Anhang: a1");
gleich("Unterstrich im Dateinamen trennt Wörter", gefunden("interview pdf"), "Anhang: a1");
gleich("Erhebungstag über Attraktion und Datum", [gefunden("Wildwasser"), gefunden("08.05.2027")], ["Erhebungstage: t1", "Erhebungstage: t1"]);
gleich("Datenzugang", gefunden("Kassendaten"), "Datenzugang: d1");
gleich("KI-Eintrag über den Prompt", gefunden("Rechtschreibung"), "KI: k1");
gleich("Notiz über eine spätere Zeile", gefunden("Wartezeit"), "Notizen: n1");
gleich("Leere Notiz steht nicht im Bestand", bestand[10].eintraege.length, 1);
gleich("Nichts gefunden", gefunden("Raumschiff"), "");
gleich("Leere App", gefunden("Park", regeln.suchbestand(Object.fromEntries(Object.keys(daten).map(name => [name, []])))), "");


/* --- Schreibweise und mehrere Wörter ------------------------------------------- */

gleich("ä findet ae und umgekehrt", [gefunden("KAPAZITAET"), gefunden("kapazität")], ["Quellen: q1", "Quellen: q1"]);
gleich("ß und ø", [gefunden("weiss"), gefunden("ost")], ["Quellen: q2", "Quellen: q2"]);
gleich("Alle Wörter müssen vorkommen", [gefunden("Dichte Schwelle"), gefunden("Dichte Drehkreuz")], ["Quellen: q1 | Zitate: z1", ""]);
gleich("Die Reihenfolge ist egal", gefunden("zeigen Messplan"), "Schritte: s1");
gleich("Kurzes Wort nicht mitten im Wort", gefunden("rke"), "");
gleich("Wortfolge gilt nicht über zwei Felder", gefunden("„Controlling Daten“"), "");
gleich("Titeltreffer stehen vorn", regeln.allesDurchsuchen(regeln.suchbestand({ ...daten, quellen: [daten.quellen[0], { ...daten.quellen[1], titel: "Dichte im Park" }] }),
  regeln.allesSucheVerstehen("Dichte"))[0].treffer.map(eintrag => eintrag.titel), ["Dichte im Park", "Kapazitätsauslastung in Parks"]);


/* --- Anzeige -------------------------------------------------------------------- */

gleich("Adressen", bestand.map(({ eintraege }) => eintraege[0].adresse), [
  "#/literatur/quellen/q1", "#/literatur/zitate/z1", "#/schreiben/kapitel/einleitung", "#/cockpit/fahrplan/s1", "#/nachweise/fragen/f1",
  "#/empirie/tage/t1", "#/empirie/gespraeche/g1", "#/empirie/datenzugang/d1", "#/nachweise/ki/k1", "#/nachweise/anhang/a1", "#/notizen/notiz/n1",
]);
gleich("Zitat mit Beleg und Kapitel", bestand[1].eintraege[0].detail, "Vgl. Müller (2016), S. 12-14. · 2.1 Crowding");
gleich("Zitat ohne Quelle und Kapitel", bestand[1].eintraege[1].detail, "");
gleich("Aussortierte Quelle ist erkennbar", bestand[0].eintraege[1].detail, "Kim u.a. (2021) · Zeitschriftenartikel · aussortiert");
gleich("Schritt mit Etappe, erledigter ohne", bestand[3].eintraege.map(eintrag => eintrag.detail), ["Methodik", "erledigt"]);
gleich("Notiz mit erster Zeile und Board", [bestand[10].eintraege[0].titel, bestand[10].eintraege[0].detail], ["Ideen zur Methode", "Brainstorming"]);

const umlaut = regeln.allesSucheVerstehen("kapazitaet parks");
gleich("Markiert im Original", alsText(regeln.trefferMarkieren("Kapazitätsauslastung in Parks", umlaut)), "[Kapazität]sauslastung in [Parks]");
gleich("Ohne Treffer unverändert", alsText(regeln.trefferMarkieren("Waiting Lines", umlaut)), "Waiting Lines");
gleich("Leerer Text", regeln.trefferMarkieren("", umlaut), []);
const lang = "Wort ".repeat(60) + "Kapazität" + " Ende".repeat(60);
gleich("Langer Text: die Stelle mit dem Treffer", [alsText(regeln.trefferMarkieren(lang, umlaut)).includes("[Kapazität]"), alsText(regeln.trefferMarkieren(lang, umlaut)).length < 190], [true, true]);
gleich("Langer Text ohne Treffer: der Anfang", alsText(regeln.trefferMarkieren("Wort ".repeat(60), umlaut)).length <= 162, true);

const kern = einzig("Hanna Schwelle");
gleich("Weitere Zeile zeigt, was sonst nicht zu sehen ist", alsText(regeln.weitereFundstelle(kern.eintrag, kern.suche)), "Müller, [Hanna]");
const nurKern = einzig("Schwelle Kapazität");
gleich("Fundstelle in der Kernaussage", alsText(regeln.weitereFundstelle(nurKern.eintrag, nurKern.suche)), "Dichte senkt erst ab einer [Schwelle] das Erlebnis");
const imTitel = einzig("Messplan");
gleich("Alles schon im Titel: keine weitere Zeile", regeln.weitereFundstelle(imTitel.eintrag, imTitel.suche), null);


ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Suche: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Suche: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
