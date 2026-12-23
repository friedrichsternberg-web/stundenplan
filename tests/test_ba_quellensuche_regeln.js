/* =========================================================================
   Prüft die Regeln der PDF-Suche (ba-cockpit/regeln/quellensuche.js):
   Suchtext, Fundstellen, Ausschnitt und Zuordnung zu Quellen.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_quellensuche_regeln.js
   und ebenso mit Node:
       node tests/test_ba_quellensuche_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_quellensuche_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  lies(WURZEL + "/ba-cockpit/regeln/quellensuche.js") + "\n" +
  "({ seitentext, suchtext, suchtextMitStellen, zeilenVerbinden, sucheVerstehen, suchePasst, fundstellen, ausschnitt, titelAusPdf, quelleVorschlagen, groesseText })",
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

const { suchtext, sucheVerstehen } = regeln;
/* Die gefundenen Textstücke, wie sie im Original stehen. */
const funde = (text, eingabe) => regeln.fundstellen(text, sucheVerstehen(eingabe)).map(fund => text.slice(fund.von, fund.bis));
const passt = (text, eingabe) => regeln.suchePasst(sucheVerstehen(eingabe), text);
/* Der Ausschnitt als Text, Treffer in eckigen Klammern. */
const schnitt = (text, eingabe, laenge) => regeln.ausschnitt(text, sucheVerstehen(eingabe), laenge)
  .map(teil => teil.treffer ? "[" + teil.text + "]" : teil.text).join("");


/* --- Text einer Seite ----------------------------------------------------- */

gleich("Zeilenende wird ein Umbruch, Markierungen fallen weg",
  regeln.seitentext([{ str: "Die" }, { type: "beginMarkedContent" }, { str: " Kapa-", hasEOL: true }, { str: "zität" }]), "Die Kapa-\nzität");
gleich("Zeichen, die die Datenbank ablehnt, werden einzeln ersetzt", regeln.seitentext([{ str: "a\u0000b\uD800c" }]), "a b\uFFFDc");
gleich("Leere Seite", regeln.seitentext([]), "");


/* --- Suchtext ------------------------------------------------------------- */

gleich("Klein, ohne Satzzeichen", suchtext("Der Park, (2020)!"), " der park 2020 ");
gleich("Umlaute und ß", suchtext("Größe ÄÖÜ"), " groesse aeoeue ");
gleich("Akzente", suchtext("Café naïve"), " cafe naive ");
gleich("Umlaut aus zwei Zeichen", suchtext("Kapazita\u0308t"), " kapazitaet ");
gleich("Umlaut mit Punkten davor", suchtext("Kapazit\u00A8at"), " kapazitaet ");
gleich("Verbundene Buchstaben", suchtext("eﬃzient"), " effizient ");
gleich("Trennung am Zeilenende", suchtext("Kapa-\nzität"), " kapazitaet ");
gleich("Trennung mit Leerzeichen und eingerückter Zeile", suchtext("Kapa- \n  zität"), " kapazitaet ");
gleich("Weiche Trennung mitten in der Zeile", suchtext("Kapa\u00ADzität"), " kapazitaet ");
gleich("Ergänzungsstrich bleibt", suchtext("Besucher-\nund Parkzahlen"), " besucher und parkzahlen ");
gleich("Wort, das nur mit und beginnt, wird verbunden", suchtext("Ge-\nundheit"), " geundheit ");
gleich("Danach groß: Bindestrich", suchtext("Revenue-\nManagement"), " revenue management ");
gleich("Gedankenstrich am Zeilenende trennt kein Wort", suchtext("Parks -\nauch"), " parks auch ");
gleich("Leerer Text", suchtext(""), " ");
gleich("Kein Text", suchtext(null), " ");
gleich("Zu jedem Zeichen gibt es eine Stelle", (() => {
  const { such, von, bis } = regeln.suchtextMitStellen("Größe: Kapa-\nzität ﬁn 😀 x");
  return [such.length === von.length, such.length === bis.length];
})(), [true, true]);


/* --- Eingabe -------------------------------------------------------------- */

gleich("Ein Wort", sucheVerstehen("Auslastung"), { teile: ["auslastung"], stelle: null });
gleich("Mehrere Wörter auch als Wortfolge", sucheVerstehen("optimale Auslastung"), { teile: ["optimale", "auslastung"], stelle: "optimale auslastung" });
gleich("Kurze Wörter nur als ganzes Wort", sucheVerstehen("KI Kino"), { teile: [" ki ", "kino"], stelle: "ki kino" });
gleich("Anführungszeichen", sucheVerstehen("„optimale Auslastung“ Park"), { teile: ["optimale auslastung", "park"], stelle: null });
gleich("Offenes Anführungszeichen stört nicht", sucheVerstehen("„optimale"), { teile: ["optimale"], stelle: null });
gleich("Doppelte Wörter einmal", sucheVerstehen("Park Park").teile, ["park"]);
gleich("Leer", sucheVerstehen("  "), null);
gleich("Nur Zeichen", sucheVerstehen("%_"), null);
gleich("Ein Buchstabe ist zu wenig", sucheVerstehen("a"), null);
gleich("Kein Text als Eingabe", sucheVerstehen(undefined), null);
gleich("Kopierte Textstelle wird eine Zeile", regeln.zeilenVerbinden("die Kapa-\nzität\nder Parks"), "die Kapazität der Parks");
gleich("Ergänzungsstrich beim Einfügen", regeln.zeilenVerbinden("Besucher-\nund Parkzahlen"), "Besucher- und Parkzahlen");


/* --- Fundstellen ---------------------------------------------------------- */

gleich("ae findet ä", funde("Die Kapazität", "kapazitaet"), ["Kapazität"]);
gleich("ä findet ae", funde("Die Kapazitaet", "Kapazität"), ["Kapazitaet"]);
gleich("Teil eines zusammengesetzten Wortes", funde("Kapazitätsauslastung", "Auslastung"), ["auslastung"]);
gleich("Über die Trennung hinweg", funde("hohe Kapa-\nzität im Park", "Kapazität"), ["Kapa-\nzität"]);
gleich("Kurzes Wort nur für sich", funde("KI im Kino, ki", "KI"), ["KI", "ki"]);
gleich("Kurzes Wort zweimal hintereinander", funde("KI KI", "KI"), ["KI", "KI"]);
gleich("Kurzes Wort am Rand", funde("KI", "KI"), ["KI"]);
gleich("Steht die Wortfolge da, zählt nur sie", funde("Auslastung der Parks. Die Auslastung", "Auslastung der Parks"), ["Auslastung der Parks"]);
gleich("Sonst jedes Wort", funde("Parks mit Auslastung", "Auslastung Parks"), ["Parks", "Auslastung"]);
gleich("Wortfolge über den Zeilenumbruch", funde("eine hohe\nAuslastung", "hohe Auslastung"), ["hohe\nAuslastung"]);
gleich("Überschneidung wird eine Fundstelle", funde("Parkplatz", "park parkplatz"), ["Parkplatz"]);
gleich("Kein Treffer", funde("Park", "Hotel"), []);
gleich("Alle Wörter nötig", [passt("Hotel im Park", "park hotel"), passt("Hotel", "park hotel")], [true, false]);
gleich("Anführungszeichen: genau diese Folge", [passt("hohe Auslastung", "„hohe Auslastung“"), passt("Auslastung, hohe", "„hohe Auslastung“")], [true, false]);


/* --- Ausschnitt ----------------------------------------------------------- */

gleich("Kurzer Text ganz", schnitt("Die Kapa-\nzität im Park", "kapazität"), "Die [Kapazität] im Park");
const lang = "Anfang " + "Fülltext ".repeat(40) + "Auslastung im Freizeitpark " + "Fülltext ".repeat(40) + "Ende";
gleich("Langer Text: Treffer mit Umgebung, an Wortgrenzen", schnitt(lang, "freizeitpark", 60), "… Auslastung im [Freizeitpark] Fülltext Fülltext Fülltext …");
gleich("Zeigt die Stelle mit den meisten Suchwörtern",
  schnitt("Park " + "x ".repeat(200) + "Auslastung im Park", "park auslastung", 60).includes("[Auslastung] im [Park]"), true);
gleich("Ohne Treffer leer", regeln.ausschnitt("Park", sucheVerstehen("Hotel")), []);


/* --- Zuordnung ------------------------------------------------------------ */

const quellen = [
  { id: "a", titel: "Crowding in Freizeitparks: Eine Untersuchung", autoren: [{ nachname: "Müller" }], jahr: 2020 },
  { id: "b", titel: "Warteschlangen und Kapazität", autoren: [{ nachname: "Schmidt" }], jahr: 2018 },
  { id: "c", titel: "Service Management", autoren: [{ nachname: "Müller" }], jahr: 2015 },
];
const vorschlag = (name, seite = "") => (regeln.quelleVorschlagen(name, seite, quellen) || {}).id || null;
gleich("Titel auf der ersten Seite", vorschlag("download (3).pdf", "Zeitschrift\nWarteschlangen und Kapa-\nzität\nvon Schmidt"), "b");
gleich("Haupttitel im Dateinamen", vorschlag("Crowding_in_Freizeitparks.pdf"), "a");
gleich("Autor und Jahr im Dateinamen", vorschlag("mueller-2020.pdf"), "a");
gleich("Autor allein reicht nicht", vorschlag("Müller.pdf"), null);
gleich("Die meisten Titelwörter im Dateinamen", vorschlag("kapazitaet warteschlangen final.pdf"), "b");
gleich("Unbekannte Datei", vorschlag("scan0001.pdf", "Etwas anderes"), null);
gleich("Zwei gleiche Quellen: kein Vorschlag", regeln.quelleVorschlagen("Service Management.pdf", "", [quellen[2], { ...quellen[2], id: "d" }]), null);
gleich("Keine Quellen", regeln.quelleVorschlagen("a.pdf", "", []), null);

gleich("Titel aus der PDF", regeln.titelAusPdf("Crowding in Theme Parks", "x.pdf"), "Crowding in Theme Parks");
gleich("Programmname statt Titel: Dateiname", regeln.titelAusPdf("Microsoft Word - Artikel final", "Crowding_2020.pdf"), "Crowding 2020");
gleich("Kein Titel", regeln.titelAusPdf(null, "a.pdf"), "a");
gleich("Größe", [regeln.groesseText(3565158), regeln.groesseText(20480), regeln.groesseText(10)], ["3,4 MB", "20 KB", "1 KB"]);


/* --- Kopie im Connector ------------------------------------------------- */

const quelltext = lies(WURZEL + "/ba-cockpit/regeln/quellensuche.js").replace(/\((\w+)\) =>/g, "$1 =>");
const connector = lies(WURZEL + "/supabase/functions/ba-mcp/index.ts").replace(/: any(\[\])?/g, "").replace(/\((\w+)\) =>/g, "$1 =>");
gleich("Connector sucht mit denselben Regeln",
  [["const KURZES_WORT", "/* -----"], ["const UMLAUT_ERSATZ", "/* Kommen alle Teile"], ["function fundstellen", "/* -----"]].map(function (grenzen) {
    const beginn = quelltext.indexOf(grenzen[0]);
    const teil = quelltext.slice(beginn, quelltext.indexOf(grenzen[1], beginn)).trim();
    return beginn > 0 && teil.length > 20 && connector.includes(teil);
  }), [true, true, true]);

/* Eine Worttrennung direkt vor dem Treffer, aus dem Test des Connectors. */
gleich("Ausschnitt: Trennung vor dem Treffer fällt weg",
  regeln.ausschnitt("Die Kapazitäts-\nauslastung steigt.", regeln.sucheVerstehen("Auslastung")).map(function (teil) { return teil.text; }).join(""), "Die Kapazitätsauslastung steigt.");


ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Quellensuche: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Quellensuche: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
