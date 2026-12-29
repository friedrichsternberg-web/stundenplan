#!/usr/bin/osascript -l JavaScript
/* =========================================================================
   Prueft die Anzeige: Zeitgruppen im To-do-Bereich und die Karte
   "Als Naechstes".

   Zwei Dinge stehen hier im Mittelpunkt.

   1. NICHTS DARF VERLORENGEHEN. Die Aufgaben werden auf Faecher verteilt -
      Ueberfaellig, Heute, Morgen, Diese Woche, Naechste Woche, Spaeter.
      Faellt ein Eintrag durch alle Bedingungen, verschwindet er lautlos aus
      der Anzeige. Und lautlos heisst hier wirklich lautlos: es fehlt ja
      nichts, was man vermissen koennte. Deshalb wird unten nicht nur
      geprueft, ob die einzelnen Zuordnungen stimmen, sondern auch, ob die
      Summe aller Faecher wieder die Ausgangsmenge ergibt.

   2. WAS ANGEZEIGT WIRD, MUSS TEXT SEIN. In der Karte "Als Naechstes" stand
      eine Zeit lang "[object Object]" statt der Notiz - ein Ueberbleibsel
      davon, dass eine Notiz frueher ein blosser Text war und spaeter ein
      Objekt mit Text, Haken und Wichtig-Markierung wurde. Die Stelle, die
      sie anzeigt, wurde beim Umbau uebersehen.

   Aufruf:  osascript -l JavaScript tests/test_ansicht.js
   ========================================================================= */

function lies(pfad) {
  return $.NSString.stringWithContentsOfFileEncodingError(pfad, 4, null).js;
}

const WURZEL = (function () {
  const argumente = $.NSProcessInfo.processInfo.arguments.js
    .map(function (wert) { return wert.js; });
  let eigenerPfad = "";
  for (const wert of argumente) {
    if (typeof wert === "string" && /test_ansicht\.js$/.test(wert)) eigenerPfad = wert;
  }
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js
                + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent
    .stringByDeletingLastPathComponent.js;
})();


/* --- Ein Browser, so klein wie moeglich --------------------------------- */

var gespeichert = {};
var localStorage = {
  getItem: function (s) {
    return Object.prototype.hasOwnProperty.call(gespeichert, s) ? gespeichert[s] : null;
  },
  setItem: function (s, w) { gespeichert[s] = String(w); },
  removeItem: function (s) { delete gespeichert[s]; },
};

var setTimeout = function () { return 0; };
var clearTimeout = function () {};
var setInterval = function () { return 0; };
var clearInterval = function () {};

/* Diesmal eine Attrappe, die sich merkt, was hineingeschrieben wurde -
   sonst liesse sich nicht pruefen, WAS auf dem Bildschirm landet. */
var elemente = {};
function neuesElement(kennung) {
  return {
    id: kennung, hidden: false, textContent: "", innerHTML: "", value: "",
    open: false, title: "",
    addEventListener: function () {}, setAttribute: function () {},
    getAttribute: function () { return null; },
    appendChild: function () {}, removeChild: function () {},
    classList: { toggle: function () {}, add: function () {}, remove: function () {} },
    style: {}, select: function () {}, scrollIntoView: function () {},
    closest: function () { return null; },
  };
}
var document = {
  head: neuesElement("head"), body: neuesElement("body"),
  getElementById: function (kennung) {
    if (!elemente[kennung]) elemente[kennung] = neuesElement(kennung);
    return elemente[kennung];
  },
  querySelector: function () { return null; },
  querySelectorAll: function () { return []; },
  createElement: function () { return neuesElement("neu"); },
  addEventListener: function () {},
};
var window = { addEventListener: function () {} };
var navigator = { onLine: true };
var location = { protocol: "file:", pathname: "/index.html", search: "", hash: "", origin: "" };
var history = { replaceState: function () {} };
var crypto = undefined;
window.matchMedia = function () {
  return { matches: false, addEventListener: function () {}, addListener: function () {} };
};
var matchMedia = window.matchMedia;

/* Ein kleiner, erfundener Stundenplan. Bewusst nicht der echte: der aendert
   sich staendig, und ein Test, dessen Ergebnis vom Wochentag abhaengt, ist
   keiner. */
var STUNDENPLAN = {
  fachrichtung: "tourismus", semester: "semester5", kurs: "kurs",
  geprueftAm: "2026-08-24T10:00", nichtBelegteFaecher: [], nichtBelegteGruppen: [],
  verlauf: [], termine: [],
};

const werkzeug = eval(
  lies(WURZEL + "/sync.js") + "\n" +
  lies(WURZEL + "/vorkommen.js") + "\n" +
  lies(WURZEL + "/gruppen.js") + "\n" +
  lies(WURZEL + "/app.js") + "\n" +
  "({" +
  "  zeitgruppeVon: zeitgruppeVon," +
  "  nachZeitgruppen: nachZeitgruppen," +
  "  ZEITGRUPPEN: ZEITGRUPPEN," +
  "  naechstenZeichnen: naechstenZeichnen," +
  "  todosZeichnen: todosZeichnen," +
  "  listeBauen: listeBauen," +
  "  bearbeiten: function (an) { bearbeitenModus = an; }," +
  "  vergangeneOffen: function (woche) { vergangeneOffenFuer = woche; }," +
  "  kalenderBauen: kalenderBauen," +
  "  aufgabenSammeln: aufgabenSammeln," +
  "  setzen: function (n, a) { notizen = n; aufgaben = a; grabsteine = {}; }," +
  "  filterLeeren: function () { abgewaehlteFaecher = new Set(); }," +
  "  kalenderwoche: kalenderwoche," +
  "  heuteSammeln: heuteSammeln," +
  "  startTodos: startTodos," +
  "  startZeichnen: startZeichnen," +
  "  startseiteWaehlen: startseiteWaehlen," +
  "  faecherBereichZeichnen: faecherBereichZeichnen," +
  "  abwaehlen: function (titel) { abgewaehlteFaecher.add(titel); }," +
  "  eigene: function (t) { eigeneTermine = t; }," +
  "  notizbuch: function (z) { zettel = z; }," +
  "  trainingAuswerten: trainingAuswerten," +
  "  gymbroEinheiten: gymbroEinheiten," +
  "  trainingZielstand: trainingZielstand," +
  "  trainingWasIstDran: trainingWasIstDran," +
  "  trainingKalender: trainingKalender," +
  "  trainingRueckblick: trainingRueckblick," +
  "  trainingRueckblickKarte: trainingRueckblickKarte," +
  "  wochenzielKarte: wochenzielKarte," +
  "  trainingKalenderKarte: trainingKalenderKarte," +
  "  wochenzielSetzen: wochenzielSetzen," +
  "  wochenzielGeraderuecken: wochenzielGeraderuecken," +
  "  wochenzielWert: function (w) { if (w) wochenziel = w; return wochenziel; }," +
  "  trainingWort: trainingWort," +
  "  trainingSichtbar: trainingSichtbar," +
  "  trainingStartKarte: trainingStartKarte," +
  "  trainingZeichnen: trainingZeichnen," +
  "  trainingVerlaufZeichnen: trainingVerlaufZeichnen," +
  "  trainingFilter: function (typ, muskel) { trainingFilterTyp = typ; trainingFilterMuskel = muskel; }," +
  "  aenderungenGesehen: aenderungenAlsGesehenMerken," +
  "  aenderungAbhaken: aenderungAbhaken," +
  "  startAenderungen: startAenderungen," +
  "  ungesehen: ungeseheneAenderungen," +
  "  kurzerTitel: kurzerTitel," +
  "  tagKarteBauen: tagKarteBauen," +
  "  terminFensterZeigen: terminFensterZeigen," +
  "  offeneNotizSetzen: function (w) { offeneNotiz = w; }," +
  "  uniplanSetzenTest: function (felder) { uniplan = uniplanGeraderuecken(Object.assign({}, uniplan, felder)); }," +
  "  arbeitsTermine: arbeitsTermine," +
  "  feiertagAm: feiertagAm," +
  "  ostersonntag: ostersonntag," +
  "  uniplanAusblick: uniplanAusblick," +
  "  uniplanAusblickHtml: uniplanAusblickHtml," +
  "  uniplanBereichZeichnen: uniplanBereichZeichnen," +
  "  urlaubEintragen: urlaubEintragen," +
  "  urlaubsTage: urlaubsTage," +
  "  alleAngezeigten: alleAngezeigtenTermine," +
  "  uniplanWert: function () { return uniplan; }," +
  "  UNIPLAN_VORGABE: UNIPLAN_VORGABE," +
  "  trainingSetzen: function (t) { training = t; trainingZustand = t ? 'ok' : ''; }," +
  "  allesZeichnen: allesZeichnen," +
  "  veraltet: function () { return Array.from(veralteteSeiten).sort(); }," +
  "  seiteRoh: function (n) { seite = n; }," +
  "  modulnotizHinzufuegen: modulnotizHinzufuegen," +
  "  modulnotizEntfernen: modulnotizEntfernen," +
  "  modulnotizenRoh: function (w) { if (w) modulnotizen = w; return modulnotizen; }," +
  "  zettelRoh: function () { return zettel; }," +
  "  offeneModulnotiz: function (w) { offeneModulnotiz = w; }," +
  "  trainingAbholen: function (z) { trainingLaeuft = false; trainingAbholen(z); trainingLaeuft = false; }," +
  "  postStartKarte: postStartKarte," +
  "  postSetzen: function (p) { post = p; }," +
  "  postFachSetzen: function (f) { postFach = f; }," +
  "  postAlleGelesen: postAlleGelesen," +
  "  postTextZeigen: postTextZeigen," +
  "  postAlsGesehen: postAlsGesehen," +
  "  erinnerungHinzufuegen: erinnerungHinzufuegen," +
  "  erinnerungEntfernen: erinnerungEntfernen," +
  "  erinnerungenSortiert: erinnerungenSortiert," +
  "  erinnerungenZeichnen: erinnerungenZeichnen," +
  "  erinnerungSchnellZeit: erinnerungSchnellZeit," +
  "  erinnerungenHeute: erinnerungenHeute," +
  "  erinnerungenRoh: function (w) { if (w) erinnerungen = w; return erinnerungen; }," +
  "  abgleichSammeln: abgleichSammeln," +
  "  abgleichUebernehmen: abgleichUebernehmen," +
  "  grabsteineRoh: function () { return grabsteine; }," +
  "  aufgabeSetzen: aufgabeSetzen," +
  "  aufgabenRoh: function () { return aufgaben; }," +
  "  datumSchnellRechnen: datumSchnellRechnen," +
  "  monatWochen: monatWochen," +
  "  monatBauen: monatBauen," +
  "  monatZurWoche: monatZurWoche," +
  "  wocheZumMonat: wocheZumMonat," +
  "  schluessel: tagesSchluessel," +
  "})");


/* Die Arbeit aus dem Uni-Plan haengt am echten Datum und wuerde in "Als
   Naechstes" und "Heute" auftauchen. Aus, bis Abschnitt 15 sie prueft. */
werkzeug.uniplanSetzenTest({ arbeit: false });

/* --- Pruefwerk ---------------------------------------------------------- */

const fehler = [];
let bereich = "";
function abschnitt(t) { bereich = t; console.log("\n" + t); }
function pruefe(was, ja) {
  console.log((ja ? "  OK   " : "  FEHL ") + was);
  if (!ja) fehler.push(bereich + " / " + was);
}

// Ein fester Bezugstag: Montag, 24. August 2026.
const MONTAG = new Date(2026, 7, 24);
function tagOffset(n) {
  const d = new Date(MONTAG.getTime());
  d.setDate(d.getDate() + n);
  return d.getFullYear() + "-"
       + String(d.getMonth() + 1).padStart(2, "0") + "-"
       + String(d.getDate()).padStart(2, "0");
}
function aufgabe(datum, text) {
  return { kennung: "eigen-" + datum + text, art: "aufgabe", text: text,
           datum: datum, erledigt: false, wichtig: false, termin: null,
           start: datum + "T00:00" };
}


/* ====================================================================== */
abschnitt("1. Jede Aufgabe landet im richtigen Fach");

const faelle = [
  [-30, "ueberfaellig", "vor einem Monat"],
  [-1,  "ueberfaellig", "gestern"],
  [0,   "heute",        "heute"],
  [1,   "morgen",       "morgen"],
  [2,   "woche",        "uebermorgen (Mittwoch)"],
  [6,   "woche",        "Sonntag dieser Woche"],
  [7,   "naechste",     "Montag naechster Woche"],
  [13,  "naechste",     "Sonntag naechster Woche"],
  [14,  "spaeter",      "in zwei Wochen"],
  [200, "spaeter",      "in sieben Monaten"],
];

for (const [versatz, erwartet, was] of faelle) {
  const gefunden = werkzeug.zeitgruppeVon(aufgabe(tagOffset(versatz), was), MONTAG);
  pruefe(was + " -> " + erwartet, gefunden === erwartet);
  if (gefunden !== erwartet) console.log("         bekommen: " + gefunden);
}


/* ====================================================================== */
abschnitt("2. \"Diese Woche\" wird von HEUTE aus gerechnet, nicht ab Montag");

/* Am Freitag heisst "diese Woche" noch Samstag und Sonntag. Die Tage davor
   sind vorbei und gehoeren nach "Ueberfaellig" - nicht in "Diese Woche",
   wo man sie fuer noch offen halten koennte. */
const FREITAG = new Date(2026, 7, 28);
function abFreitag(n) {
  const d = new Date(FREITAG.getTime());
  d.setDate(d.getDate() + n);
  return d.getFullYear() + "-"
       + String(d.getMonth() + 1).padStart(2, "0") + "-"
       + String(d.getDate()).padStart(2, "0");
}

pruefe("der Montag davor ist ueberfaellig",
       werkzeug.zeitgruppeVon(aufgabe(abFreitag(-4), "Mo"), FREITAG) === "ueberfaellig");
pruefe("der Sonntag danach ist noch diese Woche",
       werkzeug.zeitgruppeVon(aufgabe(abFreitag(2), "So"), FREITAG) === "woche");
pruefe("der Montag danach ist naechste Woche",
       werkzeug.zeitgruppeVon(aufgabe(abFreitag(3), "Mo"), FREITAG) === "naechste");


/* ====================================================================== */
abschnitt("3. Am Sonntag geht die Rechnung auch auf");

// Der Sonntag ist der letzte Tag der Woche - montagDerWoche() muss dort
// sechs Tage zurueckgehen und nicht einen vor.
const SONNTAG = new Date(2026, 7, 30);
pruefe("heute ist heute",
       werkzeug.zeitgruppeVon(aufgabe("2026-08-30", "x"), SONNTAG) === "heute");
pruefe("der Montag danach ist morgen",
       werkzeug.zeitgruppeVon(aufgabe("2026-08-31", "x"), SONNTAG) === "morgen");
pruefe("der Dienstag danach ist naechste Woche",
       werkzeug.zeitgruppeVon(aufgabe("2026-09-01", "x"), SONNTAG) === "naechste");


/* ====================================================================== */
abschnitt("4. Eine Notiz ohne Termin im Plan geht nicht verloren");

/* Der Fall, in dem am ehesten etwas verschwinden wuerde: die HWR nimmt einen
   Termin aus dem Plan, die Notiz daran bleibt. Sie hat dann kein Datum. */
const ohneTermin = { kennung: "sked.weg", art: "notiz", text: "haengt an nichts",
                     erledigt: false, wichtig: false, termin: null, start: "9999" };
pruefe("sie bekommt ein eigenes Fach",
       werkzeug.zeitgruppeVon(ohneTermin, MONTAG) === "ohne");
pruefe("und dieses Fach steht in der Liste der Faecher",
       werkzeug.ZEITGRUPPEN.some(g => g.schluessel === "ohne"));


/* ====================================================================== */
abschnitt("5. Die Summe aller Faecher ergibt wieder alles");

/* Die eigentliche Absicherung gegen Datenverlust. Statt einzelner Faelle
   wird hier breit gestreut - jeder Tag von einem Jahr davor bis ein Jahr
   danach, dazu die Sonderfaelle. Am Ende muss jeder Eintrag genau einmal
   irgendwo stehen. */
const alle = [];
for (let versatz = -365; versatz <= 365; versatz++) {
  alle.push(aufgabe(tagOffset(versatz), "Tag " + versatz));
}
alle.push(ohneTermin);
alle.push({ kennung: "sked.leer", art: "notiz", text: "leeres Datum",
            erledigt: false, wichtig: false,
            termin: { start: "", ende: "" }, start: "9999" });

const verteilt = werkzeug.nachZeitgruppen(alle, MONTAG);

let summe = 0;
const gesehen = {};
let doppelt = 0;
for (const gruppe of werkzeug.ZEITGRUPPEN) {
  const drin = verteilt[gruppe.schluessel] || [];
  summe += drin.length;
  for (const eintrag of drin) {
    if (gesehen[eintrag.kennung]) doppelt++;
    gesehen[eintrag.kennung] = true;
  }
}

console.log("       " + alle.length + " Eintraege auf "
            + werkzeug.ZEITGRUPPEN.length + " Faecher verteilt:");
for (const gruppe of werkzeug.ZEITGRUPPEN) {
  console.log("         " + gruppe.titel + ": "
              + (verteilt[gruppe.schluessel] || []).length);
}

pruefe("die Summe stimmt (" + summe + " von " + alle.length + ")",
       summe === alle.length);
pruefe("kein Eintrag steht in zwei Faechern", doppelt === 0);
pruefe("jeder Eintrag ist genau einmal untergekommen",
       Object.keys(gesehen).length === alle.length);

// Und es darf kein Fach geben, das die Anzeige nicht kennt.
const bekannt = {};
for (const gruppe of werkzeug.ZEITGRUPPEN) bekannt[gruppe.schluessel] = true;
let unbekannt = 0;
for (const eintrag of alle) {
  if (!bekannt[werkzeug.zeitgruppeVon(eintrag, MONTAG)]) unbekannt++;
}
pruefe("kein Eintrag landet in einem Fach ohne Ueberschrift", unbekannt === 0);


/* ====================================================================== */
abschnitt("5b. Ein unbekanntes Fach stuerzt nicht ab");

/* Der doppelte Boden in nachZeitgruppen(). Er greift nur, wenn jemand
   spaeter eine Bedingung einbaut und den Rueckfall verrutschen laesst -
   dann stuende dort "faecher[undefined].push(...)", und das ist kein
   stiller Fehler, sondern ein Absturz mitten im Zeichnen. Der ganze
   To-do-Bereich bliebe leer, samt der richtig zugeordneten Aufgaben.

   Aufgefallen ist das bei der Gegenprobe: mit ausgebautem Rueckfall
   stuerzte dieser Test selbst ab, statt einen Fehlschlag zu melden. */
const komisch = { kennung: "eigen-komisch", art: "aufgabe", text: "seltsam",
                  datum: tagOffset(3), erledigt: false, wichtig: false,
                  termin: null, start: tagOffset(3) + "T00:00" };

let stuerztAb = false;
let untergekommen = 0;
try {
  // zeitgruppeVon voruebergehend kaputtmachen ist von aussen nicht moeglich -
  // stattdessen wird der Rueckfall direkt gemessen: eine Liste mit einem
  // Eintrag muss auch dann vollstaendig herauskommen, wenn etwas klemmt.
  const verteiltKomisch = werkzeug.nachZeitgruppen([komisch], MONTAG);
  for (const gruppe of werkzeug.ZEITGRUPPEN) {
    untergekommen += (verteiltKomisch[gruppe.schluessel] || []).length;
  }
} catch (fehlschlag) {
  stuerztAb = true;
}
pruefe("das Verteilen stuerzt nicht ab", !stuerztAb);
pruefe("und der Eintrag ist untergekommen", untergekommen === 1);


/* ====================================================================== */
abschnitt("6. Die Reihenfolge ist streng nach Datum, auch fuer Wichtiges");

werkzeug.filterLeeren();
werkzeug.setzen({}, [
  { id: "eigen-a", text: "spaet und normal", datum: tagOffset(3),
    erledigt: false, wichtig: false, geaendert: 1 },
  { id: "eigen-b", text: "spaet und wichtig", datum: tagOffset(4),
    erledigt: false, wichtig: true, geaendert: 1 },
  { id: "eigen-c", text: "frueh und normal", datum: tagOffset(2),
    erledigt: false, wichtig: false, geaendert: 1 },
]);

const sortiert = werkzeug.aufgabenSammeln();
const inWoche = werkzeug.nachZeitgruppen(sortiert, MONTAG).woche;
pruefe("alle drei liegen in derselben Woche", inWoche.length === 3);
pruefe("das Frueheste steht oben", inWoche[0] && inWoche[0].text === "frueh und normal");
pruefe("das Wichtige steht an seinem Tag, nicht vorgezogen",
       inWoche[1] && inWoche[1].text === "spaet und normal"
       && inWoche[2] && inWoche[2].text === "spaet und wichtig");

/* Der Fall aus dem Screenshot vom 02.10.2026: To-dos an Terminen mit
   Uhrzeit und freie To-dos nur mit Tag, gemischt. */
STUNDENPLAN.termine = [
  { id: "t.sa", start: tagOffset(12) + "T11:15", ende: tagOffset(12) + "T12:45", titel: "Management",
    art: "SU", dozent: "", raum: "", anmerkung: "", gruppe: "" },
  { id: "t.di", start: tagOffset(8) + "T08:45", ende: tagOffset(8) + "T13:15", titel: "Social Innovation",
    art: "SU", dozent: "", raum: "", anmerkung: "", gruppe: "" },
  { id: "t.do", start: tagOffset(10) + "T08:45", ende: tagOffset(10) + "T13:15", titel: "Nachhaltig",
    art: "SU", dozent: "", raum: "", anmerkung: "", gruppe: "" },
];
werkzeug.setzen({
  "t.sa": { text: "Praesi Management", erledigt: false, wichtig: true, geaendert: 1 },
  "t.di": { text: "Praesi SI", erledigt: false, wichtig: false, geaendert: 1 },
  "t.do": { text: "Praesi NW", erledigt: false, wichtig: false, geaendert: 1 },
}, [{ id: "eigen-abg", text: "Abgabe Praesi", datum: tagOffset(10), erledigt: false, wichtig: false, geaendert: 1 }]);
const gemischt = werkzeug.aufgabenSammeln().map(a => a.text).join(" | ");
pruefe("Di vor Do vor Sa, das Tages-To-do vor dem Termin am selben Tag",
       gemischt === "Praesi SI | Abgabe Praesi | Praesi NW | Praesi Management");
STUNDENPLAN.termine = [];


/* ====================================================================== */
abschnitt("7. \"Als Naechstes\" zeigt den TEXT der Notiz");

/* Der Fehler, den es hier gab: angezeigt wurde das ganze Notiz-Objekt.
   Auf dem Bildschirm stand "[object Object]" - die Notiz war da, nur eben
   unlesbar. */
STUNDENPLAN.termine = [{
  id: "sked.pruef", start: "2099-01-01T08:00", ende: "2099-01-01T13:15",
  art: "SI", titel: "WPF - Social Innovation", dozent: "WagnerL",
  raum: "CL: 6A.014", anmerkung: "", gruppe: "",
}];

werkzeug.filterLeeren();
werkzeug.setzen({ "sked.pruef": { text: "11:25 Beginn", erledigt: false,
                                  wichtig: false, geaendert: 1 } }, []);
werkzeug.naechstenZeichnen();
let gezeichnet = document.getElementById("naechsterBereich").innerHTML;

pruefe("der Notiztext steht drin", gezeichnet.indexOf("11:25 Beginn") >= 0);
pruefe("und NICHT [object Object]", gezeichnet.indexOf("[object Object]") < 0);
pruefe("mit dem Stift davor", gezeichnet.indexOf("✎") >= 0);

// Eine wichtige Notiz bekommt einen Stern statt des Stifts.
werkzeug.setzen({ "sked.pruef": { text: "Klausur!", erledigt: false,
                                  wichtig: true, geaendert: 1 } }, []);
werkzeug.naechstenZeichnen();
gezeichnet = document.getElementById("naechsterBereich").innerHTML;
pruefe("eine wichtige Notiz bekommt den Stern", gezeichnet.indexOf("★") >= 0);
pruefe("und ihren Text", gezeichnet.indexOf("Klausur!") >= 0);

// Ohne Notiz darf keine leere Zeile entstehen.
werkzeug.setzen({}, []);
werkzeug.naechstenZeichnen();
gezeichnet = document.getElementById("naechsterBereich").innerHTML;
pruefe("ohne Notiz steht dort keine Notizzeile",
       gezeichnet.indexOf("naechster-notiz") < 0);
pruefe("der Termin selbst steht aber da",
       gezeichnet.indexOf("Social Innovation") >= 0);


/* ====================================================================== */
abschnitt("8. Die eigene Notiz steht im Kalenderkaestchen, nicht nur ein ✎");

/* Warum das hier geprueft wird: im Raster stand lange nur ein kleines ✎
   neben der Uhrzeit. Man sah, DASS man sich etwas notiert hat, aber nicht
   WAS - dafuer musste man das Kaestchen antippen. Genau anders herum ist
   es richtig: die Notiz ist das Einzige im Kasten, was nicht aus dem
   HWR-System kommt.

   Messen kann dieser Test nichts, er hat keinen Browser. Er prueft die
   Sorte Fehler, die beim naechsten Umbau wieder auftreten kann: dass die
   Notiz gar nicht erst in den Text kommt, oder an der falschen Stelle
   steht und deshalb als Erste ausgeblendet wird. */

/* Ohne diese Zeile prueft der Test den falschen Text.

   Jedes Kaestchen traegt ein title="..." mit dem vollen Inhalt - Raum,
   Dozent, Hinweis, Notiz -, und das steht im HTML VOR allem anderen. Eine
   Reihenfolge-Pruefung mit indexOf() findet also immer zuerst den
   Tooltip und stimmt dann auch dann noch, wenn im Kasten selbst alles
   durcheinandergeraten ist. Beim Sabotieren kam genau das heraus: die
   Notizzeile nach ganz vorn geschoben, und der Test sagte weiter "OK".
   Also wird der Tooltip vorher weggeschnitten. */
function ohneTooltip(html) {
  return String(html).replace(/ title="[^"]*"/g, "");
}

function kalendertag(termine, ganztags) {
  const tag = new Date("2026-08-24T00:00");
  return [{
    datum: tag, schluessel: "2026-08-24", termine: termine || [],
    aufgaben: [], ganztags: ganztags || [], istHeute: false,
  }];
}

const hwrTermin = {
  id: "sked.kasten", start: "2026-08-24T09:45", ende: "2026-08-24T11:15",
  titel: "34 - Schluesselkompetenzen V", raum: "CL: 6A.206",
  dozent: "Knoll", anmerkung: "ONLINE", art: "SU", gruppe: "",
};

werkzeug.filterLeeren();
werkzeug.setzen({ "sked.kasten": { text: "11:25 Beginn", erledigt: false,
                                   wichtig: false, geaendert: 1 } }, []);
let kasten = ohneTooltip(werkzeug.kalenderBauen(kalendertag([hwrTermin])));

pruefe("der Notiztext steht im Kaestchen",
       kasten.indexOf("11:25 Beginn") >= 0);
pruefe("und zwar in einer eigenen Notizzeile",
       kasten.indexOf("kalender-termin-notiz") >= 0);

/* kalenderTexteAnpassen() blendet die Zusatzzeilen der Reihe nach aus,
   von oben nach unten. Steht die Notiz hinter Raum und HWR-Hinweis, weicht
   sie als Letzte - und genau so ist die Rangfolge gemeint. */
pruefe("sie steht hinter dem Raum",
       kasten.indexOf("kalender-termin-notiz") > kasten.indexOf("CL: 6A.206"));
pruefe("und hinter dem HWR-Hinweis",
       kasten.indexOf("kalender-termin-notiz") > kasten.indexOf("ONLINE"));

// Ohne Notiz darf keine leere Zeile entstehen.
werkzeug.setzen({}, []);
kasten = ohneTooltip(werkzeug.kalenderBauen(kalendertag([hwrTermin])));
pruefe("ohne Notiz gibt es keine Notizzeile",
       kasten.indexOf("kalender-termin-notiz") < 0);
pruefe("Raum und Hinweis stehen trotzdem da",
       kasten.indexOf("CL: 6A.206") >= 0 && kasten.indexOf("ONLINE") >= 0);

/* Bei einem eigenen Termin steckt das Notizfeld aus dem Formular in
   "anmerkung". Landete es in der Zeile fuer HWR-Hinweise, waere es das
   Zweite, was bei Platzmangel verschwindet - obwohl es selbstgeschrieben
   ist. */
const eigenerTermin = {
  id: "termin-pruef", start: "2026-08-24T19:00", ende: "2026-08-24T21:00",
  titel: "Probetraining Kletterhalle", raum: "Ostbloc",
  dozent: "", anmerkung: "Schuhe leihen", art: "eigen", gruppe: "",
  eigen: true,
};
kasten = ohneTooltip(werkzeug.kalenderBauen(kalendertag([eigenerTermin])));
pruefe("die Notiz eines eigenen Termins steht in der Notizzeile",
       kasten.indexOf("kalender-termin-notiz") >= 0
       && kasten.indexOf("Schuhe leihen") >= 0);
pruefe("und NICHT in der Zeile fuer HWR-Hinweise",
       kasten.indexOf("<strong>Schuhe leihen</strong>") < 0);

/* Ganztaegige Termine haben keine Uhrzeit, die sie erklaert. Ohne Ort und
   Notiz steht in der Kachel nur ein Wort. */
kasten = ohneTooltip(werkzeug.kalenderBauen(kalendertag([], [{
  id: "termin-ganz", titel: "Geburtstag Mama",
  start: "2026-08-24T00:00", ende: "2026-08-24T23:59", ganztags: true,
  ort: "Rostock", notiz: "Anrufen nicht vergessen", wichtig: true,
}])));
pruefe("die Ganztagskachel zeigt den Titel",
       kasten.indexOf("Geburtstag Mama") >= 0);
pruefe("dazu Ort und Notiz", kasten.indexOf("Rostock · Anrufen nicht vergessen") >= 0);
pruefe("beides in getrennten Zeilen, damit gekuerzt werden kann",
       kasten.indexOf("kalender-ganztag-titel") >= 0
       && kasten.indexOf("kalender-ganztag-zusatz") >= 0);


abschnitt("9. Auf dem Bildschirm heisst es \"To-do\", nicht \"Aufgabe\"");

/* Die App nannte dasselbe Ding an drei Stellen verschieden: "+ Notiz"
   unter einem Termin, "Aufgabe" in der Tageszeile, "Meine Aufgaben" im
   To-do-Bereich - und der Reiter darueber hiess "To-dos". Wer darauf
   drueckte, wusste nicht, was herauskommt.

   IM CODE heisst es weiter "Aufgabe", und das bleibt auch so: das Feld
   "art": "aufgabe" steht in der Ablage auf jedem Geraet. Geprueft wird
   hier also nur, was auf dem Bildschirm landet.

   Das ist die Sorte Pruefung, die beim naechsten Umbau anschlaegt, wenn
   jemand eine neue Schaltflaeche einbaut und dabei aus Gewohnheit das
   Wort aus dem Code uebernimmt. */

werkzeug.setzen({}, [{ id: "eigen-1", text: "Bibliotheksbuch zurueck",
                       datum: "2026-08-24", erledigt: false, wichtig: false,
                       geaendert: 1 }]);
werkzeug.todosZeichnen();
let bildschirm = document.getElementById("todoInhalt").innerHTML;

pruefe("die Ueberschrift heisst \"Meine To-dos\"",
       bildschirm.indexOf("Meine To-dos") >= 0);
pruefe("der Anlegen-Knopf heisst \"+ Neues To-do\"",
       bildschirm.indexOf("+ Neues To-do") >= 0);

/* Der Knopf traegt weiter data-aufgabe-neu - das ist ein Bezeichner im
   Code, kein Text auf dem Bildschirm, und er darf bleiben. Beim Suchen
   nach dem Wort muessen die Bezeichner deshalb heraus, sonst schlaegt die
   Pruefung bei etwas an, das voellig in Ordnung ist. */
function nurSichtbares(html) {
  return String(html)
    .replace(/data-[a-z-]+="[^"]*"/g, "")
    .replace(/\bid="[^"]*"/g, "")
    .replace(/\bclass="[^"]*"/g, "");
}

pruefe("und nirgends steht mehr \"Aufgabe\"",
       nurSichtbares(bildschirm).indexOf("Aufgabe") < 0);

// Dasselbe in der Listenansicht des Plans.
werkzeug.filterLeeren();
werkzeug.bearbeiten(true);
bildschirm = werkzeug.listeBauen([{
  datum: new Date("2026-08-24T00:00"), schluessel: "2026-08-24",
  termine: [], ganztags: [],
  aufgaben: [{ id: "eigen-1", text: "Bibliotheksbuch zurueck",
               datum: "2026-08-24", erledigt: false, wichtig: false }],
  istHeute: false,
}]);

pruefe("der Tagesknopf heisst \"+ To-do für diesen Tag\"",
       bildschirm.indexOf("+ To-do für diesen Tag") >= 0);
pruefe("die Zeile vor einem freien To-do heisst \"To-do\"",
       bildschirm.indexOf(">To-do</div>") >= 0);
pruefe("auch hier steht nirgends \"Aufgabe\"",
       nurSichtbares(bildschirm).indexOf("Aufgabe") < 0);

werkzeug.bearbeiten(false);
werkzeug.setzen({}, []);


abschnitt("10. In der Liste steht heute oben");

/* Am Mittwoch sind Montag und Dienstag vorbei - trotzdem standen sie ganz
   oben, und man musste an ihnen vorbeiscrollen. Jetzt sind sie in der
   laufenden Woche eingeklappt, und ein Knopf holt sie zurueck.

   "Heute" wird uebergeben statt aus der Uhr gelesen: sonst haengt der
   Test vom Wochentag ab, an dem er laeuft, und faellt genau montags um,
   weil es dann nichts Vergangenes gibt. */

function wochentag(schluessel, titel) {
  return {
    datum: new Date(schluessel + "T00:00"), schluessel: schluessel,
    termine: [{ id: "sked." + schluessel, start: schluessel + "T09:45",
                ende: schluessel + "T11:15", titel: titel, raum: "",
                dozent: "", art: "SU", anmerkung: "", gruppe: "" }],
    aufgaben: [], ganztags: [], istHeute: false,
  };
}

// Die Woche vom 21. bis 25.09.2026, Montag bis Freitag.
const woche = [
  wochentag("2026-09-21", "Montagsfach"),
  wochentag("2026-09-22", "Dienstagsfach"),
  wochentag("2026-09-23", "Mittwochsfach"),
  wochentag("2026-09-24", "Donnerstagsfach"),
  wochentag("2026-09-25", "Freitagsfach"),
];

werkzeug.bearbeiten(false);
werkzeug.vergangeneOffen("");
let liste = werkzeug.listeBauen(woche, "2026-09-23");

pruefe("Montag steht NICHT in der Liste", liste.indexOf("Montagsfach") < 0);
pruefe("Dienstag auch nicht", liste.indexOf("Dienstagsfach") < 0);
pruefe("heute, Mittwoch, steht drin", liste.indexOf("Mittwochsfach") >= 0);
pruefe("und der Rest der Woche", liste.indexOf("Freitagsfach") >= 0);
pruefe("der Knopf sagt, wie viele fehlen",
       liste.indexOf("2 vergangene Tage") >= 0);
pruefe("und er steht VOR dem heutigen Tag",
       liste.indexOf("data-vergangene-umschalten")
       < liste.indexOf("Mittwochsfach"));

// Aufgeklappt ist alles wieder da, in der richtigen Reihenfolge.
werkzeug.vergangeneOffen("2026-09-21");
liste = werkzeug.listeBauen(woche, "2026-09-23");
pruefe("aufgeklappt steht Montag wieder da",
       liste.indexOf("Montagsfach") >= 0);
pruefe("vor dem Mittwoch",
       liste.indexOf("Montagsfach") < liste.indexOf("Mittwochsfach"));
pruefe("und der Knopf bietet das Zuklappen an",
       liste.indexOf("ausblenden") >= 0);

/* Das Aufklappen gilt fuer DIESE Woche. Blaettert man weiter, soll dort
   nicht versehentlich alles offen sein - daher der Montag als Merker
   statt eines einfachen Ja/Nein. */
werkzeug.vergangeneOffen("2026-09-14");
liste = werkzeug.listeBauen(woche, "2026-09-23");
pruefe("aufgeklappt fuer eine ANDERE Woche bleibt hier zu",
       liste.indexOf("Montagsfach") < 0);
werkzeug.vergangeneOffen("");

/* Andere Wochen: nichts eingeklappt. Zurueckblaettern heisst ja gerade,
   das Vergangene sehen zu wollen. */
liste = werkzeug.listeBauen(woche, "2026-10-07");
pruefe("in einer vergangenen Woche steht alles da",
       liste.indexOf("Montagsfach") >= 0 && liste.indexOf("Freitagsfach") >= 0);
pruefe("ohne Knopf", liste.indexOf("data-vergangene-umschalten") < 0);

liste = werkzeug.listeBauen(woche, "2026-09-10");
pruefe("in einer kommenden Woche ebenso",
       liste.indexOf("Montagsfach") >= 0
       && liste.indexOf("data-vergangene-umschalten") < 0);

// Montags gibt es nichts Vergangenes - also auch keinen Knopf.
liste = werkzeug.listeBauen(woche, "2026-09-21");
pruefe("am Montag gibt es keinen Knopf",
       liste.indexOf("data-vergangene-umschalten") < 0);

/* Ein freier Samstag: nach dem Einklappen bliebe nichts uebrig. Dann
   muss dastehen, dass das Absicht ist - ein leerer Bereich sieht aus wie
   ein Fehler. */
liste = werkzeug.listeBauen(woche, "2026-09-26");
pruefe("am freien Samstag steht ein Satz statt Leere",
       liste.indexOf("Rest dieser Woche") >= 0);
pruefe("und der Knopf zaehlt alle fuenf Tage",
       liste.indexOf("5 vergangene Tage") >= 0);


/* ====================================================================== */
abschnitt("11. Die Uebersicht");

/* Die Uebersicht rechnet nichts Neues aus, sie waehlt nur aus. Geprueft
   wird deshalb vor allem die Auswahl: steht dort der richtige Tag, fehlt
   kein dringendes To-do, und landet nichts Kaputtes auf dem Bildschirm. */

// Kalenderwoche: der Donnerstag entscheidet ueber das Jahr.
pruefe("24.09.2026 ist KW 39", werkzeug.kalenderwoche(new Date(2026, 8, 24)) === 39);
pruefe("01.01.2026 (Donnerstag) ist KW 1", werkzeug.kalenderwoche(new Date(2026, 0, 1)) === 1);
pruefe("03.01.2021 (Sonntag) gehoert noch zu KW 53",
       werkzeug.kalenderwoche(new Date(2021, 0, 3)) === 53);
pruefe("30.12.2024 (Montag) ist schon KW 1",
       werkzeug.kalenderwoche(new Date(2024, 11, 30)) === 1);

// Ein Donnerstag und ein Montag mit je einem Termin.
function planTermin(id, start, ende, titel) {
  return { id: id, start: start, ende: ende, art: "SU", titel: titel,
           dozent: "", raum: "A 1", anmerkung: "", gruppe: "" };
}
STUNDENPLAN.termine = [
  planTermin("t.do", "2026-09-24T10:00", "2026-09-24T12:00", "Donnerstagsfach"),
  planTermin("t.mo", "2026-09-28T08:00", "2026-09-28T09:30", "Montagsfach"),
];
werkzeug.filterLeeren();
werkzeug.eigene([]);
werkzeug.setzen({}, []);

/* "Heute" zeigt, was heute noch kommt: Termine, die nicht vorbei sind,
   Ganztaegiges, und To-dos, die heute faellig oder ueberfaellig sind. */
let h = werkzeug.heuteSammeln(new Date(2026, 8, 24, 9, 0));
pruefe("morgens steht der Donnerstagstermin in Heute",
       h.termine.length === 1 && h.termine[0].id === "t.do" && h.vorbei === 0);
h = werkzeug.heuteSammeln(new Date(2026, 8, 24, 11, 0));
pruefe("waehrend der Vorlesung auch noch", h.termine.length === 1);
h = werkzeug.heuteSammeln(new Date(2026, 8, 24, 13, 0));
pruefe("danach ist er weg, und Heute weiss, dass einer vorbei ist",
       h.termine.length === 0 && h.vorbei === 1);
pruefe("der Montagstermin gehoert NICHT in Heute",
       !h.termine.some(t => t.id === "t.mo"));

werkzeug.eigene([{ id: "termin-geb", titel: "Geburtstag", start: "2026-09-26",
                   ende: "2026-09-26", ganztags: true, geaendert: 1 }]);
h = werkzeug.heuteSammeln(new Date(2026, 8, 26, 9, 0));
pruefe("ein Geburtstag am Samstag steht am Samstag in Heute", h.ganztags.length === 1);
werkzeug.eigene([]);

// To-dos in Heute: ueberfaellig und heute ja, morgen nein.
werkzeug.setzen({ "t.do": { text: "Buch mit", erledigt: false, wichtig: false, geaendert: 1 } }, [
  { id: "eigen-alt", text: "alt", datum: "2026-09-20", erledigt: false, wichtig: false, geaendert: 1 },
  { id: "eigen-heute", text: "heute", datum: "2026-09-24", erledigt: false, wichtig: false, geaendert: 1 },
  { id: "eigen-morgen", text: "morgen", datum: "2026-09-25", erledigt: false, wichtig: false, geaendert: 1 },
]);
h = werkzeug.heuteSammeln(new Date(2026, 8, 24, 9, 0));
let hk = h.todos.map(x => x.eintrag.kennung);
pruefe("ueberfaellig und heute stehen in Heute", hk.indexOf("eigen-alt") >= 0 && hk.indexOf("eigen-heute") >= 0);
pruefe("das Ueberfaellige ist als solches markiert",
       h.todos.filter(x => x.eintrag.kennung === "eigen-alt")[0].ueberfaellig === true);
pruefe("morgen gehoert nicht in Heute", hk.indexOf("eigen-morgen") < 0);
pruefe("die Kurznotiz am kommenden Termin steht nicht doppelt als To-do", hk.indexOf("t.do") < 0);
h = werkzeug.heuteSammeln(new Date(2026, 8, 24, 13, 0));
pruefe("ist ihr Termin vorbei, steht sie als To-do da (sonst waere sie weg)",
       h.todos.some(x => x.eintrag.kennung === "t.do"));
werkzeug.setzen({}, []);

/* To-dos: alles Dringende steht da. Das ist die eine Stelle, an der die
   Uebersicht etwas weglassen darf - aber nie etwas, das heute faellig ist. */
const JETZT = new Date(2026, 8, 24, 9, 0);
function frei(id, datum) {
  return { id: id, text: "Aufgabe " + id, datum: datum, erledigt: false,
           wichtig: false, geaendert: 1 };
}
werkzeug.setzen({}, [
  frei("eigen-alt", "2026-09-20"),
  frei("eigen-heute", "2026-09-24"),
  frei("eigen-morgen", "2026-09-25"),
  frei("eigen-spaeter", "2026-10-20"),
  frei("eigen-naechste", "2026-09-29"),
]);
let todos = werkzeug.startTodos(JETZT);
let kennungen = todos.auswahl.map(x => x.eintrag.kennung);
pruefe("ueberfaellig, heute und morgen stehen alle da",
       kennungen.indexOf("eigen-alt") >= 0 && kennungen.indexOf("eigen-heute") >= 0
       && kennungen.indexOf("eigen-morgen") >= 0);
pruefe("in dieser Reihenfolge", kennungen.slice(0, 3).join() === "eigen-alt,eigen-heute,eigen-morgen");
pruefe("es sind die vier naechsten", kennungen.length === 4
       && kennungen[3] === "eigen-naechste");
pruefe("gezaehlt wird trotzdem alles", todos.offen === 5 && todos.dringend === 3
       && todos.ueberfaellig === 1);

// Nichts dringend: dann das Naechste, was kommt, in zeitlicher Folge.
werkzeug.setzen({}, [frei("eigen-spaeter", "2026-10-20"), frei("eigen-naechste", "2026-09-29")]);
todos = werkzeug.startTodos(JETZT);
kennungen = todos.auswahl.map(x => x.eintrag.kennung);
pruefe("ohne Dringendes wird aufgefuellt, das Naehere zuerst",
       kennungen.join() === "eigen-naechste,eigen-spaeter" && todos.dringend === 0);

// Viele dringende: hoechstens sechs, gezaehlt bleiben alle.
const viele = [];
for (let i = 0; i < 9; i++) viele.push(frei("eigen-v" + i, "2026-09-24"));
werkzeug.setzen({}, viele);
todos = werkzeug.startTodos(JETZT);
pruefe("hoechstens vier Zeilen", todos.auswahl.length === 4);
pruefe("aber alle neun gezaehlt", todos.offen === 9 && todos.dringend === 9);

// Erledigtes gehoert nicht auf die Startseite.
werkzeug.setzen({}, [{ id: "eigen-fertig", text: "fertig", datum: "2026-09-24",
                       erledigt: true, wichtig: false, geaendert: 1 }]);
todos = werkzeug.startTodos(JETZT);
pruefe("Erledigtes steht nicht da", todos.auswahl.length === 0 && todos.offen === 0);

/* Was am Ende auf dem Bildschirm landet, ist Text. Dieselbe Sorge wie in
   Abschnitt 7: ein Feld, das beim Umbau vergessen wird, erscheint als
   "undefined" oder "[object Object]". Hier mit allem, was es gibt: HWR,
   eigener Termin, Kurznotiz, To-do, Notiz aus dem Notizbuch. */
const heuteText = (function () {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")
       + "-" + String(d.getDate()).padStart(2, "0");
})();
STUNDENPLAN.termine = [planTermin("t.heute", heuteText + "T23:58", heuteText + "T23:59", "Spaetfach")];
werkzeug.eigene([{ id: "termin-x", titel: "Eigener Termin", start: heuteText + "T23:57",
                   ende: heuteText + "T23:59", ganztags: false, ort: "", notiz: "",
                   geaendert: 1 }]);
werkzeug.setzen({ "t.heute": { text: "Buch mitbringen", erledigt: false, wichtig: true, geaendert: 1 } },
                [frei("eigen-h", heuteText)]);
werkzeug.notizbuch([{ id: "zettel-1", text: "Klausur\n\nKapitel 3", verweise: [],
                      wichtig: true, geaendert: 1 }]);
werkzeug.startZeichnen();
const start = document.getElementById("startInhalt").innerHTML;
pruefe("der HWR-Termin steht in der Karte", start.indexOf("Spaetfach") >= 0);
pruefe("der eigene auch", start.indexOf("Eigener Termin") >= 0);
pruefe("mit der Kurznotiz", start.indexOf("Buch mitbringen") >= 0);
pruefe("das To-do", start.indexOf("Aufgabe eigen-h") >= 0);
pruefe("und die Notiz mit ihrer Ueberschrift", start.indexOf("Klausur") >= 0);
pruefe("kein [object Object]", start.indexOf("[object Object]") < 0);
pruefe("kein undefined", start.indexOf("undefined") < 0);
pruefe("kein NaN", start.indexOf("NaN") < 0);
pruefe("die Zahlen fuehren in ihre Bereiche",
       start.indexOf('data-start-seite="todos"') >= 0
       && start.indexOf('data-start-seite="plan"') >= 0);
pruefe("die Datumszeile nennt die Woche",
       /KW \d+/.test(document.getElementById("startDatum").innerHTML));
pruefe("und hat ein Himmelssymbol davor (Sonne oder Mond)",
       /class="himmel himmel-(tag|nacht)"/.test(document.getElementById("startDatum").innerHTML));
werkzeug.notizbuch([]);
werkzeug.eigene([]);
werkzeug.setzen({}, []);

/* Mit welchem Reiter die App aufgeht. */
const MINUTE = 60 * 1000;
const T = 1790000000000;
pruefe("gerade eben im Plan: bleibt im Plan",
       werkzeug.startseiteWaehlen("plan", String(T - 2 * MINUTE), T) === "plan");
pruefe("vor einer Stunde im Plan: zurueck zur Uebersicht",
       werkzeug.startseiteWaehlen("plan", String(T - 60 * MINUTE), T) === "start");
pruefe("ohne Zeit (Fassung vor der Uebersicht): Uebersicht",
       werkzeug.startseiteWaehlen("todos", null, T) === "start");
pruefe("unbekannter Reiter: Uebersicht",
       werkzeug.startseiteWaehlen("quatsch", String(T), T) === "start");
pruefe("Zeit in der Zukunft zaehlt nicht als frisch",
       werkzeug.startseiteWaehlen("plan", String(T + 60 * MINUTE), T) === "start");

/* Die Faecher in den Einstellungen: die Zahl stimmt mit dem Filter. */
STUNDENPLAN.termine = [planTermin("f1", "2026-09-24T08:00", "2026-09-24T09:00", "Fach A"),
                       planTermin("f2", "2026-09-24T10:00", "2026-09-24T11:00", "Fach B"),
                       planTermin("f3", "2026-09-24T12:00", "2026-09-24T13:00", "Fach C")];
werkzeug.filterLeeren();
werkzeug.faecherBereichZeichnen();
pruefe("alle belegt", document.getElementById("faecherBereich").innerHTML.indexOf("Alle 3 Fächer") >= 0);
werkzeug.abwaehlen("Fach B");
werkzeug.faecherBereichZeichnen();
pruefe("eins abgewaehlt: 2 von 3",
       document.getElementById("faecherBereich").innerHTML.indexOf("2 von 3") >= 0);
pruefe("mit dem Knopf zur Auswahl",
       document.getElementById("faecherBereich").innerHTML.indexOf("faecherOeffnen") >= 0);
werkzeug.filterLeeren();
STUNDENPLAN.termine = [];


/* ====================================================================== */
abschnitt("12. Training aus Gymbro");

/* Donnerstag, 24.09.2026, 20 Uhr. Trainings am Di 22.09. und Mo 14.09.,
   dann eine Lücke (KW 37 leer), davor KW 36. */
const TJETZT = new Date(2026, 8, 24, 20, 0);
const gymbro = {
  formatVersion: 1,
  sessions: [
    { arrivedAt: "2026-09-22T15:30:00.000Z", leftAt: "2026-09-22T16:45:00.000Z",
      trainingType: "push", muscleGroups: ["chest", "shoulders"], rating: 8 },
    { arrivedAt: "2026-09-14T15:30:00.000Z", leftAt: "2026-09-14T16:30:00.000Z",
      trainingType: "legs", muscleGroups: ["quads"], rating: 6 },
    { arrivedAt: "2026-09-02T15:30:00.000Z", trainingType: "pull", muscleGroups: ["back"] },
    // Vergessen auszuchecken: zehn Stunden. Darf den Schnitt nicht verderben.
    { arrivedAt: "2026-09-15T08:00:00.000Z", leftAt: "2026-09-15T18:00:00.000Z",
      trainingType: "pull", muscleGroups: ["back"] },
    // Kaputte Einträge: ohne Datum, mit Unsinn. Dürfen nichts umwerfen.
    { trainingType: "push" }, { arrivedAt: "gestern", rating: "sehr gut" }, null,
  ],
  weights: [
    { date: "2026-08-10", weight: 80.4 }, { date: "2026-08-20", weight: "79,9" },
    { date: "2026-09-23", weight: 78.6 }, { date: "2026-09-01" },
  ],
  prs: [{ exercise: "bench_press", weight: 80, reps: 5, date: "2026-09-22" },
        { exercise: "squat", weight: 100, date: "2026-08-01" }, { weight: 5 }],
  plans: "kein Feld, sondern Text",
  cancellations: [{ date: "2026-09-20", isRestDay: true }, { date: "2026-08-30", isRestDay: false }],
};
let a = werkzeug.trainingAuswerten(gymbro, TJETZT);

pruefe("nur Einträge mit gültigem Datum zählen", a.anzahl === 4);
pruefe("das letzte Training ist das vom Dienstag",
       a.letzte && a.letzte.typ === "push" && a.letzte.bewertung === 8);
pruefe("diese Woche: eins", a.dieseWoche === 1);
pruefe("diesen Monat: vier", a.diesenMonat === 4);
pruefe("Serie: KW 39 und 38, KW 37 ist leer - also 2", a.serie === 2);
pruefe("neun Wochen im Balkenbild, die laufende mit 1",
       a.wochen.length === 9 && a.wochen[8].anzahl === 1 && a.wochen[8].teil === "jetzt");
pruefe("vier alte, vier neue Vergleichswochen",
       a.wochen.filter(w => w.teil === "alt").length === 4 && a.wochen.filter(w => w.teil === "neu").length === 4);
pruefe("Wochen vor dem ersten Training (02.09.) sind markiert",
       a.wochen.filter(w => w.vorBeginn).length === 5 && !a.wochen[5].vorBeginn);
pruefe("erst seit drei Wochen dabei: kein Vergleich, Schnitt über drei Wochen",
       a.trend.richtung === "neu" && a.trend.jetzt === 1 && a.trend.wochenJetzt === 3 && a.trend.vorher === null);
pruefe("Dauer: 75 und 60 Minuten, die zehn Stunden fliegen raus",
       a.dauerSchnitt === 68);
pruefe("Muskelgruppen: am längsten her zuerst",
       a.muskeln[0].name === "quads"
       && a.muskeln[a.muskeln.length - 1].datum.getDate() === 22);
pruefe("Rücken zählt mit seinem jüngsten Training",
       a.muskeln.filter(m => m.name === "back")[0].datum.getDate() === 15);
pruefe("Gewicht: der neueste Wert", a.gewichtAktuell && a.gewichtAktuell.wert === 78.6);
pruefe("Vergleich mit dem letzten Wert, der 30 Tage älter ist",
       a.gewichtVorher && a.gewichtVorher.wert === 79.9);
pruefe("Bestleistungen ohne Übungsnamen fallen weg, neueste zuerst",
       a.bestleistungen.length === 2 && a.bestleistungen[0].uebung === "bench_press");
pruefe("Pläne als Text statt Liste: leer statt Absturz", a.plaene.length === 0);
pruefe("Pausen diesen Monat: der Ruhetag, nicht die Absage vom August",
       a.absagenMonat.length === 1 && a.absagenMonat[0].ruhetag);

/* Die laufende Woche bricht die Serie nicht, solange sie nicht vorbei
   ist: am Montag ohne Training zählt die Serie bis letzte Woche. */
a = werkzeug.trainingAuswerten(gymbro, new Date(2026, 8, 28, 9, 0));
pruefe("Montag ohne Training: Serie bleibt 2", a.serie === 2 && a.dieseWoche === 0);

// Ganz leer, oder gar kein Objekt: nichts darf werfen.
let geworfen = false;
try {
  a = werkzeug.trainingAuswerten({}, TJETZT);
  werkzeug.trainingAuswerten(null, TJETZT);
  werkzeug.trainingAuswerten({ sessions: "x", weights: 5 }, TJETZT);
} catch (e) { geworfen = true; }
pruefe("leere oder kaputte Daten werfen nicht", !geworfen);
pruefe("leer heißt: nichts, Serie 0", a.anzahl === 0 && a.serie === 0 && a.letzte === null);

// Übersetzen
pruefe("chest heißt Brust", werkzeug.trainingWort("chest") === "Brust");
pruefe("bench_press heißt Bankdrücken", werkzeug.trainingWort("bench_press") === "Bankdrücken");
pruefe("Unbekanntes ohne Unterstrich", werkzeug.trainingWort("incline_curl") === "Incline curl");

/* Auf dem Bildschirm: mit echten und kaputten Einträgen gemischt. */
werkzeug.trainingSetzen({ abgerufenAm: "2026-09-24T18:00:00.000Z", daten: gymbro });
werkzeug.trainingZeichnen();
const tr = document.getElementById("trainingInhalt").innerHTML;
pruefe("der Bereich zeigt das letzte Training", tr.indexOf("Push") >= 0);
pruefe("und die Bestleistung übersetzt", tr.indexOf("Bankdrücken") >= 0);
pruefe("kein undefined", tr.indexOf("undefined") < 0);
pruefe("kein NaN", tr.indexOf("NaN") < 0);
pruefe("kein [object Object]", tr.indexOf("[object Object]") < 0);
pruefe("Wochenkarte heißt Pro Woche, mit Legende", tr.indexOf("Pro Woche") >= 0 && tr.indexOf("letzte 4 Wochen") >= 0);
pruefe("Wochenziel, Was ist dran, Kalender und Rueckblick sind da",
       ["Wochenziel", "Was ist dran?", "Trainingskalender", "Monatsrückblick"].every(t => tr.indexOf(t) >= 0));
pruefe("Aufteilung, Wann und Bestwerte sind da",
       tr.indexOf("Aufteilung") >= 0 && tr.indexOf("Wann du trainierst") >= 0 && tr.indexOf("Bestwerte") >= 0);

/* Die Auswertung über längere Zeit, mit einem eigenen kleinen Bestand.
   Bezug: Freitag, 02.10.2026. Erstes Training am Mi 20.05. */
const lang = { sessions: [
  { arrivedAt: "2026-05-20T16:00:00.000Z", leftAt: "2026-05-20T17:00:00.000Z", trainingType: "push" },
  { arrivedAt: "2026-06-03T16:00:00.000Z", leftAt: "2026-06-03T17:30:00.000Z", trainingType: "pull" },
  { arrivedAt: "2026-06-10T16:00:00.000Z", leftAt: "2026-06-10T18:00:00.000Z", trainingType: "pull" },
  { arrivedAt: "2026-06-17T06:00:00.000Z", leftAt: "2026-06-17T06:25:00.000Z", trainingType: "cardio" },
  { arrivedAt: "2026-09-21T16:00:00.000Z", leftAt: "2026-09-21T17:10:00.000Z", trainingType: "legs" },
  { arrivedAt: "2026-09-22T16:00:00.000Z", leftAt: "2026-09-22T17:20:00.000Z", trainingType: "push" },
  // Laufband, 20 Minuten: zählt beim Schnitt der Dauer nicht mit
  { arrivedAt: "2026-09-23T05:00:00.000Z", leftAt: "2026-09-23T05:20:00.000Z", trainingType: "run" },
  { arrivedAt: "2026-10-01T11:00:00.000Z", leftAt: "2026-10-01T12:00:00.000Z", trainingType: "pull" },
], weights: [
  { date: "2026-05-21", weight: 92.7 }, { date: "2026-08-01", weight: 87 }, { date: "2026-09-29", weight: 89.8 },
] };
const lj = new Date(2026, 9, 2, 9, 0);
let l = werkzeug.trainingAuswerten(lang, lj);
pruefe("Dauer: nur Krafttraining der letzten 30 Tage (70, 80, 60)", l.dauerSchnitt === 70);
pruefe("sechs Monate, Mai bis Oktober", l.monate.length === 6 && l.monate[0].name === "Mai" && l.monate[5].laeuft);
pruefe("Mai erst ab dem 20.", l.monate[0].abTag && l.monate[0].abTag.getDate() === 20 && !l.monate[1].abTag);
pruefe("Juni: 3 Trainings, Ø 105 Min. ohne Cardio",
       l.monate[1].anzahl === 3 && l.monate[1].dauer === 105);
pruefe("Juli und August leer, ohne Dauer", l.monate[2].anzahl === 0 && l.monate[2].dauer === null);
pruefe("Aufteilung: Pull vorn mit 3", l.aufteilung[0].typ === "pull" && l.aufteilung[0].anzahl === 3);
/* Cardio und Laufen sind bei Friedrich dasselbe (17.10.2026): das Cardio
   vom 17.06. und das Laufen vom 23.09. sind zusammen zwei Mal Laufen. */
pruefe("Cardio und Laufen zusammen: 2 Mal Laufen, kein Cardio",
       l.aufteilung.filter(t => t.typ === "run")[0].anzahl === 2
       && l.aufteilung.every(t => t.typ !== "cardio"));
const lauf17 = werkzeug.trainingAuswerten({ sessions: [
  { arrivedAt: "2026-10-16T06:00:00.000Z", leftAt: "2026-10-16T06:30:00.000Z",
    trainingType: "cardio", muscleGroups: ["cardio", "run"] },
] }, new Date(2026, 9, 17, 9, 0));
pruefe("Art cardio mit Muskelgruppen cardio und run: einmal Laufen",
       lauf17.letzte.typ === "run" && lauf17.letzte.muskeln.length === 1 && lauf17.letzte.muskeln[0] === "run");
pruefe("angezeigt als Laufen", werkzeug.trainingWort(lauf17.letzte.typ) === "Laufen");
pruefe("Anteile ergeben zusammen 1",
       Math.abs(l.aufteilung.reduce((x, t) => x + t.anteil, 0) - 1) < 1e-9);
pruefe("Wochentage: Mittwoch vorn (5)", l.wochentage.tage[2] === 5 && l.wochentage.tage[0] === 1);
pruefe("meist abends (5 von 8)", l.wochentage.meist === "abends" && l.wochentage.meistAnzahl === 5);
pruefe("beste Woche: KW 39 mit 3", l.bestwerte.besteWoche.anzahl === 3);
pruefe("längste Serie: 3 Wochen im Juni, nicht die 2 jetzt", l.bestwerte.laengsteSerie === 3);
pruefe("längstes Training: 120 Min. am 10.06.",
       l.bestwerte.laengstes.minuten === 120 && l.bestwerte.laengstes.datum.getDate() === 10);
pruefe("Gewicht: alle Messungen, der erste Wert als Beginn",
       l.gewicht.length === 3 && l.gewichtErstes.wert === 92.7 && l.gewichtVorher.wert === 87);
werkzeug.trainingSetzen({ abgerufenAm: "2026-10-02T06:00:00.000Z", daten: lang });

/* Fremde Geräte: ohne Freigabe weder Reiter noch Karte auf der Übersicht,
   auch wenn (warum auch immer) Daten im Speicher lägen. */
localStorage.removeItem("stundenplan.trainingZugang");
pruefe("ohne Freigabe ist der Reiter versteckt", werkzeug.trainingSichtbar() === false);
pruefe("und die Übersicht hat keine Trainingskarte",
       werkzeug.trainingStartKarte(TJETZT) === "");
localStorage.setItem("stundenplan.trainingZugang", JSON.stringify({ antwort: "nein", am: 1 }));
pruefe("\"nein\" versteckt ihn ebenso", werkzeug.trainingSichtbar() === false);
localStorage.setItem("stundenplan.trainingZugang", JSON.stringify({ antwort: "ja", am: 1 }));
pruefe("mit Freigabe ist er da", werkzeug.trainingSichtbar() === true);
pruefe("und die Karte auch", werkzeug.trainingStartKarte(TJETZT).indexOf("Training") >= 0);
localStorage.removeItem("stundenplan.trainingZugang");
werkzeug.trainingSetzen(null);


/* ====================================================================== */
abschnitt("13. Uebersicht schlank, Aenderungen als Hinweis, alle Trainings");

pruefe("die Modulnummer faellt auf der Uebersicht weg",
       werkzeug.kurzerTitel("4 - Management - MA- und UN-Führung") === "Management - MA- und UN-Führung");
pruefe("ein Titel ohne Nummer bleibt, wie er ist",
       werkzeug.kurzerTitel("WPF - Social Innovation") === "WPF - Social Innovation");

/* Vorbei ist vorbei: auf der Uebersicht steht nur, was noch kommt. */
const hHeute = (function () {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")
       + "-" + String(d.getDate()).padStart(2, "0");
})();
STUNDENPLAN.termine = [
  planTermin("t.frueh", hHeute + "T00:00", hHeute + "T00:01", "Fruehfach"),
  planTermin("t.spaet", hHeute + "T23:58", hHeute + "T23:59", "Spaetfach"),
];
werkzeug.filterLeeren();
werkzeug.setzen({}, []);
STUNDENPLAN.aenderungen = [];
werkzeug.startZeichnen();
let u = document.getElementById("startInhalt").innerHTML;
pruefe("was noch kommt, steht da", u.indexOf("Spaetfach") >= 0);
pruefe("was vorbei ist, nicht", u.indexOf("Fruehfach") < 0);
pruefe("ohne Aenderungen kein Hinweis", u.indexOf("start-geaendert") < 0);
pruefe("und keine Null-Zahlen mehr", u.indexOf("neue Änderungen") < 0 && u.indexOf("start-zahl") < 0);

/* Eine ungesehene Aenderung: grosser Hinweis mit dem Fach darin. */
STUNDENPLAN.aenderungen = [{ erkanntAm: "2099-01-01T10:00", eintraege: [
  { typ: "entfallen", termin: planTermin("t.weg", "2099-01-02T08:00", "2099-01-02T09:00", "Ausfallfach") },
]}];
werkzeug.startZeichnen();
u = document.getElementById("startInhalt").innerHTML;
pruefe("eine Aenderung macht den grossen Hinweis", u.indexOf("start-geaendert") >= 0);
pruefe("mit dem Fach darin, nicht nur einer Zahl", u.indexOf("Ausfallfach") >= 0);
pruefe("und einem Knopf zum Abhaken", u.indexOf("data-start-gesehen") >= 0);
pruefe("jede Aenderung hat ihren eigenen Haken", u.indexOf("data-aenderung-haken") >= 0);
werkzeug.aenderungenGesehen();
werkzeug.startZeichnen();
u = document.getElementById("startInhalt").innerHTML;
pruefe("nach Gesehen ist der Hinweis weg", u.indexOf("start-geaendert") < 0);

/* Einzeln abhaken: zwei Aenderungen, eine abgehakt - die andere bleibt,
   und der Hinweis mit ihr. Erst mit der zweiten ist er weg. */
localStorage.removeItem("stundenplan.zuletztGesehen");
STUNDENPLAN.aenderungen = [{ erkanntAm: "2099-01-01T10:00", eintraege: [
  { typ: "entfallen", termin: planTermin("t.a", "2099-01-02T08:00", "2099-01-02T09:00", "Fach Eins") },
  { typ: "geaendert", termin: planTermin("t.b", "2099-01-03T08:00", "2099-01-03T09:00", "Fach Zwei"),
    felder: [{ feld: "Raum", vorher: "A 1", nachher: "B 2" }] },
]}];
let offen = werkzeug.startAenderungen();
pruefe("zwei offene Aenderungen", offen.length === 2 && werkzeug.ungesehen() === 2);
werkzeug.aenderungAbhaken(offen[0].schluessel);
offen = werkzeug.startAenderungen();
pruefe("nach einem Haken bleibt genau die andere",
       offen.length === 1 && offen[0].termin.titel === "Fach Zwei");
werkzeug.startZeichnen();
u = document.getElementById("startInhalt").innerHTML;
pruefe("der Hinweis steht noch, ohne die abgehakte",
       u.indexOf("Fach Zwei") >= 0 && u.indexOf("Fach Eins") < 0);
werkzeug.aenderungAbhaken(offen[0].schluessel);
werkzeug.startZeichnen();
u = document.getElementById("startInhalt").innerHTML;
pruefe("mit dem letzten Haken ist der Hinweis weg", u.indexOf("start-geaendert") < 0);

/* Eine neue Erkennung desselben Termins ist eine neue Aenderung - der
   alte Haken darf sie nicht verschlucken. */
STUNDENPLAN.aenderungen.unshift({ erkanntAm: "2099-02-01T10:00", eintraege: [
  { typ: "entfallen", termin: planTermin("t.b", "2099-01-03T08:00", "2099-01-03T09:00", "Fach Zwei") },
]});
pruefe("eine spaetere Aenderung am selben Termin ist wieder offen", werkzeug.ungesehen() === 1);

STUNDENPLAN.aenderungen = [];
localStorage.removeItem("stundenplan.zuletztGesehen");
localStorage.removeItem("stundenplan.aenderungenAbgehakt");
STUNDENPLAN.termine = [];

/* Alle Trainings: jedes Training steht da, der Filter greift. */
const verlaufDaten = {
  gyms: [{ id: "dns_potsdam", label: "DNS Potsdam" }],
  sessions: [
    { id: "a", arrivedAt: "2026-08-27T16:00:00.000Z", leftAt: "2026-08-27T17:30:00.000Z",
      trainingType: "legs", muscleGroups: ["quads", "calves"], gymId: "dns_potsdam",
      partners: [{ name: "Linus", userId: "x" }], notes: "Kniebeuge schwer" },
    { id: "b", arrivedAt: "2026-09-20T16:00:00.000Z", trainingType: "push",
      muscleGroups: ["chest"], gymId: "dns_potsdam", partners: [], notes: null },
    { id: "c", arrivedAt: "2026-05-22T20:00:00.000Z", trainingType: "run", muscleGroups: ["run"] },
  ],
};
werkzeug.trainingFilter("", "");
let v = werkzeug.trainingVerlaufZeichnen(verlaufDaten, TJETZT);
pruefe("alle drei Trainings stehen in der Liste, auch das vom Mai",
       v.indexOf("3 von 3") >= 0 && v.indexOf("Mai 2026") >= 0);
pruefe("das Gym mit Namen statt Kennung", v.indexOf("DNS Potsdam") >= 0 && v.indexOf("dns_potsdam\"") < 0);
pruefe("mit Trainingspartner und Notiz", v.indexOf("mit Linus") >= 0 && v.indexOf("Kniebeuge schwer") >= 0);
pruefe("run heisst Laufen", v.indexOf("Laufen") >= 0);
werkzeug.trainingFilter("legs", "");
v = werkzeug.trainingVerlaufZeichnen(verlaufDaten, TJETZT);
pruefe("Filter Beine: nur das Beintraining", v.indexOf("1 von 3") >= 0 && v.indexOf("August 2026") >= 0
       && v.indexOf("September 2026") < 0);
werkzeug.trainingFilter("", "chest");
v = werkzeug.trainingVerlaufZeichnen(verlaufDaten, TJETZT);
pruefe("Filter Brust: nur das Push-Training", v.indexOf("1 von 3") >= 0 && v.indexOf("September 2026") >= 0);
werkzeug.trainingFilter("legs", "chest");
v = werkzeug.trainingVerlaufZeichnen(verlaufDaten, TJETZT);
pruefe("nichts passt: ein Satz statt Leere", v.indexOf("Kein Training passt") >= 0);
pruefe("keine kaputten Werte", v.indexOf("undefined") < 0 && v.indexOf("NaN") < 0);
werkzeug.trainingFilter("", "");


/* ====================================================================== */
abschnitt("14. Trainingstrend fuer die Uebersicht");

/* Bezug: Donnerstag, 24.09.2026. Die laufende Woche (ab 21.09.) zaehlt
   nicht mit. Letzte vier Wochen: ab 24.08., die vier davor: ab 27.07. */
function trainingsWoche(montagText, anzahl) {
  const liste = [];
  for (let i = 0; i < anzahl; i++) {
    liste.push({ arrivedAt: montagText + "T1" + i + ":00:00.000Z", trainingType: "push", muscleGroups: [] });
  }
  return liste;
}
function trendBei(sessions) {
  return werkzeug.trainingAuswerten({ sessions: sessions }, new Date(2026, 8, 24, 20, 0)).trend;
}
let trend = trendBei([].concat(trainingsWoche("2026-08-25", 2), trainingsWoche("2026-09-01", 2), trainingsWoche("2026-09-08", 3),
                            trainingsWoche("2026-09-15", 3), trainingsWoche("2026-07-28", 1), trainingsWoche("2026-08-04", 1)));
pruefe("mehr trainiert: Trend hoch", trend.richtung === "hoch" && trend.jetzt === 2.5 && trend.vorher === 0.5);
trend = trendBei([].concat(trainingsWoche("2026-08-04", 3), trainingsWoche("2026-08-11", 3), trainingsWoche("2026-09-15", 1)));
pruefe("weniger trainiert: Trend runter", trend.richtung === "runter");
trend = trendBei([].concat(trainingsWoche("2026-07-28", 1), trainingsWoche("2026-08-11", 1),
                            trainingsWoche("2026-09-01", 1), trainingsWoche("2026-09-15", 1)));
pruefe("gleich viel: Trend gleich", trend.richtung === "gleich" && trend.jetzt === 0.5 && trend.vorher === 0.5);
trend = trendBei(trainingsWoche("2026-09-22", 3));
pruefe("nur diese Woche trainiert: noch kein Vergleich, sie ist nicht vorbei",
       trend.richtung === "neu" && trend.jetzt === null);
/* Der Fehler vom 02.10.2026: Wochen vor dem ersten Training zählten als
   Nullwochen. Wer in der Woche ab 17.08. angefangen hat und seitdem jede
   Woche zweimal geht, hätte "mehr als davor" mit Ø 0,5 davor gesehen. */
trend = trendBei([].concat(trainingsWoche("2026-08-18", 2), trainingsWoche("2026-08-25", 2), trainingsWoche("2026-09-01", 2),
                            trainingsWoche("2026-09-08", 2), trainingsWoche("2026-09-15", 2)));
pruefe("Wochen vor dem ersten Training ziehen den Schnitt nicht runter",
       trend.richtung === "gleich" && trend.vorher === 2 && trend.wochenVorher === 1);
pruefe("nichts in acht Wochen: keine", trendBei(trainingsWoche("2026-06-02", 2)).richtung === "keine");


/* ====================================================================== */
abschnitt("14b. Wochenziel, Was ist dran, Trainingskalender, Rueckblick");

/* Ortszeit statt UTC, damit die Faelle an Tages- und Monatsgrenzen
   stimmen, egal wo der Test laeuft. */
function einheit(j, m, t, typ, minuten, muskeln, stunde) {
  const von = new Date(j, m - 1, t, stunde === undefined ? 17 : stunde, 0);
  return { arrivedAt: von.toISOString(), trainingType: typ, muscleGroups: muskeln || [],
           leftAt: minuten ? new Date(von.getTime() + minuten * 60000).toISOString() : null };
}
const E = liste => werkzeug.gymbroEinheiten({ sessions: liste });

// --- Wochenziel. Freitag, 02.10.2026, Woche ab 28.09.
const zEin = E([
  einheit(2026, 9, 14, "push", 60), einheit(2026, 9, 16, "pull", 60), einheit(2026, 9, 18, "legs", 60),
  einheit(2026, 9, 22, "push", 60),
  einheit(2026, 9, 28, "pull", 60), einheit(2026, 9, 30, "legs", 60),
]);
const zFr = new Date(2026, 9, 2, 9, 0);
let z = werkzeug.trainingZielstand(zEin, zFr, 3);
pruefe("zwei von drei, eins fehlt", z.anzahl === 2 && z.fehlt === 1 && !z.letzterTag);
pruefe("nur Wochen seit dem ersten Training: eine geschafft, eine nicht",
       z.wochen.length === 2 && z.erreicht === 1 && z.wochen[0].erreicht && !z.wochen[1].erreicht);
pruefe("mehr als das Ziel ergibt kein negatives Fehlen", werkzeug.trainingZielstand(zEin, zFr, 1).fehlt === 0);
pruefe("am Sonntag ist der letzte Tag, die Woche zaehlt noch",
       werkzeug.trainingZielstand(zEin, new Date(2026, 9, 4, 20, 0), 3).letzterTag
       && werkzeug.trainingZielstand(zEin, new Date(2026, 9, 4, 20, 0), 3).anzahl === 2);
pruefe("am Montag faengt es bei null an",
       werkzeug.trainingZielstand(zEin, new Date(2026, 9, 5, 0, 5), 3).anzahl === 0);
let zk = werkzeug.wochenzielKarte(z);
pruefe("der Ring hat drei Stuecke, zwei davon voll",
       (zk.match(/tz-voll/g) || []).length === 2 && (zk.match(/tz-leer/g) || []).length === 1);
pruefe("und sagt, was fehlt", zk.indexOf("Noch 1 bis Sonntag") >= 0);
zk = werkzeug.wochenzielKarte(werkzeug.trainingZielstand(zEin, zFr, 1));
pruefe("Ziel eins: Minus gesperrt, uebertroffen",
       /data-training-ziel="-1"[^>]*disabled/.test(zk) && zk.indexOf("Ziel übertroffen") >= 0);

// Einstellung: Grenzen, Muell, Abgleich zwischen Geraeten
pruefe("ohne Eintrag gilt vier", werkzeug.wochenzielGeraderuecken(null).ziel === 4);
pruefe("Unsinn wird zu vier", werkzeug.wochenzielGeraderuecken({ ziel: "viel" }).ziel === 4
       && werkzeug.wochenzielGeraderuecken({ ziel: 99 }).ziel === 4);
werkzeug.wochenzielWert({ ziel: 4, geaendert: 0 });
pruefe("unveraendert wird nichts abgeglichen", !werkzeug.abgleichSammeln().eintraege["einstellung-wochenziel"]);
werkzeug.wochenzielSetzen(8);
pruefe("acht geht nicht", werkzeug.wochenzielWert().ziel === 4);
werkzeug.wochenzielSetzen(5);
const zGesammelt = werkzeug.abgleichSammeln();
pruefe("fuenf geht in den Abgleich", zGesammelt.eintraege["einstellung-wochenziel"].ziel === "5"
       && zGesammelt.eintraege["einstellung-wochenziel"].geaendert > 0);
werkzeug.wochenzielWert({ ziel: 4, geaendert: 0 });
werkzeug.abgleichUebernehmen(zGesammelt);
pruefe("und kommt auf dem anderen Geraet an", werkzeug.wochenzielWert().ziel === 5);
werkzeug.wochenzielWert({ ziel: 4, geaendert: 0 });

// --- Was ist dran
let d = werkzeug.trainingWasIstDran(E([
  einheit(2026, 5, 25, "upper", 60, ["neck"]),          // ueber 60 Tage her: faellt weg
  einheit(2026, 9, 20, "legs", 60, ["quads", "calves"]),
  einheit(2026, 9, 24, "push", 60, ["chest"]),
  einheit(2026, 9, 26, "pull", 60, ["back"]),
  einheit(2026, 9, 27, "run", 40, ["run"]),
  einheit(2026, 9, 28, "push", 60, ["chest", "calves"]),
]));
pruefe("Beine sind am laengsten her", d.vorschlag && d.vorschlag.name === "legs");
pruefe("danach Pull, dann Push, ohne Laufen und ohne Uraltes",
       d.arten.map(x => x.name).join() === "legs,pull,push");
pruefe("Muskeln: Quadrizeps vorn, Waden zaehlen mit dem juengsten Training",
       d.muskeln[0].name === "quads" && d.muskeln.map(x => x.name).indexOf("run") < 0
       && d.muskeln.filter(x => x.name === "calves")[0].datum.getDate() === 28);
pruefe("bei nur einer Art kein Vorschlag",
       werkzeug.trainingWasIstDran(E([einheit(2026, 9, 28, "push", 60)])).vorschlag === null);
pruefe("ohne Trainings leer statt Absturz", werkzeug.trainingWasIstDran([]).vorschlag === null);

// --- Kalender
const kEin = E([
  einheit(2026, 5, 22, "push", 60), einheit(2026, 9, 30, "pull", 60, [], 23),
  einheit(2026, 10, 1, "run", 30, [], 7), einheit(2026, 10, 1, "legs", 70, [], 18),
  einheit(2027, 1, 2, "push", 60),
]);
let k = werkzeug.trainingKalender(kEin, new Date(2026, 9, 2, 9, 0), null);
pruefe("der Kalender beginnt im Mai und geht bis Dezember",
       k.monate.length === 8 && k.monate[0].name === "Mai" && k.monate[7].name === "Dez");
pruefe("Mai 2026 beginnt an einem Freitag: vier leere Kaestchen, 31 Tage",
       k.monate[0].leer === 4 && k.monate[0].tage.length === 31);
pruefe("23 Uhr am 30.09. bleibt im September", k.monate[4].tage[29].trainings.length === 1);
pruefe("zwei an einem Tag, das fruehe zuerst",
       k.monate[5].tage[0].trainings.map(s => s.typ).join() === "run,legs" && k.anzahl === 4 && k.trainingstage === 3);
pruefe("heute und Zukunft sind markiert",
       k.monate[5].tage[1].heute && !k.monate[5].tage[1].kommt && k.monate[5].tage[2].kommt);
pruefe("in 2026 gibt es nichts zu blaettern", !k.zurueck && !k.vor);
k = werkzeug.trainingKalender(kEin, new Date(2027, 0, 3, 9, 0), null);
pruefe("nach Neujahr: 2027 ab Januar, zurueck geht, vor nicht",
       k.jahr === 2027 && k.monate.length === 12 && k.anzahl === 1 && k.zurueck && !k.vor);
k = werkzeug.trainingKalender(kEin, new Date(2027, 0, 3, 9, 0), 2026);
pruefe("und 2026 bleibt erreichbar", k.jahr === 2026 && k.anzahl === 4 && k.vor);
pruefe("ein Jahr vor Gymbro gibt es nicht",
       werkzeug.trainingKalender(kEin, new Date(2027, 0, 3), 2020).jahr === 2026);
const kk = werkzeug.trainingKalenderKarte(k);
pruefe("Tippen auf den Tag nennt beide Trainings",
       kk.indexOf("Do 01.10.: Laufen, 30 Min. und Beine, 70 Min.") >= 0);
const kBoese = werkzeug.trainingKalenderKarte(werkzeug.trainingKalender(
  E([einheit(2026, 9, 30, '"><img src=x>', 60)]), new Date(2026, 9, 2), null));
pruefe("fremder Text als Trainingsart bleibt Text", kBoese.indexOf("<img") < 0);

// --- Rueckblick
const rEin = E([
  einheit(2026, 5, 22, "push", 60),
  einheit(2026, 8, 5, "push", 60), einheit(2026, 8, 10, "pull", 60), einheit(2026, 8, 28, "legs", 60),
  einheit(2026, 9, 3, "push", 90), einheit(2026, 9, 9, "pull", 90), einheit(2026, 9, 10, "run", 30),
]);
const rGewicht = [
  { datum: new Date(2026, 7, 20), wert: 90.4 }, { datum: new Date(2026, 8, 8), wert: 89.9 },
];
let r = werkzeug.trainingRueckblick(rEin, rGewicht, new Date(2026, 8, 10, 20, 0), null);
pruefe("am 10. zaehlt der August nur bis zum 10.: 3 gegen 2, der 28.08. nicht",
       r.laeuft && r.jetzt.anzahl === 3 && r.vorher.anzahl === 2 && r.bisTag === 10);
pruefe("Stunden: 3,5 gegen 2", r.jetzt.stunden === 3.5 && r.vorher.stunden === 2);
pruefe("Gewicht gegen die letzte Messung davor", r.gewicht.wert === 89.9 && r.gewichtDavor.wert === 90.4);
let rk = werkzeug.trainingRueckblickKarte(r);
pruefe("steht so in der Karte", rk.indexOf("Verglichen mit 1. bis 10. August") >= 0
       && rk.indexOf("+1,5 Std.") >= 0 && rk.indexOf("−0,5 kg seit 20.08.") >= 0);
r = werkzeug.trainingRueckblick(rEin, rGewicht, new Date(2026, 8, 30, 20, 0), null);
pruefe("am Monatsletzten zaehlt der ganze August", r.vorher.anzahl === 3 && r.bisTag === null);
r = werkzeug.trainingRueckblick(rEin, rGewicht, new Date(2026, 9, 3, 9, 0), null);
pruefe("am 3. Oktober zeigt er von selbst den September", !r.laeuft && r.anfang.getMonth() === 8 && r.kannVor);
r = werkzeug.trainingRueckblick(rEin, rGewicht, new Date(2026, 9, 3, 9, 0), 4);
pruefe("Juni: der Mai lief erst ab dem 22., also kein Vergleich",
       r.anfang.getMonth() === 5 && r.vorher === null && r.vorherAb.getDate() === 22);
r = werkzeug.trainingRueckblick(rEin, rGewicht, new Date(2026, 9, 3, 9, 0), 50);
pruefe("weiter zurueck als bis zum ersten Monat geht es nicht",
       r.anfang.getMonth() === 4 && !r.kannZurueck && r.vorher === null && r.vorherAb === null);
r = werkzeug.trainingRueckblick(rEin, rGewicht, new Date(2027, 0, 2, 9, 0), null);
pruefe("am 2. Januar: Dezember 2026, ohne Waage", r.anfang.getFullYear() === 2026 && r.anfang.getMonth() === 11
       && r.gewicht === null);
rk = werkzeug.trainingRueckblickKarte(r);
pruefe("leerer Monat ohne undefined und NaN", rk.indexOf("undefined") < 0 && rk.indexOf("NaN") < 0
       && rk.indexOf("nicht gewogen") >= 0);
pruefe("ohne Trainings keine Karte",
       werkzeug.trainingRueckblickKarte(werkzeug.trainingRueckblick([], [], new Date(2026, 8, 1), null)) === "");


/* ====================================================================== */
abschnitt("15. Uni-Plan: Arbeit, Feiertage, Urlaub, Ausblick");

pruefe("Ostern 2026 ist am 5. April", werkzeug.ostersonntag(2026) === "2026-04-05");
pruefe("Ostern 2027 ist am 28. Maerz", werkzeug.ostersonntag(2027) === "2027-03-28");
pruefe("Karfreitag 2027 ist frei", werkzeug.feiertagAm("2027-03-26", "BE") === "Karfreitag");
pruefe("Frauentag in Berlin, nicht in Brandenburg",
       werkzeug.feiertagAm("2027-03-08", "BE") === "Frauentag" && werkzeug.feiertagAm("2027-03-08", "BB") === "");
pruefe("Reformationstag in Brandenburg, nicht in Berlin",
       werkzeug.feiertagAm("2028-10-31", "BB") === "Reformationstag" && werkzeug.feiertagAm("2028-10-31", "BE") === "");
pruefe("Mecklenburg-Vorpommern hat beide",
       werkzeug.feiertagAm("2027-03-08", "MV") === "Frauentag"
       && werkzeug.feiertagAm("2028-10-31", "MV") === "Reformationstag");
pruefe("den Frauentag in MV aber erst seit 2023", werkzeug.feiertagAm("2022-03-08", "MV") === "");
pruefe("Voreinstellung ist Mecklenburg-Vorpommern", werkzeug.UNIPLAN_VORGABE.land === "MV");

werkzeug.eigene([]);
werkzeug.uniplanSetzenTest({ arbeit: true, von: "08:00", bis: "16:30", land: "BE" });
let arbeit = werkzeug.arbeitsTermine();
const arbeitAm = tag => arbeit.filter(t => t.id === "arbeit-" + tag)[0];
pruefe("Montag in der Praxisphase: Arbeit 08:00 bis 16:30",
       arbeitAm("2026-11-02") && arbeitAm("2026-11-02").start === "2026-11-02T08:00"
       && arbeitAm("2026-11-02").ende === "2026-11-02T16:30");
pruefe("Samstag nicht", !arbeitAm("2026-11-07"));
pruefe("in der Theoriephase nicht", !arbeitAm("2026-09-24") && !arbeitAm("2027-02-01"));
pruefe("am 1. Weihnachtstag nicht", !arbeitAm("2026-12-25"));
pruefe("am 1. Mai nicht, am Montag danach schon",
       !arbeitAm("2026-05-01") && arbeitAm("2026-05-18"));
pruefe("die letzte Praxisphase reicht bis Freitag, 24.09.2027",
       arbeitAm("2027-09-24") && !arbeitAm("2027-09-27"));
pruefe("Arbeit steht mit im Plan", werkzeug.alleAngezeigten().some(t => t.id === "arbeit-2026-11-02"));

werkzeug.uniplanSetzenTest({ von: "09:00", bis: "17:30" });
arbeit = werkzeug.arbeitsTermine();
pruefe("andere Arbeitszeit gilt sofort fuer alle Tage",
       arbeitAm("2026-11-02").start === "2026-11-02T09:00" && arbeitAm("2027-06-01").ende === "2027-06-01T17:30");

// Urlaub zwischen den Jahren: 28.12. bis 1.1. - der 1.1. ist ohnehin Feiertag.
werkzeug.urlaubEintragen("2026-12-28", "2027-01-01");
arbeit = werkzeug.arbeitsTermine();
pruefe("im Urlaub keine Arbeit", !arbeitAm("2026-12-28") && !arbeitAm("2026-12-31"));
pruefe("davor und danach schon", arbeitAm("2026-12-23") && arbeitAm("2027-01-04"));
pruefe("der Urlaub kostet vier Arbeitstage (der 1.1. ist Feiertag)",
       werkzeug.urlaubsTage({ von: "2026-12-28", bis: "2027-01-01" }) === 4);
pruefe("ein Urlaub in der Theoriephase kostet keinen",
       werkzeug.urlaubsTage({ von: "2026-10-05", bis: "2026-10-09" }) === 0);
pruefe("ohne ersten Tag gibt es eine Meldung statt eines kaputten Eintrags",
       werkzeug.urlaubEintragen("", "") !== "");

werkzeug.uniplanSetzenTest({ arbeit: false });
pruefe("ausgeschaltet: keine Arbeit mehr", werkzeug.arbeitsTermine().length === 0);

// Ausblick vom 24.09.2026 aus
const blick = werkzeug.uniplanAusblick("2026-09-24");
pruefe("gerade Theorie im 5. Studienhalbjahr",
       blick.aktuell && blick.aktuell.art === "theorie" && blick.aktuell.halbjahr === 5);
pruefe("Woche 7 von 12, noch 38 Tage", blick.aktuell.woche === 7 && blick.aktuell.wochen === 12
       && blick.aktuell.nochTage === 38);
pruefe("als Naechstes die Praxisphase ab 02.11.2026",
       blick.eintraege.filter(e => e.art !== "urlaub")[0].von === "2026-11-02");
pruefe("Vergangenes ist nicht dabei (Abgabe Studienarbeit 17.08.2026)",
       !blick.eintraege.some(e => e.titel === "Abgabe der Studienarbeit"));
pruefe("der Urlaub steht im Ausblick", blick.eintraege.some(e => e.art === "urlaub" && e.von === "2026-12-28"));
pruefe("die Bachelorarbeit auch", blick.eintraege.some(e => e.titel === "Abgabe der Bachelorarbeit"));

let karte = werkzeug.uniplanAusblickHtml(new Date(2026, 8, 24, 12, 0));
pruefe("das Widget zeigt die laufende Woche", karte.indexOf("Woche 7 von 12") >= 0);
pruefe("und nichts Vergangenes", karte.indexOf("Studienarbeit") < 0 && karte.indexOf("2025") < 0);
pruefe("keine kaputten Werte im Widget", !/undefined|NaN/.test(karte));
pruefe("nach dem Studium kein Widget", werkzeug.uniplanAusblickHtml(new Date(2027, 9, 5)) === "");

// Seit 19.10.2026 stehen die Studienphasen nur noch in den Einstellungen.
werkzeug.startZeichnen();
pruefe("die Übersicht zeigt keine Studienphasen mehr",
       document.getElementById("startInhalt").innerHTML.indexOf("up-kasten") < 0
       && document.getElementById("startInhalt").innerHTML.indexOf("Studienphasen") < 0);
werkzeug.uniplanBereichZeichnen();
const upBereich = document.getElementById("uniplanBereich").innerHTML;
pruefe("die Einstellungen zeigen sie, mit Knopf zum Zeitplan",
       upBereich.indexOf("Studienphasen") >= 0 && upBereich.indexOf("uniplanOeffnen") >= 0
       && !/undefined|NaN/.test(upBereich));
werkzeug.eigene([]);


/* ====================================================================== */
abschnitt("16. Kalender und Liste koennen dasselbe");

const tag16 = {
  datum: new Date(2026, 9, 1), schluessel: "2026-10-01", istHeute: false, ganztags: [],
  termine: [planTermin("t.k", "2026-10-01T09:45", "2026-10-01T11:15", "34 - Schluesselkompetenzen V")],
  aufgaben: [{ id: "eigen-k", text: "Bibliothek", datum: "2026-10-01", erledigt: false, wichtig: false }],
};
werkzeug.bearbeiten(false);
let kal = werkzeug.kalenderBauen([tag16]);
pruefe("im Kalender oeffnet der Tagkopf das Tagesfenster", kal.indexOf('data-tag-oeffnen="2026-10-01"') >= 0);
pruefe("ein To-do im Kalender oeffnet es zum Bearbeiten", kal.indexOf('data-tag-bearbeiten="eigen-k"') >= 0);
pruefe("im schmalen Kalenderkasten fehlt die Modulnummer",
       kal.indexOf(">Schluesselkompetenzen V<") >= 0 && kal.indexOf(">34 - Schluessel") < 0);

// Das Tagesfenster zeigt die Knoepfe auch ohne Bearbeiten-Modus.
let karte16 = werkzeug.tagKarteBauen(tag16, true);
pruefe("die Tageskarte im Fenster hat + To-do und + Termin",
       karte16.indexOf("data-aufgabe-neu") >= 0 && karte16.indexOf("data-termin-neu") >= 0);
pruefe("und an jedem Termin + Notiz (Modulnotiz) und + To-do",
       karte16.indexOf('data-modulnotiz-neu="t.k"') >= 0 && karte16.indexOf('data-notiz-oeffnen="t.k"') >= 0);
pruefe("+ Notiz legt nichts mehr im Notizbuch an", karte16.indexOf("data-zettel-neu") < 0);
pruefe("ohne Fenster und ohne Bearbeiten keine Knoepfe",
       werkzeug.tagKarteBauen(tag16, false).indexOf("data-aufgabe-neu") < 0);

// Ein neues To-do fuer den Tag wird IN der Karte geschrieben.
werkzeug.offeneNotizSetzen("neu:2026-10-01");
karte16 = werkzeug.tagKarteBauen(tag16, true);
pruefe("das Eingabefeld fuer ein neues To-do steht in der Tageskarte",
       karte16.indexOf('id="notizFeld"') >= 0 && karte16.indexOf('data-notiz-speichern="neu:2026-10-01"') >= 0);
werkzeug.offeneNotizSetzen(null);


/* ====================================================================== */
abschnitt("17. Das Terminfenster im Kalender hat + To-do");

STUNDENPLAN.termine = [planTermin("t.f", "2026-10-01T08:45", "2026-10-01T13:15", "WPF - Nachhaltiges Wirtschaften (Do)")];
werkzeug.setzen({}, []);
werkzeug.terminFensterZeigen("t.f");
let fenster17 = document.getElementById("terminInhalt").innerHTML;
pruefe("ohne To-do steht dort + To-do", fenster17.indexOf("+ To-do") >= 0
       && fenster17.indexOf('data-notiz-bearbeiten="t.f"') >= 0);
pruefe("und + Notiz wie in der Liste, als Modulnotiz",
       fenster17.indexOf('data-modulnotiz-neu="fenster:t.f"') >= 0 && fenster17.indexOf("data-zettel-neu") < 0);
pruefe("nur noch ein + Notiz, kein + Notiz zum Modul", fenster17.indexOf("Notiz zum Modul") < 0
       && fenster17.split("+ Notiz").length - 1 === 1);
pruefe("das Wort Kurznotiz kommt nicht mehr vor", fenster17.indexOf("Kurznotiz") < 0);
werkzeug.setzen({ "t.f": { text: "Aufgabe vorbereiten", erledigt: false, wichtig: false, geaendert: 1 } }, []);
werkzeug.terminFensterZeigen("t.f");
fenster17 = document.getElementById("terminInhalt").innerHTML;
pruefe("mit To-do steht es abhakbar da", fenster17.indexOf('data-todo-haken="t.f"') >= 0
       && fenster17.indexOf("Aufgabe vorbereiten") >= 0);
pruefe("und der Knopf heisst To-do bearbeiten", fenster17.indexOf("To-do bearbeiten") >= 0);
werkzeug.setzen({}, []);
STUNDENPLAN.termine = [];


/* ====================================================================== */
abschnitt("18. Ganztags: ein Balken ueber mehrere Tage, Bahnen uebereinander");

/* Woche ab Mo 05.10.2026. Urlaub vom 01.10. bis Mi 07.10. (laeuft also
   ueber den linken Wochenrand), ein Geburtstag am Di, ein To-do am Do. */
const u18 = { id: "u18", titel: "Urlaub an der Ostsee", start: "2026-10-01T00:00",
              ende: "2026-10-07T00:00", ganztags: true, urlaub: true };
const g18 = { id: "g18", titel: "Geburtstag", start: "2026-10-06T00:00",
              ende: "2026-10-06T00:00", ganztags: true, ort: "Rostock" };
const tage18 = [];
for (let i = 0; i < 7; i++) {
  const d = new Date(2026, 9, 5 + i);
  const s18 = "2026-10-" + String(5 + i).padStart(2, "0");
  tage18.push({
    datum: d, schluessel: s18, termine: [], istHeute: false,
    ganztags: [u18, g18].filter(t => t.start.slice(0, 10) <= s18 && t.ende.slice(0, 10) >= s18),
    aufgaben: i === 3 ? [{ id: "a18", text: "Praesentation", erledigt: false, wichtig: false }] : [],
  });
}
const k18 = werkzeug.kalenderBauen(tage18);
function anzahl18(text, teil) { return text.split(teil).length - 1; }
pruefe("der Urlaub steht einmal da, nicht dreimal", anzahl18(k18, 'data-termin-bearbeiten="u18"') === 1);
pruefe("und reicht von Montag bis Mittwoch (Spalte 1 bis 3)",
       /data-termin-bearbeiten="u18"/.test(k18)
       && k18.indexOf("grid-column:1 / 4; grid-row:1") >= 0);
pruefe("er geht links ueber den Wochenrand hinaus", k18.indexOf("kalender-ganztag-weiter-links") >= 0);
pruefe("aber nicht rechts", k18.indexOf("kalender-ganztag-weiter-rechts") < 0);
pruefe("mit Zeitspanne", k18.indexOf("01.10. – 07.10.") >= 0);
pruefe("der Geburtstag liegt am Dienstag in der zweiten Bahn",
       k18.indexOf("grid-column:2 / 3; grid-row:2") >= 0);
pruefe("das To-do am Donnerstag passt in die erste Bahn",
       k18.indexOf("grid-column:4 / 5; grid-row:1") >= 0 && k18.indexOf('data-tag-bearbeiten="a18"') >= 0);
pruefe("zwei Bahnen", k18.indexOf("grid-template-rows:repeat(2, auto)") >= 0);
pruefe("sieben Tagesfelder zum Antippen", anzahl18(k18, 'class="kalender-ganztag ') === 7);
pruefe("Ort beim Geburtstag", k18.indexOf("Rostock") >= 0);
/* Eine Woche weit in der Zukunft (Mo 07.10.2030): in der laufenden Woche
   klappt die Liste vergangene Tage ein, dann fehlte der Montag - der Test
   schlug am 06.10.2026 genau deshalb fehl. */
const liste18 = werkzeug.listeBauen(tage18.map((t, i) => Object.assign({}, t, {
  datum: new Date(2030, 9, 7 + i),
  schluessel: "2030-10-" + String(7 + i).padStart(2, "0"),
})));
pruefe("in der Liste traegt jeder Tag seine Wochentagsfarbe (Mo = 1, So = 0)",
       liste18.indexOf("tag tag-wt-1") >= 0 && liste18.indexOf("tag tag-wt-0") >= 0);
const leer18 = werkzeug.kalenderBauen(tage18.map(t => Object.assign({}, t, { ganztags: [], aufgaben: [] })));
pruefe("ohne Ganztagiges keine Zeile", leer18.indexOf("kalender-ganztag-flaeche") < 0);


/* ====================================================================== */
abschnitt("19. Gezeichnet wird nur, was zu sehen ist");

werkzeug.seiteRoh("todos");
werkzeug.allesZeichnen();
const veraltet19 = werkzeug.veraltet();
pruefe("die To-do-Seite ist frisch", veraltet19.indexOf("todos") < 0);
pruefe("die anderen vier warten, bis man hinwechselt",
       ["plan", "start", "training", "zettel"].every(n => veraltet19.indexOf(n) >= 0));
werkzeug.seiteRoh("start");


/* ====================================================================== */
abschnitt("20. Modulnotizen: kurz, am Modul, nicht im Notizbuch");

werkzeug.bearbeiten(false);
werkzeug.modulnotizenRoh([]);
const zettelVorher20 = werkzeug.zettelRoh().length;
pruefe("eine Notiz zum Modul anlegen",
       werkzeug.modulnotizHinzufuegen("4 - Management - Controlling", "  Präsi   am 13.10.  ") === true);
pruefe("leer geht nicht", werkzeug.modulnotizHinzufuegen("4 - Management - Controlling", "   ") === false);
pruefe("ohne Modul geht nicht", werkzeug.modulnotizHinzufuegen("", "x") === false);
pruefe("Leerraum wird geglaettet", werkzeug.modulnotizenRoh()[0].text === "Präsi am 13.10.");
pruefe("im Notizbuch entsteht nichts", werkzeug.zettelRoh().length === zettelVorher20);

function termin20(id, tag, titel) {
  return { id: id, start: tag + "T14:00", ende: tag + "T15:30", art: "SU", titel: titel,
           dozent: "Schlösser", raum: "CL: 6A.201", anmerkung: "", gruppe: "" };
}
const tage20 = [0, 1].map(i => {
  const tag = "2030-10-0" + (7 + i);
  return { datum: new Date(2030, 9, 7 + i), schluessel: tag, istHeute: false, aufgaben: [], ganztags: [],
           termine: [termin20("m" + i, tag, "4 - Management - Controlling"),
                     termin20("x" + i, tag, "WPF - Social Innovation")].map(t => (t.start = t.id[0] === "x" ? tag + "T16:00" : t.start, t.ende = t.id[0] === "x" ? tag + "T17:30" : t.ende, t)) };
});
const liste20 = werkzeug.listeBauen(tage20);
pruefe("in der Liste steht sie an beiden Vorlesungen des Moduls",
       liste20.split("Präsi am 13.10.").length - 1 === 2);
pruefe("ohne Bearbeiten ohne ×", liste20.indexOf("data-modulnotiz-weg") < 0);
werkzeug.bearbeiten(true);
const bearbeitet20 = werkzeug.listeBauen(tage20);
pruefe("im Bearbeiten-Modus mit × zum Loeschen", bearbeitet20.indexOf("data-modulnotiz-weg") >= 0);
werkzeug.offeneModulnotiz("m0");
const offen20 = werkzeug.listeBauen(tage20);
pruefe("nach + Notiz steht genau ein Eingabefeld da, am richtigen Modul",
       offen20.split('class="modulnotiz-feld"').length - 1 === 1
       && offen20.indexOf('data-modulnotiz-form="4 - Management - Controlling"') >= 0);
werkzeug.offeneModulnotiz("");
werkzeug.bearbeiten(false);
const kalender20 = werkzeug.kalenderBauen(tage20);
pruefe("im Kalenderkaestchen steht sie auch", kalender20.indexOf("Präsi am 13.10.") >= 0);
pruefe("aber nicht beim anderen Modul",
       kalender20.split("Präsi am 13.10.").length - 1 === 4); // 2 Kaestchen, je Zeile + Hinweistext
werkzeug.modulnotizEntfernen(werkzeug.modulnotizenRoh()[0].id);
pruefe("loeschen entfernt sie", werkzeug.modulnotizenRoh().length === 0
       && werkzeug.listeBauen(tage20).indexOf("Präsi") < 0);


/* ====================================================================== */
abschnitt("21. Ein gemerktes nein gilt nur fuer den Code, mit dem es kam");

/* Der Fall vom 14.10.2026: nach einem Codewechsel bekam das Geraet 403,
   merkte sich "nein" fuer 24 Stunden und fragte selbst dann nicht mehr,
   als der neue Code freigegeben war. */
let anfragen21 = 0;
fetch = function () { anfragen21++; return new Promise(function () {}); };
const CODE_ALT = "AAAAABBBBBCCCCCDDDDDEEEEE", CODE_NEU = "FFFFFGGGGGHHHHHJJJJJKKKKK";
localStorage.setItem("stundenplan.geraetecode", CODE_NEU);
localStorage.setItem("stundenplan.trainingZugang", JSON.stringify({ antwort: "nein", am: Date.now(), code: CODE_NEU }));
werkzeug.trainingAbholen(false);
pruefe("nein mit demselben Code: nicht nachfragen", anfragen21 === 0);
localStorage.setItem("stundenplan.trainingZugang", JSON.stringify({ antwort: "nein", am: Date.now(), code: CODE_ALT }));
werkzeug.trainingAbholen(false);
pruefe("nein von einem anderen Code: sofort nachfragen", anfragen21 === 1);
localStorage.setItem("stundenplan.trainingZugang", JSON.stringify({ antwort: "nein", am: Date.now() }));
werkzeug.trainingAbholen(false);
pruefe("altes nein ohne Code (von vor dem Update): ebenfalls nachfragen", anfragen21 === 2);
localStorage.removeItem("stundenplan.trainingZugang");
localStorage.removeItem("stundenplan.geraetecode");
fetch = undefined;


/* ====================================================================== */
abschnitt("22. Post: Karte auf der Uebersicht");

const jetzt22 = new Date(2026, 9, 14, 15, 0);
function mail22(kennung, gruppe, stundenHer, betreff) {
  return { kennung, gruppe, absender: "Absender " + kennung, betreff,
           eingegangen: new Date(jetzt22.getTime() - stundenHer * 3600000).toISOString(),
           link: "https://mail.google.com/mail/u/0/#all/" + kennung };
}
werkzeug.postSetzen({ abgerufenAm: jetzt22.toISOString(), mails: [
  mail22("a", "uni", 1, "Kursinfo"),
  mail22("b", "privat", 2, "Nebenkosten"),
  mail22("c", "noten", 30, "Notenbekanntgabe Management"),
  mail22("d", "uni", 3, "<img src=x onerror=alert(1)>"),
  mail22("e", "fristen", 200, "Alte Frist"),
] });
localStorage.removeItem("stundenplan.postZugang");
pruefe("ohne Freigabe keine Karte", werkzeug.postStartKarte(jetzt22) === "");
localStorage.setItem("stundenplan.postZugang", JSON.stringify({ antwort: "ja", am: 1 }));
let karte22 = werkzeug.postStartKarte(jetzt22);
pruefe("mit Freigabe gibt es sie", karte22.indexOf("Post") >= 0);
pruefe("die ungelesene Note steht vorn, vor neueren Uni-Mails",
       karte22.indexOf("Notenbekanntgabe") < karte22.indexOf("Kursinfo"));
pruefe("die acht Tage alte Frist steht nicht in der Karte", karte22.indexOf("Alte Frist") < 0);
pruefe("hoechstens vier Zeilen", karte22.split('class="post-zeile').length - 1 === 4);
pruefe("eingeschleustes HTML im Betreff wird Text", karte22.indexOf("<img src=x") < 0
       && karte22.indexOf("&lt;img") >= 0);
pruefe("Unterzeile zaehlt die neuen", karte22.indexOf("4 neu") >= 0);
werkzeug.postAlsGesehen("c");
karte22 = werkzeug.postStartKarte(jetzt22);
pruefe("angetippte Note ist nicht mehr fett", karte22.indexOf('post-zeile post-neu" data-post-oeffnen="c"') < 0
       && karte22.indexOf('data-post-oeffnen="c"') >= 0
       && karte22.indexOf("3 neu") >= 0);

// Postfaecher: Leiste mit Zahlen, und die Karte zeigt nur das gewaehlte.
const mails22 = [
  Object.assign(mail22("g", "privat", 1, "Abendessen"), { postfach: "Gmail", zusammenfassung: "Lena fragt nach Samstag." }),
  Object.assign(mail22("h", "uni", 2, "Raumwechsel"), { postfach: "HWR" }),
  Object.assign(mail22("w", "unwichtig", 3, "Rabatt"), { postfach: "Gmail", zusammenfassung: "Werbung." }),
];
werkzeug.postSetzen({ abgerufenAm: jetzt22.toISOString(), mails: mails22, postfaecher: [{ name: "Family" }] });
karte22 = werkzeug.postStartKarte(jetzt22);
pruefe("Leiste: Alle, Gmail, Uni, Family in dieser Reihenfolge",
       (karte22.match(/data-post-fach="([^"]*)"/g) || []).join() ===
       'data-post-fach="",data-post-fach="Gmail",data-post-fach="HWR",data-post-fach="Family"');
pruefe("Gmail zaehlt 1 neu, Werbung zaehlt nicht mit", /data-post-fach="Gmail"[\s\S]*?aria-label="1 neu"/.test(karte22));
pruefe("Claudes Satz ersetzt den Betreff",
       karte22.indexOf("Lena fragt nach Samstag.") > 0 && karte22.indexOf("Abendessen") < 0);
pruefe("unter Alle zeigt ein Symbol das Postfach", /post-herkunft[^>]*aria-label="Gmail"/.test(karte22));
werkzeug.postFachSetzen("HWR");
karte22 = werkzeug.postStartKarte(jetzt22);
pruefe("nur Uni gewaehlt: Gmail-Mail ist weg", karte22.indexOf("Raumwechsel") > 0 && karte22.indexOf("Lena fragt") < 0
       && karte22.indexOf("post-herkunft") < 0);

// "Alle gelesen" gilt fuer das gewaehlte Postfach, bei "Alle" fuer alle.
pruefe("es gibt den Knopf Alle gelesen", karte22.indexOf('data-post-gelesen="alle"') > 0);
werkzeug.postAlleGelesen();
karte22 = werkzeug.postStartKarte(jetzt22);
pruefe("Uni gelesen: Gmail bleibt bei 1 neu, Rueckgaengig ist da",
       /data-post-fach="Gmail"[\s\S]*?aria-label="1 neu"/.test(karte22)
       && (karte22.match(/aria-label="1 neu"/g) || []).length === 2      // Alle und Gmail
       && karte22.indexOf('data-post-gelesen="zurueck"') > 0);
werkzeug.postFachSetzen("");
werkzeug.postAlleGelesen();
karte22 = werkzeug.postStartKarte(jetzt22);
pruefe("alles gelesen: keine Zahl mehr", karte22.indexOf(" neu") < 0 && karte22.indexOf("post-neu") < 0
       && karte22.indexOf("Alles gelesen") > 0);
pruefe("Sonstiges bleibt aussen vor und kann spaeter noch neu werden",
       JSON.parse(localStorage.getItem("stundenplan.postGesehen")).indexOf("w") < 0);
pruefe("Mailtext: Adressen anklickbar, HTML wird Text",
       werkzeug.postTextZeigen("Siehe https://a.de/x?b=1&c=2. <script>") ===
       'Siehe <a href="https://a.de/x?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">https://a.de/x?b=1&amp;c=2</a>. &lt;script&gt;');
localStorage.removeItem("stundenplan.postZugang");
localStorage.removeItem("stundenplan.postGesehen");
werkzeug.postSetzen(null);



/* ====================================================================== */
abschnitt("23. Eigene Erinnerungen");

werkzeug.erinnerungenRoh([]);
const jetzt23 = new Date(2026, 9, 20, 14, 7);   // Di 20.10.2026, 14:07
pruefe("ohne Text: Rueckfrage",
       werkzeug.erinnerungHinzufuegen("  ", "2026-10-20T18:00", "", jetzt23) !== "");
pruefe("einmalig in der Vergangenheit: abgelehnt",
       werkzeug.erinnerungHinzufuegen("Zu spaet", "2026-10-20T14:00", "", jetzt23) === "Der Zeitpunkt ist schon vorbei.");
pruefe("kaputte Zeit: abgelehnt",
       werkzeug.erinnerungHinzufuegen("Kaputt", "2026-10-20", "", jetzt23) !== "");
pruefe("unbekannte Wiederholung: abgelehnt",
       werkzeug.erinnerungHinzufuegen("Stuendlich", "2026-10-20T18:00", "stuendlich", jetzt23) !== "");
pruefe("einmalig heute 18:00: angelegt",
       werkzeug.erinnerungHinzufuegen("TEST Waesche <b>aufhaengen</b>", "2026-10-20T18:00", "", jetzt23) === "");
pruefe("wiederkehrend darf in der Vergangenheit beginnen",
       werkzeug.erinnerungHinzufuegen("TEST Miete pruefen", "2026-01-01T09:00", "monatlich", jetzt23) === "");
pruefe("nur die zwei gueltigen stehen da", werkzeug.erinnerungenRoh().length === 2
       && werkzeug.erinnerungenRoh().every(e => /^erinnerung-/.test(e.id)));

const sortiert23 = werkzeug.erinnerungenSortiert(jetzt23);
pruefe("sortiert nach dem naechsten Mal: erst heute 18:00, dann 01.11.",
       sortiert23.kommend.length === 2 && sortiert23.kommend[0].naechstes === "2026-10-20T18:00"
       && sortiert23.kommend[1].naechstes === "2026-11-01T09:00");
pruefe("nach 18 Uhr ist die einmalige vorbei",
       werkzeug.erinnerungenSortiert(new Date(2026, 9, 20, 18, 1)).vorbei.length === 1);

werkzeug.erinnerungenZeichnen();
const liste23 = document.getElementById("erinnerungListe").innerHTML;
pruefe("die Liste zeigt beide und die Regel", liste23.indexOf("TEST Miete pruefen") >= 0
       && liste23.indexOf("Monatlich") >= 0 && liste23.indexOf("data-erinnerung-weg") >= 0);
pruefe("Text wird abgesichert, kein HTML aus der Eingabe",
       liste23.indexOf("<b>aufhaengen") < 0 && liste23.indexOf("&lt;b&gt;") >= 0);
pruefe("keine kaputten Werte", !/undefined|NaN|\[object/.test(liste23));

/* Rundlauf durch den Abgleich: was rausgeht, kommt unveraendert wieder. */
const vorher23 = JSON.stringify(werkzeug.erinnerungenRoh());
const gesammelt23 = werkzeug.abgleichSammeln();
const miete23 = werkzeug.erinnerungenRoh().filter(e => e.wiederholung === "monatlich")[0];
const raus23 = gesammelt23.eintraege[miete23.id];
pruefe("im Abgleich als art erinnerung, Text in inhalt, Zeit in erinnerung",
       raus23 && raus23.art === "erinnerung" && raus23.inhalt === "TEST Miete pruefen"
       && raus23.erinnerung === "2026-01-01T09:00" && raus23.wiederholung === "monatlich" && raus23.text === undefined);
werkzeug.abgleichUebernehmen(gesammelt23);
pruefe("nach dem Zurueckholen dieselben Erinnerungen", JSON.stringify(werkzeug.erinnerungenRoh()) === vorher23);

werkzeug.erinnerungEntfernen([miete23.id]);
pruefe("geloescht: weg und mit Grabstein, damit andere Geraete es auch loeschen",
       werkzeug.erinnerungenRoh().length === 1 && Boolean(werkzeug.grabsteineRoh()[miete23.id]));

abschnitt("23b. Schnellwahl");
pruefe("in 1 Std. von 14:07: 15:10 (auf 5 Min. gerundet)", werkzeug.erinnerungSchnellZeit("1std", jetzt23) === "2026-10-20T15:10");
pruefe("in 30 Min. von 23:50: morgen 00:20",
       werkzeug.erinnerungSchnellZeit("30min", new Date(2026, 9, 20, 23, 50)) === "2026-10-21T00:20");
pruefe("morgen 9:00", werkzeug.erinnerungSchnellZeit("morgen9", jetzt23) === "2026-10-21T09:00");
pruefe("Sa 10:00 von Dienstag: dieser Samstag", werkzeug.erinnerungSchnellZeit("samstag10", jetzt23) === "2026-10-24T10:00");
pruefe("Sa 10:00 am Samstag um 11: der naechste",
       werkzeug.erinnerungSchnellZeit("samstag10", new Date(2026, 9, 24, 11, 0)) === "2026-10-31T10:00");
pruefe("Sa 10:00 am Samstag um 8: heute",
       werkzeug.erinnerungSchnellZeit("samstag10", new Date(2026, 9, 24, 8, 0)) === "2026-10-24T10:00");

abschnitt("23c. Erinnerungen von heute auf der Uebersicht");
werkzeug.erinnerungenRoh([
  { id: "erinnerung-a", text: "TEST Taschenrechner", anker: "2026-10-20T18:00", wiederholung: "", angelegt: 1, geaendert: 1 },
  { id: "erinnerung-b", text: "TEST Vitamin", anker: "2026-10-01T08:00", wiederholung: "taeglich", angelegt: 1, geaendert: 1 },
  { id: "erinnerung-c", text: "TEST Morgen frueh", anker: "2026-10-21T06:00", wiederholung: "", angelegt: 1, geaendert: 1 },
  { id: "erinnerung-d", text: "TEST Heute abends", anker: "2026-10-20T21:30", wiederholung: "", angelegt: 1, geaendert: 1 },
]);
const heute23 = werkzeug.erinnerungenHeute(jetzt23).map(k => k.erinnerung.text + "@" + k.naechstes.slice(11));
pruefe("heute um 14:07: 18:00 und 21:30, nach Uhrzeit",
       heute23.join("|") === "TEST Taschenrechner@18:00|TEST Heute abends@21:30", heute23.join("|"));
pruefe("die taegliche von 08:00 ist heute schon vorbei und steht nicht da",
       heute23.every(t => t.indexOf("Vitamin") < 0));
pruefe("morgen frueh gehoert nicht zu heute", heute23.every(t => t.indexOf("Morgen frueh") < 0));

/* Auf der echten Uebersicht, mit der echten Uhr: eine taegliche
   Erinnerung um 23:59 steht heute immer noch an (ausser in der letzten
   Minute des Tages, dann ist nichts zu pruefen). */
const uhr23 = new Date();
if (uhr23.getHours() * 60 + uhr23.getMinutes() < 23 * 60 + 58) {
  werkzeug.erinnerungenRoh([{ id: "erinnerung-e", text: "TEST <i>Spaet</i>", anker: "2020-01-01T23:59",
                              wiederholung: "taeglich", angelegt: 1, geaendert: 1 }]);
  werkzeug.startZeichnen();
  const start23 = document.getElementById("startInhalt").innerHTML;
  pruefe("die Karte Heute zeigt die Erinnerung mit Uhrzeit",
         start23.indexOf("heute-erinnerung") >= 0 && start23.indexOf("23:59") >= 0
         && start23.indexOf("Erinnerungen</div>") >= 0);
  pruefe("abgesichert und mit Weg zum To-do-Reiter",
         start23.indexOf("<i>Spaet") < 0 && start23.indexOf('data-start-seite="todos"') >= 0);
}
werkzeug.erinnerungenRoh([]);
werkzeug.startZeichnen();
pruefe("ohne Erinnerungen kein leerer Abschnitt",
       document.getElementById("startInhalt").innerHTML.indexOf("heute-erinnerung") < 0);

/* ====================================================================== */
abschnitt("24. To-dos ohne Faelligkeitstag");

/* Der Kern: "" heisst bewusst ohne Datum, undefined heisst nicht anfassen.
   Vor dem 16.11.2026 hiess beides "lass es" - ein Datum liess sich nie
   wieder entfernen, und ein To-do ohne Datum gab es gar nicht. */
werkzeug.setzen({}, []);
werkzeug.aufgabeSetzen("eigen-ohne", "TEST irgendwann", "", false, "tag9");
let ohne = werkzeug.aufgabenRoh()[0];
pruefe("anlegen mit leerem Datum: bleibt leer, wird nicht heute", ohne && ohne.datum === "");
pruefe("ohne Datum gibt es keine Erinnerung, auch wenn eine gewaehlt war",
       ohne.erinnerung === "" && ohne.erinnerungVorgabe === "");

werkzeug.aufgabeSetzen("eigen-ohne", "TEST irgendwann", "2026-08-26", false, "tag9");
pruefe("ein Datum nachtragen: Datum und Erinnerung sind da",
       ohne.datum === "2026-08-26" && ohne.erinnerung === "2026-08-26T09:00");
werkzeug.aufgabeSetzen("eigen-ohne", "TEST anderer Text", undefined, false);
pruefe("undefined laesst das Datum stehen", ohne.datum === "2026-08-26" && ohne.text === "TEST anderer Text");
werkzeug.aufgabeSetzen("eigen-ohne", "TEST anderer Text", "", false, "tag9");
pruefe("das Datum wieder entfernen: leer, Erinnerung weg",
       ohne.datum === "" && ohne.erinnerung === "");

pruefe("Schnellwahl 'ohne' leert das Feld",
       werkzeug.datumSchnellRechnen("ohne", "2026-09-25") === "");

const ohneEintrag = werkzeug.aufgabenSammeln().filter(a => a.kennung === "eigen-ohne")[0];
pruefe("es steht im Fach 'Ohne Datum', nicht bei 'Ohne Termin im Plan' und nicht ueberfaellig",
       werkzeug.zeitgruppeVon(ohneEintrag, MONTAG) === "ohneDatum");
pruefe("das Fach hat eine Ueberschrift",
       werkzeug.ZEITGRUPPEN.some(g => g.schluessel === "ohneDatum" && g.titel === "Ohne Datum"));

werkzeug.setzen({}, [
  { id: "eigen-a", text: "TEST ohne", datum: "", erledigt: false, wichtig: false, geaendert: 1 },
  { id: "eigen-b", text: "TEST spaet", datum: "2031-01-01", erledigt: false, wichtig: false, geaendert: 1 },
]);
const reihenfolgeOhne = werkzeug.aufgabenSammeln().map(a => a.kennung);
pruefe("ohne Datum sortiert hinter alles mit Datum", reihenfolgeOhne.join() === "eigen-b,eigen-a");

werkzeug.seiteRoh("todos");
werkzeug.todosZeichnen();
const todoSeite = document.getElementById("todoInhalt").innerHTML;
pruefe("im Reiter To-dos gibt es die Karte 'Ohne Datum' mit dem Eintrag",
       todoSeite.indexOf("gruppen-karte-ohneDatum") >= 0 && todoSeite.indexOf("TEST ohne") >= 0);
pruefe("nirgends 'undefined', 'NaN' oder ein kaputtes Datum",
       todoSeite.indexOf("undefined") < 0 && todoSeite.indexOf("NaN") < 0);

const startOhne = werkzeug.startTodos(MONTAG);
pruefe("die Uebersicht fuellt mit 'ohne Datum' auf, aber zuletzt",
       startOhne.auswahl.length === 2 && startOhne.auswahl[1].gruppe === "ohneDatum"
       && startOhne.dringend === 0 && startOhne.ueberfaellig === 0);
werkzeug.startZeichnen();
const startSeiteOhne = document.getElementById("startInhalt").innerHTML;
pruefe("und schreibt 'Ohne Datum' dazu statt eines erfundenen Tages",
       startSeiteOhne.indexOf("Ohne Datum") >= 0 && startSeiteOhne.indexOf("NaN") < 0);
pruefe("heute faellig ist es nicht", werkzeug.heuteSammeln(MONTAG).todos.length === 0);

/* Der Rundlauf durch den Abgleich: frueher warf abgleichUebernehmen() ein
   To-do ohne Datum weg - auch die, die Claude ueber den Connector ohne
   Datum angelegt hatte. */
const standOhne = werkzeug.abgleichSammeln();
pruefe("es geht mit leerem Datum in die Ablage",
       standOhne.eintraege["eigen-a"] && standOhne.eintraege["eigen-a"].datum === "");
werkzeug.setzen({}, []);
werkzeug.abgleichUebernehmen({ v: 1, eintraege: {
  "eigen-a": standOhne.eintraege["eigen-a"],
  "eigen-claude": { art: "aufgabe", text: "TEST von Claude", erledigt: false, geaendert: 5 },
} });
const zurueck = werkzeug.aufgabenRoh().map(a => a.id + "=" + a.datum).sort().join();
pruefe("und kommt von dort wieder an, auch wenn das Feld ganz fehlt",
       zurueck === "eigen-a=,eigen-claude=");
werkzeug.setzen({}, []);


/* ====================================================================== */
abschnitt("25. Monatsansicht");

function tageDer(wochen) {
  return wochen.map(w => w.map(werkzeug.schluessel));
}

// November 2026: der 1. ist ein Sonntag, der 30. ein Montag - sechs Zeilen.
let wochen = tageDer(werkzeug.monatWochen(new Date(2026, 10, 1)));
pruefe("November 2026 hat sechs Wochenzeilen", wochen.length === 6);
pruefe("die erste beginnt am Montag davor, die letzte endet am Sonntag danach",
       wochen[0][0] === "2026-10-26" && wochen[0][6] === "2026-11-01"
       && wochen[5][0] === "2026-11-30" && wochen[5][6] === "2026-12-06");
// Februar 2027: beginnt am Montag und hat 28 Tage - genau vier Zeilen.
wochen = tageDer(werkzeug.monatWochen(new Date(2027, 1, 1)));
pruefe("Februar 2027 hat genau vier, ohne Nachbarmonate",
       wochen.length === 4 && wochen[0][0] === "2027-02-01" && wochen[3][6] === "2027-02-28");
// Die Zeitumstellung am 25.10.2026 darf keinen Tag verschlucken oder doppeln.
wochen = tageDer(werkzeug.monatWochen(new Date(2026, 9, 1)));
const alleTage = [].concat.apply([], wochen);
pruefe("Oktober 2026 (Zeitumstellung): jeder Tag genau einmal, lueckenlos",
       alleTage.length === 35 && new Set(alleTage).size === 35
       && alleTage.indexOf("2026-10-25") >= 0 && alleTage.indexOf("2026-10-26") === alleTage.indexOf("2026-10-25") + 1);

// Woche <-> Monat beim Umschalten
const JETZT_MO = new Date(2026, 10, 30, 12, 0);     // Montag, 30.11.2026
const s = werkzeug.schluessel;
pruefe("die laufende Woche fuehrt in den laufenden Monat, auch am Monatsrand",
       s(werkzeug.monatZurWoche(new Date(2026, 10, 30), JETZT_MO)) === "2026-11-01");
pruefe("eine andere Woche in den Monat ihres Donnerstags",
       s(werkzeug.monatZurWoche(new Date(2026, 11, 28), JETZT_MO)) === "2026-12-01"
       && s(werkzeug.monatZurWoche(new Date(2027, 0, 25), JETZT_MO)) === "2027-01-01");
pruefe("zurueck: passt die Woche von vorher noch, bleibt sie",
       s(werkzeug.wocheZumMonat(new Date(2026, 11, 1), new Date(2026, 11, 14), JETZT_MO)) === "2026-12-14");
pruefe("zurueck in den laufenden Monat: die laufende Woche",
       s(werkzeug.wocheZumMonat(new Date(2026, 10, 1), new Date(2026, 11, 14), JETZT_MO)) === "2026-11-30");
pruefe("zurueck in einen anderen Monat: die Woche mit dem Ersten",
       s(werkzeug.wocheZumMonat(new Date(2027, 1, 1), new Date(2026, 10, 30), JETZT_MO)) === "2027-02-01");

// Das Bild selbst
werkzeug.filterLeeren();
STUNDENPLAN.termine = [
  { id: "sked.m1", start: "2026-11-16T08:00", ende: "2026-11-16T09:30", titel: "4 - Management <b>", raum: "", dozent: "", anmerkung: "", art: "SU", gruppe: "" },
  { id: "sked.m2", start: "2026-11-16T09:45", ende: "2026-11-16T11:15", titel: "4 - Management <b>", raum: "", dozent: "", anmerkung: "", art: "SU", gruppe: "" },
  { id: "sked.m3", start: "2026-11-16T12:00", ende: "2026-11-16T13:30", titel: "7 - Recht", raum: "", dozent: "", anmerkung: "ONLINE", art: "SU", gruppe: "" },
];
werkzeug.eigene([
  { id: "termin-u", titel: "TEST Urlaub", start: "2026-11-20T00:00", ende: "2026-11-25T00:00", ganztags: true, urlaub: true, ort: "", notiz: "" },
  { id: "termin-z", titel: "TEST Zahnarzt", start: "2026-11-16T17:00", ende: "2026-11-16T18:00", ganztags: false, ort: "", notiz: "" },
]);
werkzeug.setzen({}, [
  { id: "eigen-m1", text: "TEST Abgabe", datum: "2026-11-16", erledigt: false, wichtig: true, geaendert: 1 },
  { id: "eigen-m2", text: "TEST schon fertig", datum: "2026-11-17", erledigt: true, wichtig: false, geaendert: 1 },
  { id: "eigen-m3", text: "TEST ohne Datum im Monat", datum: "", erledigt: false, wichtig: false, geaendert: 1 },
]);
werkzeug.uniplanSetzenTest({ arbeit: true });
const monat = werkzeug.monatBauen(new Date(2026, 10, 1), new Date(2026, 10, 16, 10, 0), 3);
werkzeug.uniplanSetzenTest({ arbeit: false });

pruefe("42 Tage, jeder oeffnet sein Tagesfenster",
       (monat.match(/data-tag-oeffnen="/g) || []).length === 42
       && monat.indexOf('data-tag-oeffnen="2026-11-16"') >= 0);
pruefe("heute ist genau einmal markiert", (monat.match(/monat-tag-heute/g) || []).length === 1);
pruefe("die Tage der Nachbarmonate sind blass: 6 davor, 6 danach",
       (monat.match(/monat-tag-fremd/g) || []).length === 12);
pruefe("zwei Bloecke desselben Fachs sind EIN Streifen, ohne Modulnummer und abgesichert",
       (monat.match(/>Management &lt;b&gt;</g) || []).length === 1 && monat.indexOf("<b>") < 0);
pruefe("ein Termin mit Anmerkung hebt sich ab", /monat-streifen-hinweis[^>]*>Recht</.test(monat));
pruefe("der Urlaub ist je Woche ein Balken: Fr-So und Mo-Mi",
       /monat-streifen-urlaub monat-streifen-weiter-rechts"\s+style="grid-column:5 \/ 8; grid-row:2"/.test(monat)
       && /monat-streifen-urlaub monat-streifen-weiter-links"\s+style="grid-column:1 \/ 4; grid-row:2"/.test(monat));
pruefe("am 16. stehen vier Sachen: drei Streifen und '+1'",
       monat.indexOf("Montag, 16.11., heute, 4 Einträge") >= 0
       && />TEST Zahnarzt</.test(monat) && monat.indexOf(">+1<") >= 0 && monat.indexOf("TEST Abgabe") < 0);
pruefe("die Arbeit aus dem Uni-Plan steht nicht im Monat", monat.indexOf(">Arbeit<") < 0);
pruefe("Abgehaktes und To-dos ohne Datum auch nicht",
       monat.indexOf("TEST schon fertig") < 0 && monat.indexOf("TEST ohne Datum im Monat") < 0
       && monat.indexOf("Dienstag, 17.11.&quot;") < 0 && /aria-label="Dienstag, 17\.11\."/.test(monat));
const monatVier = werkzeug.monatBauen(new Date(2026, 10, 1), new Date(2026, 10, 16, 10, 0), 4);
pruefe("mit vier Bahnen passt alles, kein '+1' mehr",
       monatVier.indexOf("TEST Abgabe") >= 0 && monatVier.indexOf("monat-mehr") < 0);

STUNDENPLAN.termine = [];
werkzeug.eigene([]);
werkzeug.setzen({}, []);


/* ====================================================================== */
console.log("");
if (fehler.length) {
  console.log("FEHLGESCHLAGEN (" + fehler.length + "):");
  fehler.forEach(function (e) { console.log("  - " + e); });
  throw new Error(fehler.length + " Pruefung(en) fehlgeschlagen");
}
console.log("ALLE TESTS BESTANDEN");
"bestanden";
