/* =========================================================================
   Prüft die Regeln der Word-Anbindung (ba-cockpit/regeln/word.js): Seiten,
   Länge der Kapitel und Abgleich mit der Gliederung.

   Läuft auf dem Mac wie die anderen Tests:
       osascript -l JavaScript tests/test_ba_word_regeln.js
   und ebenso mit Node:
       node tests/test_ba_word_regeln.js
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
  let eigenerPfad = argumente.find(function (wert) { return /test_ba_word_regeln\.js$/.test(wert); });
  if (!eigenerPfad) throw new Error("Eigener Pfad nicht in der Aufrufzeile gefunden");
  if (eigenerPfad.charAt(0) !== "/") {
    eigenerPfad = $.NSFileManager.defaultManager.currentDirectoryPath.js + "/" + eigenerPfad;
  }
  return $(eigenerPfad).stringByStandardizingPath
    .stringByDeletingLastPathComponent.stringByDeletingLastPathComponent.js;
})();

const regeln = eval(
  ["vorgaben_hwr", "seiten", "schreiben", "word"].map(function (name) { return lies(WURZEL + "/ba-cockpit/regeln/" + name + ".js"); }).join("\n") +
  "\n({ wordSeiten, wordSeitenGenau, wordKapitel, wordKapitelText, wordAbgleich, wordAdressePruefen, wordStartlink, gliederungBaum, gliederungSeiten })",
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


/* --- Bausteine für die Beispiele ------------------------------------------ */

const text = inhalt => ({ art: "text", text: inhalt });
const SEITE = { art: "seite" };
const UMBRUCH = { art: "seitenumbruch" };
const absatz = (...teile) => ({ art: "absatz", id: null, ebene: null, vorlage: "text", teile: teile.map(teil => typeof teil === "string" ? text(teil) : teil) });
const kopf = (ebene, titel, id, ...davor) => ({ art: "absatz", id: id || null, ebene, vorlage: "ueberschrift", teile: [...davor, text(titel)] });
/* Ein Absatz, der zusammen mit seinem Abstand genau "platz" Zeichen braucht. */
const voll = platz => absatz("x".repeat(platz - 40));
const kapitelAus = (bloecke, gesamt = null) => regeln.wordKapitel(regeln.wordSeiten(bloecke), gesamt, regeln.wordSeitenGenau(bloecke));
const kurz = kapitel => kapitel.map(k => `${k.nummer || "-"} ${k.titel} ${k.seiten}`);


/* --- Seiten --------------------------------------------------------------- */

const verteilt = bloecke => regeln.wordSeiten(bloecke).map(seite => seite.map(block => block.art === "tabelle" ? "T" + block.zeilen.length : block.teile.map(teil => teil.text).join("") + (block.fortsetzung ? "+" : "")));

gleich("Leere Datei", verteilt([]), [[]]);
gleich("Marke vor dem Text: ganzer Absatz auf der neuen Seite", verteilt([absatz("a"), absatz(SEITE, "b")]), [["a"], ["b"]]);
gleich("Marke im Absatz teilt ihn", verteilt([absatz("a", SEITE, "b")]), [["a"], ["b+"]]);
gleich("Umbruch von Hand und Marke zählen einmal", verteilt([absatz("a", UMBRUCH), absatz(SEITE, "b")]).length, 2);
gleich("Ohne Marken gilt der Umbruch von Hand", verteilt([absatz("a", UMBRUCH), absatz("b")]), [["a"], ["b"]]);
gleich("Ohne Marken: Vorlage mit Seitenumbruch davor", verteilt([absatz("a"), { ...absatz("b"), neueSeite: true }]), [["a"], ["b"]]);
gleich("Leere Absätze bleiben als Abstand", verteilt([absatz("a"), absatz(), absatz("b")]), [["a", "", "b"]]);
const zelle = (...bloecke) => ({ bloecke });
gleich("Tabelle über zwei Seiten: Marke in jeder Zelle zählt einmal",
  verteilt([{ art: "tabelle", zeilen: [[zelle(absatz("1")), zelle(absatz("2"))], [zelle(absatz(SEITE, "3")), zelle(absatz(SEITE, "4"))]] }, absatz("danach")]),
  [["T1"], ["T1", "danach"]]);


/* --- Kapitel -------------------------------------------------------------- */

gleich("Ohne Überschriften keine Kapitel", kapitelAus([absatz("a")], 1), []);
gleich("Leere Datei hat keine Kapitel", kapitelAus([]), []);

const arbeit = [
  absatz("Deckblatt"),
  kopf(0, "Inhaltsverzeichnis", "V1", SEITE), absatz("1 Einleitung 1"),
  kopf(0, "1 Einleitung", "A1", SEITE), voll(960),                    // Seite 3 und 4
  absatz(SEITE, "x".repeat(960)),
  kopf(0, "Theorie", "A2", SEITE), kopf(1, "Crowding", "A3"), voll(960), // Seite 5
  absatz(SEITE, "x".repeat(948)),                                       // Seite 6: gut halb Crowding
  kopf(1, "Yield", "A4"), voll(949),
  kopf(0, "Literaturverzeichnis", "V2", SEITE), voll(900),
  kopf(0, "Anhang", "V3", SEITE), kopf(1, "Fragebogen", "V4"), voll(900),
];
gleich("Seitenlängen, Verzeichnisse ohne Nummer", kurz(kapitelAus(arbeit)), [
  "- Inhaltsverzeichnis 1", "1 Einleitung 2", "2 Theorie 2", "2.1 Crowding 1.5", "2.2 Yield 0.5",
  "- Literaturverzeichnis 1", "- Anhang 1", "- Fragebogen 1",
]);
gleich("Unterpunkte des Anhangs gehören nicht zum Haupttext", kapitelAus(arbeit).filter(k => k.haupttext).length, 4);
gleich("Seitenzahl aus Word gewinnt gegen die Marken", kapitelAus(arbeit, 16)[1].seiten, 4);
gleich("Kurzes Kapitel vor neuer Seite zählt als ganze Seite",
  kurz(kapitelAus([kopf(0, "Eins"), absatz("kurz"), kopf(0, "Zwei", "B", SEITE), voll(900)])), ["1 Eins 1", "2 Zwei 1"]);

const ohneMarken = [kopf(0, "Eins"), voll(954), kopf(0, "Zwei"), voll(954)];
gleich("Ohne Marken: nach Textmenge geschätzt", kurz(kapitelAus(ohneMarken, 10)), ["1 Eins 5", "2 Zwei 5"]);
gleich("Ohne Marken und ohne Seitenzahl: Länge unbekannt", kapitelAus(ohneMarken).map(k => k.seiten), [null, null]);
gleich("Übersprungene Ebene", kapitelAus([kopf(0, "Eins"), kopf(2, "Tief"), absatz("a")], 1).map(k => [k.nummer, k.ebene]), [["1", 0], ["1.1", 1]]);
gleich("Zahl im Titel bleibt, getippte Nummer fällt weg",
  kapitelAus([kopf(0, "7 Thesen"), kopf(0, "2. Methode"), kopf(1, "2.1 Vorgehen")], 1).map(k => k.titel), ["7 Thesen", "Methode", "Vorgehen"]);
gleich("Leere Überschrift zählt nicht", kapitelAus([kopf(0, " "), kopf(0, "Eins")], 1).map(k => k.titel), ["Eins"]);
gleich("Literaturüberblick ist ein Kapitel", kapitelAus([kopf(0, "Literaturüberblick"), kopf(0, "Quellen")], 1).map(k => k.haupttext), [true, false]);


/* --- Text für den Stilcheck ------------------------------------------------ */

const lesetext = regeln.wordSeiten([
  kopf(0, "Eins"), absatz("Vor", SEITE, "satz."), { ...absatz("Abbildung 1"), vorlage: "beschriftung" },
  kopf(1, "Unter"), absatz("Unten."), kopf(0, "Zwei"), absatz("Ende."),
]);
gleich("Text mit Unterpunkten, Seitenwechsel im Absatz stört nicht", regeln.wordKapitelText(lesetext, 0), "Vorsatz.\nUnten.");
gleich("Nur der Unterpunkt", regeln.wordKapitelText(lesetext, 1), "Unten.");
gleich("Unbekannte Stelle", regeln.wordKapitelText(lesetext, 9), "");


/* --- Abgleich -------------------------------------------------------------- */

let naechste = 0;
const kennung = () => "neu" + (++naechste);
const punkt = (id, parent_id, position, titel, mehr) => Object.assign(
  { id, parent_id, position, titel, soll_seiten: null, ist_seiten: 0, status: "offen", rolle: "normal", word_id: null }, mehr);
const wort = kapitelAus(arbeit);
const anwenden = (punkte, abgleich) => {
  const zeilen = new Map(punkte.map(p => [p.id, p]));
  for (const zeile of abgleich.zeilen) zeilen.set(zeile.id, zeile);
  return [...zeilen.values()];
};
const gliederung = punkte => regeln.gliederungBaum(punkte).map(z => `${z.nummer} ${z.punkt.titel}`);

const erster = regeln.wordAbgleich(wort, [], kennung);
gleich("Leere Gliederung: alles neu, ohne Verzeichnisse", erster.neu, ["Einleitung", "Theorie", "Crowding", "Yield"]);
const stand = anwenden([], erster);
gleich("Gliederung wie in Word", gliederung(stand), ["1 Einleitung", "2 Theorie", "2.1 Crowding", "2.2 Yield"]);
gleich("Einleitung bekommt ihre Rolle", stand.map(p => p.rolle), ["einleitung", "normal", "normal", "normal"]);
gleich("Ist-Seiten: Summe stimmt, nichts weicht ab",
  [regeln.gliederungSeiten(stand, "ist_seiten").summe, [...regeln.gliederungSeiten(stand, "ist_seiten").jePunkt.values()].some(p => p.weichtAb)], [4, false]);
gleich("Zweites Mal: keine Änderung", regeln.wordAbgleich(wort, stand, kennung).zeilen, []);
gleich("Zahlen als Text sind keine Änderung",
  regeln.wordAbgleich(wort, stand.map(p => ({ ...p, ist_seiten: String(p.ist_seiten) + ".0".slice(String(p.ist_seiten).includes(".") ? 2 : 0) })), kennung).zeilen, []);

const umbenannt = wort.map(k => k.id === "A3" ? { ...k, titel: "Gedränge" } : k);
const nachUmbenennen = regeln.wordAbgleich(umbenannt, stand.map(p => p.titel === "Crowding" ? { ...p, soll_seiten: 6, status: "entwurf" } : p), kennung);
gleich("Umbenannt: dasselbe Kapitel, Soll und Status bleiben",
  nachUmbenennen.zeilen.map(z => [z.id === stand[2].id, z.titel, z.soll_seiten, z.status]), [[true, "Gedränge", 6, "entwurf"]]);

const vonHand = [punkt("h1", null, 1, "Methodik", { soll_seiten: 5, ist_seiten: 3 }), punkt("h2", null, 2, "  crowding ", { soll_seiten: 6 })];
const gemischt = regeln.wordAbgleich(wort, vonHand, kennung);
const danach = anwenden(vonHand, gemischt);
gleich("Von Hand angelegt: über den Titel erkannt", danach.find(p => p.id === "h2").word_id, "A3");
gleich("Nicht in Word: bleibt, steht hinten, behält seine Seiten",
  [gemischt.fehlt.map(p => p.titel), gliederung(danach), danach.find(p => p.id === "h1").ist_seiten],
  [["Methodik"], ["1 Einleitung", "2 Theorie", "2.1 Crowding", "2.2 Yield", "3 Methodik"], 3]);

const ohneYield = regeln.wordAbgleich(wort.filter(k => k.id !== "A4"), stand, kennung);
gleich("In Word gelöscht: keine Seiten mehr, Eintrag bleibt",
  [ohneYield.fehlt.map(p => p.titel), ohneYield.zeilen.filter(z => z.titel === "Yield").map(z => z.ist_seiten)], [["Yield"], [0]]);
gleich("Ohne Kennung aus Word: gleicher Titel in zwei Kapiteln bleibt getrennt",
  (() => {
    const doppelt = [kopf(0, "A"), kopf(1, "Fazit"), kopf(1, "x"), kopf(0, "B"), kopf(1, "Fazit"), kopf(1, "y")];
    const eins = anwenden([], regeln.wordAbgleich(kapitelAus(doppelt, 1), [], kennung));
    return [eins.length, regeln.wordAbgleich(kapitelAus(doppelt, 1), eins, kennung).zeilen.length];
  })(), [6, 0]);
gleich("Länge unbekannt: eingetragene Ist-Seiten bleiben",
  regeln.wordAbgleich(kapitelAus(ohneMarken), [punkt("e", null, 1, "Eins", { ist_seiten: 4 })], kennung).zeilen.find(z => z.id === "e"), undefined);


/* --- In Word öffnen ----------------------------------------------------- */

const adresse = function (eingabe) { return regeln.wordAdressePruefen(eingabe).adresse; };
const abgelehnt = function (eingabe) { return regeln.wordAdressePruefen(eingabe).fehler.slice(0, 20); };
gleich("Pfad aus Word, Leerzeichen und Umlaute", adresse(" https://d.docs.live.net/abc123/Uni/Meine Übung.docx \n"), "https://d.docs.live.net/abc123/Uni/Meine%20%C3%9Cbung.docx");
gleich("OneDrive der Hochschule, ohne ?web=1", adresse("https://hwr-my.sharepoint.com/personal/x/Documents/BA.docx?web=1"), "https://hwr-my.sharepoint.com/personal/x/Documents/BA.docx");
gleich("Anführungszeichen fallen weg", adresse('"https://d.docs.live.net/a/BA.docx"'), "https://d.docs.live.net/a/BA.docx");
gleich("Trennzeichen kann den Link nicht verändern", adresse("https://a.de/x|y.docx"), "https://a.de/x%7Cy.docx");
gleich("Pfad auf dem PC", abgelehnt('"C:\\Users\\f\\OneDrive\\BA.docx"'), "Das ist ein Pfad auf");
gleich("Pfad im Netzwerk", abgelehnt("\\\\server\\BA.docx"), "Das ist ein Pfad auf");
gleich("Freigabelink", abgelehnt("https://1drv.ms/w/s!abc"), "Das ist ein Freigabe");
gleich("Unverschlüsselt", abgelehnt("http://a.de/BA.docx"), "Die Adresse muss mit");
gleich("Skript statt Adresse", abgelehnt("javascript:alert(1)//.docx"), "Die Adresse muss mit");
gleich("Leer und Unsinn", [abgelehnt(""), abgelehnt("BA")], ["Das ist keine Adress", "Das ist keine Adress"]);
gleich("Link startet Word zum Bearbeiten", regeln.wordStartlink("https://a.de/BA.docx"), "ms-word:ofe|u|https://a.de/BA.docx");


ausgabe.push(fehlschlaege === 0
  ? "BA-Cockpit Word: alle " + geprueft + " Prüfungen bestanden"
  : "BA-Cockpit Word: " + fehlschlaege + " von " + geprueft + " Prüfungen fehlgeschlagen");

if (LAEUFT_IN_NODE) {
  console.log(ausgabe.join("\n"));
  process.exit(fehlschlaege === 0 ? 0 : 1);
} else {
  if (fehlschlaege) throw new Error(ausgabe.join("\n"));
  ausgabe.join("\n");
}
