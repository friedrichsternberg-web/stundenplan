/* =========================================================================
   Stundenplan-Dashboard – Logik

   Die Daten stehen in daten/plan.js und liegen beim Start dieser Datei
   bereits als Variable STUNDENPLAN bereit. Geschrieben werden sie von
   abgleich.py – diese Datei hier liest sie nur und zeigt sie an.

   Abschnitte:
     1. Hilfsmittel für Datum und Zeit
     2. Der Fächerfilter
     3. "Als Nächstes"
     4. Wochenansicht
     5. Änderungen
     6. Geräteabgleich
     7. Start
   ========================================================================= */

/* Notbehelf, falls sync.js nicht geladen werden konnte.

   Ohne ihn stünde die ganze App still: notizenSpeichern() ruft
   Abgleich.anstossen() auf, und ein Fehler dort risse alles mit. So bleibt
   im schlimmsten Fall der Abgleich aus – Plan, Notizen und Aufgaben
   funktionieren weiter wie vorher, nur eben lokal. */
if (typeof Abgleich === "undefined") {
  var Abgleich = {
    jetzt: () => Date.now(),
    anstossen: () => {},
    sofort: () => Promise.resolve(),
    einrichten: () => {},
    code: () => "",
    codeSetzen: () => false,
    codeLoeschen: () => {},
    codeErzeugen: () => "",
    codeLesbar: wert => wert,
    codeNormalisieren: wert => String(wert || ""),
    auskunft: () => ({ stand: "fehler", text: "sync.js fehlt" }),
  };
}

/* Ebenso für melden.js. Ohne Benachrichtigungen lässt sich leben, ohne
   Stundenplan nicht. */
if (typeof Melden === "undefined") {
  var Melden = {
    unterstuetzt: () => false,
    hindernis: () => "melden.js fehlt",
    erlaubnis: () => "nicht-moeglich",
    einschalten: () => Promise.resolve({ erfolg: false, meldung: "melden.js fehlt" }),
    ausschalten: () => Promise.resolve({ erfolg: false, meldung: "melden.js fehlt" }),
    angemeldet: () => Promise.resolve(false),
    anzahlGeraete: () => Promise.resolve(0),
  };
}

const WOCHENTAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch",
                    "Donnerstag", "Freitag", "Samstag"];

/* Welche Fassung dieser Datei gerade läuft.

   Beim Veröffentlichen ersetzt die GitHub-Automatik das Wort "entwicklung"
   durch die Kennung des Commits. Öffnest du index.html per Doppelklick,
   bleibt es stehen – dort gibt es keinen Zwischenspeicher, der stören
   könnte, und die Selbstprüfung unten macht dann nichts.

   Wozu das gut ist, steht bei aufNeueFassungPruefen(). */
const GEBAUTE_VERSION = "entwicklung";

/* Die Wahlpflichtfächer, die du NICHT belegst. Sie sind von Anfang an
   ausgeblendet, ohne dass du erst durch den Filter klicken musst.

   Die Liste steht bewusst NICHT hier, sondern in abgleich.py und kommt über
   daten/plan.js herein. Grund: dieselbe Liste bestimmt auch, worüber du
   benachrichtigt wirst. Stünde sie an zwei Stellen, würden die beiden früher
   oder später auseinanderlaufen – und du bekämst Mitteilungen für Fächer,
   die das Dashboard gar nicht anzeigt. Ändern also in abgleich.py.

   Der Wert wird erst in starten() gesetzt, weil die Daten zu diesem
   Zeitpunkt noch gar nicht geladen sind – siehe datenLaden() ganz unten. */
let NICHT_BELEGTE_FAECHER = [];

/* Kursgruppen, die du nicht besuchst – erkennbar am Dozentenfeld, etwa
   "TM+HD" beim Modul Management. Diese feste Liste kommt aus abgleich.py
   über daten/plan.js herein. Im Fächerfilter stünden parallele Gruppen als
   ein einziger Eintrag, weil sie gleich heißen; gewählt wird deshalb seit
   18.12.2026 eigens unter ⚙ → Fächer → „Deine Gruppe“ (gruppenWahl unten). */
let NICHT_BELEGTE_GRUPPEN = [];

/* Deine Gruppe bei Modulen, die parallel laufen, gewählt in ⚙ → Fächer.
   Anders als NICHT_BELEGTE_GRUPPEN ein abgeglichener Eintrag: er gilt auf
   allen Geräten und auch auf dem Server (Kalender-Abo, Abendübersicht,
   Meldungen bei Planänderungen, Claude). Siehe Kopf von gruppen.js.
   wahl: { "<Modultitel>": "Gruppe 1" }, leer heißt: alle Gruppen. */
const SPEICHER_GRUPPEN = "stundenplan.gruppen";
let gruppenWahl = { wahl: {}, geaendert: 0 };

function gruppenLaden() {
  try {
    const roh = JSON.parse(localStorage.getItem(SPEICHER_GRUPPEN) || "null");
    if (roh && typeof roh === "object" && typeof roh.wahl === "string") {
      return { wahl: Kursgruppen.wahlLesen(roh), geaendert: Number(roh.geaendert) || 0 };
    }
  } catch (fehler) { /* dann ohne Wahl */ }
  return { wahl: {}, geaendert: 0 };
}

function gruppenSpeichern() {
  try {
    localStorage.setItem(SPEICHER_GRUPPEN, JSON.stringify({
      wahl: Kursgruppen.wahlText(gruppenWahl.wahl), geaendert: gruppenWahl.geaendert }));
  } catch (fehler) { /* dann gilt es bis zum Neuladen */ }
}

/* titel: das Modul, gruppe: "Gruppe 1" usw., oder "" für alle Gruppen. */
function gruppeSetzen(titel, gruppe) {
  const wahl = Object.assign({}, gruppenWahl.wahl);
  if (gruppe) wahl[titel] = gruppe;
  else delete wahl[titel];
  gruppenWahl = { wahl: wahl, geaendert: Abgleich.jetzt() };
  gruppenSpeichern();
  Abgleich.anstossen();
}

/* Unter diesem Schlüssel merkt sich der Browser deine Auswahl.

   Die Zahl am Ende ist eine Versionsnummer. Sie steht dort, weil in deinem
   Browser vom ersten Ausprobieren schon eine Auswahl gespeichert ist - die
   würde die Voreinstellung oben überstimmen. Mit einer neuen Nummer fängt
   der Filter einmalig frisch an. Wenn wir NICHT_BELEGTE_FAECHER später
   ändern und das sofort greifen soll, zählen wir die Zahl einfach hoch. */
const SPEICHER_FILTER = "stundenplan.abgewaehlteFaecher.3";

// Und unter diesem, welche Änderung du zuletzt gesehen hast. Damit kann das
// Dashboard oben einen Hinweis zeigen, wenn seitdem etwas dazugekommen ist.
const SPEICHER_GESEHEN = "stundenplan.zuletztGesehen";

/* Einzeln abgehakte Änderungen, als Liste von Schlüsseln – siehe
   aenderungSchluessel(). Ergänzt SPEICHER_GESEHEN: der sagt "alles bis
   hier ist erledigt", diese Liste "genau diese eine auch". */
const SPEICHER_ABGEHAKT = "stundenplan.aenderungenAbgehakt";

// Und unter diesem, welche der beiden Ansichten du zuletzt benutzt hast.
const SPEICHER_ANSICHT = "stundenplan.ansicht";

// Welcher Bereich zuletzt offen war.
const SPEICHER_SEITE = "stundenplan.seite";

/* Deine eigenen Notizen zu einzelnen Terminen.

   Sie liegen im Browser, nicht in der Kalenderdatei: der Stundenplan kommt
   von der HWR und wird bei jedem Abgleich überschrieben. Eine Notiz darin
   wäre beim nächsten Lauf weg.

   Gespeichert wird nach der Termin-Kennung (z. B. "sked.de1200291"), nicht
   nach Datum und Uhrzeit. Dadurch bleibt die Notiz am Termin kleben, auch
   wenn der Raum wechselt oder die Vorlesung verschoben wird. */
const SPEICHER_NOTIZEN = "stundenplan.notizen";

/* Aufgaben, die zu keiner Vorlesung gehören – "Bibliotheksbuch zurückgeben",
   "Hausarbeit drucken".

   Sie brauchen einen eigenen Speicher und nicht bloß einen weiteren Eintrag
   bei den Notizen: eine Notiz gehört zu genau einem Termin, an einem Tag
   können aber beliebig viele freie Aufgaben liegen. Deshalb ist das hier
   eine Liste und keine Zuordnung.

   ACHTUNG BEIM LESEN: in der Oberfläche heißt das Ding seit dem 22.09.2026
   "To-do", im Code weiter "Aufgabe". Das ist kein Versehen und auch keine
   Nachlässigkeit – es umzubenennen hieße, das Feld "art": "aufgabe" in der
   Ablage mitzuändern, und das steht dort auf jedem Gerät und in jeder
   Sicherung. Ein Umbenennen im Code wäre eine Stunde Arbeit und ein Risiko
   ohne Gegenwert. Also: Aufgabe im Code, To-do auf dem Bildschirm. */
const SPEICHER_AUFGABEN = "stundenplan.aufgaben";

/* Was du gelöscht hast, und wann.

   Für ein einzelnes Gerät wäre das überflüssig – gelöscht ist gelöscht. Beim
   Abgleich mehrerer Geräte aber ist "hier steht nichts" mehrdeutig: hat das
   Handy die Aufgabe gelöscht, oder kennt es sie einfach noch nicht? Ohne
   Antwort darauf käme jede gelöschte Aufgabe beim nächsten Abgleich vom
   anderen Gerät zurück.

   Ein Grabstein beantwortet das: "diese Kennung wurde am … gelöscht". Er
   gewinnt gegen jede ältere Fassung und verliert gegen jede neuere – falls
   du dieselbe Notiz anderswo gerade neu geschrieben hast. Ausführlicher
   steht das in sync.js. */
const SPEICHER_GRABSTEINE = "stundenplan.grabsteine";

/* Deine eigenen Termine – alles, was nicht von der HWR kommt.

   Zahnarzt, Geburtstag, Zugfahrt, Schicht. Sie liegen bewusst in einem
   eigenen Speicher und nicht bei den Aufgaben: eine Aufgabe hat nur einen
   Tag, ein Termin hat Anfang und Ende. Der Unterschied zieht sich durch
   die ganze Anzeige – Aufgaben stehen in der Ganztagszeile, Termine im
   Stundenraster.

   Die Kennung fängt mit "termin-" an. Nicht mit "eigen-", obwohl das
   naheliegend wäre: an "eigen-" erkennt der Abgleich seit Monaten eine
   freie AUFGABE. Ein Termin mit dieser Vorsilbe würde beim Einlesen zur
   Aufgabe gemacht, und Anfang und Ende wären weg. */
const SPEICHER_TERMINE = "stundenplan.eigeneTermine";

/* Freie Notizen – das Notizbuch.

   Nicht zu verwechseln mit SPEICHER_NOTIZEN weiter oben. Der Unterschied
   ist der Aufhänger:

   - Eine NOTIZ (oben) hängt an genau einem Termin. Sie hat keinen eigenen
     Platz, sie steht immer beim Termin.
   - Ein ZETTEL (hier) steht für sich. Er hat einen Text, so lang man will,
     und kann auf beliebig viele Termine, Module und andere Zettel
     verweisen – oder auf gar nichts.

   "Zettel" heißt er im Code, damit beim Lesen sofort klar ist, welche der
   beiden Sorten gemeint ist. In der Oberfläche steht "Notiz", weil das
   das Wort ist, das man benutzt.

   Form: [{ id, text, verweise: ["termin:sked.de…", "fach:…", "zettel:…"],
            wichtig, geaendert }] */
const SPEICHER_ZETTEL = "stundenplan.zettel";

/* Hell, dunkel oder wie das Betriebssystem es will. Der Wert wird auch vom
   kurzen Skript im Kopf der index.html gelesen – wenn du den Namen hier
   änderst, muss er dort mitgeändert werden. */
const SPEICHER_THEMA = "stundenplan.thema";

/* Einmalige Sicherung vor dem Umbau zum Planer.

   Beim Umstieg auf eigene Termine ändert sich die Form der gespeicherten
   Daten. Geht dabei etwas schief, liegt unter diesem Schlüssel noch der
   Stand von vorher – unangetastet, in der Fassung, die die alte App
   geschrieben hat. */
const SPEICHER_SICHERUNG = "stundenplan.sicherung.vorPlaner";

// Welche Woche gerade angezeigt wird, als Montag dieser Woche.
let angezeigterMontag = montagDerWoche(new Date());

// "liste", "kalender" (die Woche als Raster) oder "monat".
let ansicht = "liste";

/* Welcher Monat in der Monatsansicht steht, als sein Erster. Ein eigener
   Wert neben angezeigterMontag, weil Blättern dort einen Monat weit geht
   und nicht eine Woche. Beim Umschalten der Ansicht werden die beiden
   aufeinander abgestimmt, siehe ansichtSetzen(). */
let angezeigterMonat = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

/* Für welche Woche die vergangenen Tage in der Liste aufgeklappt sind,
   als Montag ("2026-09-21"). Leer heißt: zugeklappt.

   Die Woche statt eines einfachen Ja/Nein, damit das Aufklappen nicht in
   die nächste Woche mitwandert: wer diese Woche zurückschaut und dann
   eine Woche weiterblättert, will dort nicht plötzlich alles offen sehen.
   Nicht gespeichert – beim nächsten Öffnen steht wieder heute oben. */
let vergangeneOffenFuer = "";

// Welcher Bereich gerade offen ist: "start", "plan", "training", "zettel"
// oder "todos". Die Änderungen sind kein Bereich mehr, sondern ein Fenster
// aus den Einstellungen heraus.
let seite = "start";

// Das Notizbuch. Siehe SPEICHER_ZETTEL.
let zettel = [];

/* Welcher Zettel gerade im Bearbeitungsfenster liegt, als Kennung. Leer
   heißt: das Fenster ist zu. */
let offenerZettel = "";

// Suchwort im Notizbuch. Nicht gespeichert – eine Suche gilt für den Moment.
let zettelSuche = "";

/* Zeigt der Notizbereich gerade nur die Notizen zu einer Sache? Dann steht
   hier deren Verweis, etwa "fach:34 - Schlüsselkompetenzen V". Leer heißt:
   alle Notizen. Ebenfalls nicht gespeichert. */
let zettelFilter = "";

// "auto", "hell" oder "dunkel".
let thema = "auto";

/* Ob die Notiz-Knöpfe im Plan sichtbar sind.

   Bewusst NICHT gespeichert: der Bearbeiten-Modus ist etwas, das man für
   einen Moment einschaltet, nicht ein Zustand, in dem die App startet. */
let bearbeitenModus = false;

// Deine Notizen, als { "sked.de1200291": { text: "...", erledigt: false } }
let notizen = {};

// Freie Aufgaben: [{ id, text, datum: "2026-08-11", erledigt: false }, ...]
let aufgaben = [];

// Gelöschtes: { "eigen-1756…": 1756312800000 } – Kennung und Zeitpunkt.
let grabsteine = {};

/* Eigene Termine: [{ id, titel, start, ende, ganztags, ort, notiz,
   wichtig, geaendert }, …] – start und ende wie im HWR-Plan als
   "2026-09-25T14:00". */
let eigeneTermine = [];

/* Einträge aus der Ablage, deren Art diese Fassung der App nicht kennt.

   Sie werden unverändert durchgereicht statt weggeworfen. Der Grund ist
   eine Falle, in die dieser Abgleich sonst getappt wäre: schreibt eine
   neuere Fassung eine neue Art von Eintrag, und ein Gerät mit einer
   älteren Fassung gleicht ab, würde die alte Fassung sie nicht verstehen,
   beim Zurückschreiben weglassen – und damit auf allen Geräten löschen.

   Was hier durchgereicht wird, überlebt das. */
let unbekannteEintraege = {};

/* Ob das Fach "Erledigt" im To-do-Bereich aufgeklappt ist.

   Nicht gespeichert, wie der Bearbeiten-Modus: beim Start soll es zu sein.
   Innerhalb einer Sitzung muss es sich das aber merken, sonst klappte es
   bei jedem Abhaken wieder zu – der Bereich wird ja neu gezeichnet. */
let erledigteOffen = false;

// Die Kennung des Termins, dessen Notiz gerade bearbeitet wird – oder null.
// Solange etwas offen ist, wird die Woche nicht neu gezeichnet, sonst wäre
// das Getippte weg.
let offeneNotiz = null;

// Die Fächer, die du abgewählt hast. Wird in starten() gefüllt, sobald die
// Voreinstellung aus den Daten bekannt ist.
let abgewaehlteFaecher = new Set();


/* -------------------------------------------------------------------------
   1. Hilfsmittel für Datum und Zeit
   ------------------------------------------------------------------------- */

/* Die Zeitangaben im Plan sehen aus wie "2026-08-10T08:00". Diese Funktion
   baut daraus ein echtes Datum. Wichtig: wir zerlegen die Zeichenkette von
   Hand, statt sie an new Date() zu übergeben. Browser behandeln solche
   Angaben nämlich unterschiedlich – mal als Ortszeit, mal als UTC. Von Hand
   ist es immer Ortszeit, und genau das ist gemeint. */
function alsDatum(zeitangabe) {
  const jahr   = Number(zeitangabe.slice(0, 4));
  const monat  = Number(zeitangabe.slice(5, 7));
  const tag    = Number(zeitangabe.slice(8, 10));
  const stunde = Number(zeitangabe.slice(11, 13));
  const minute = Number(zeitangabe.slice(14, 16));
  return new Date(jahr, monat - 1, tag, stunde, minute);
}

/* Gibt den Tagesteil zurück, also "2026-08-10". Zwei Termine am selben Tag
   haben denselben Schlüssel – so lassen sie sich gruppieren. */
function tagesSchluessel(datumOderText) {
  if (typeof datumOderText === "string") return datumOderText.slice(0, 10);
  const jahr  = datumOderText.getFullYear();
  const monat = String(datumOderText.getMonth() + 1).padStart(2, "0");
  const tag   = String(datumOderText.getDate()).padStart(2, "0");
  return jahr + "-" + monat + "-" + tag;
}

function uhrzeit(zeitangabe) {
  return zeitangabe.slice(11, 16);
}

/* Sucht den Montag der Woche, in der ein Datum liegt. getDay() liefert 0 für
   Sonntag, deshalb der Sonderfall: bei Sonntag müssen wir sechs Tage zurück,
   nicht einen nach vorn. */
function montagDerWoche(datum) {
  const ergebnis = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate());
  const wochentag = ergebnis.getDay();
  const abstand = wochentag === 0 ? -6 : 1 - wochentag;
  ergebnis.setDate(ergebnis.getDate() + abstand);
  return ergebnis;
}

function tageDazu(datum, anzahl) {
  const ergebnis = new Date(datum.getTime());
  ergebnis.setDate(ergebnis.getDate() + anzahl);
  return ergebnis;
}

function datumKurz(datum) {
  return String(datum.getDate()).padStart(2, "0") + "."
       + String(datum.getMonth() + 1).padStart(2, "0") + ".";
}

/* Formatiert einen reinen Tag ("2026-08-11") als "Di 11.08.2026" – für
   freie Aufgaben, die keine Uhrzeit haben. Heute und morgen werden benannt,
   das liest sich schneller als ein Datum. */
function tagLesbar(tagesschluessel) {
  const heute = tagesSchluessel(new Date());
  if (tagesschluessel === heute) return "Heute";
  if (tagesschluessel === tagesSchluessel(tageDazu(new Date(), 1))) return "Morgen";

  const datum = alsDatum(tagesschluessel + "T00:00");
  return WOCHENTAGE[datum.getDay()].slice(0, 2) + " "
       + datumKurz(datum) + datum.getFullYear();
}

/* Formatiert eine Zeitangabe aus dem Plan als "Mo 10.08., 08:00". */
function zeitpunktLesbar(zeitangabe) {
  const datum = alsDatum(zeitangabe);
  return WOCHENTAGE[datum.getDay()].slice(0, 2) + " "
       + datumKurz(datum) + ", " + uhrzeit(zeitangabe);
}

/* Setzt Text sicher in die Seite. Wir bauen HTML als Zeichenkette zusammen,
   und Fächernamen kommen von einem fremden Server – ohne diese Absicherung
   könnte ein Sonderzeichen im Namen das Seitengerüst zerlegen. */
function sicher(text) {
  return String(text === undefined || text === null ? "" : text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}


/* -------------------------------------------------------------------------
   2. Der Fächerfilter

   Der Plan enthält alle Wahlpflichtfächer des Semesters, also auch die, die
   du nicht belegst. Hier kannst du sie ausblenden. Gespeichert wird die
   Auswahl im Browser, nicht in einer Datei – sie gilt also pro Gerät.
   ------------------------------------------------------------------------- */

/* Holt die gespeicherte Auswahl. Ist noch keine da – beim allerersten
   Öffnen –, gilt die Voreinstellung NICHT_BELEGTE_FAECHER von oben.

   Wichtig ist die Unterscheidung zwischen "nichts gespeichert" und "leere
   Auswahl gespeichert": wer bewusst alle Fächer anhakt, speichert eine leere
   Liste. Die soll natürlich nicht bei jedem Neuladen wieder von der
   Voreinstellung überschrieben werden. Deshalb wird auf null geprüft und
   nicht darauf, ob die Liste Einträge hat. */
function filterLaden() {
  try {
    const gespeichert = localStorage.getItem(SPEICHER_FILTER);
    if (gespeichert === null) return new Set(NICHT_BELEGTE_FAECHER);
    return new Set(JSON.parse(gespeichert));
  } catch (fehler) {
    return new Set(NICHT_BELEGTE_FAECHER);
  }
}

function filterSpeichern() {
  try {
    localStorage.setItem(SPEICHER_FILTER,
                         JSON.stringify([...abgewaehlteFaecher]));
  } catch (fehler) {
    // Wenn der Browser nichts speichern darf, ist das kein Beinbruch –
    // die Auswahl gilt dann nur bis zum Neuladen.
  }
}

/* Gehört ein Termin zu einer Kursgruppe, die du nicht besuchst?

   Diese Prüfung läuft immer und vor dem Fächerfilter – auch die Anzahlen im
   Filterfenster beziehen sich schon auf das Ergebnis. Sonst stünde dort
   "23 Termine" bei einem Modul, von dem du nur 12 besuchst. */
function fremdeGruppe(termin) {
  const dozent = termin.dozent || "";
  return NICHT_BELEGTE_GRUPPEN.some(gruppe => dozent.indexOf(gruppe) >= 0)
      || Kursgruppen.fremd(termin, gruppenWahl.wahl);
}

/* Die Module, bei denen du eine Gruppe wählen kannst: parallel gelesen,
   belegt, und nicht schon über NICHT_BELEGTE_GRUPPEN entschieden. */
function waehlbareGruppen() {
  const belegbar = STUNDENPLAN.termine.filter(t =>
    NICHT_BELEGTE_FAECHER.indexOf(t.titel) < 0
    && !NICHT_BELEGTE_GRUPPEN.some(g => (t.dozent || "").indexOf(g) >= 0));
  return Kursgruppen.paralleleModule(belegbar);
}

/* Alle Termine, die dich überhaupt betreffen – vor dem Fächerfilter. */
function meineTermine() {
  return STUNDENPLAN.termine.filter(t => !fremdeGruppe(t));
}

function sichtbareTermine() {
  return meineTermine().filter(t => !abgewaehlteFaecher.has(t.titel));
}

/* Alle Fächer mit der Anzahl ihrer Termine, alphabetisch. */
function alleFaecher() {
  const zaehler = new Map();
  for (const termin of meineTermine()) {
    zaehler.set(termin.titel, (zaehler.get(termin.titel) || 0) + 1);
  }
  return [...zaehler.entries()]
    .map(([titel, anzahl]) => ({ titel, anzahl }))
    .sort((a, b) => a.titel.localeCompare(b.titel, "de"));
}

function filterZeichnen() {
  const liste = document.getElementById("filterListe");
  liste.innerHTML = alleFaecher().map(fach => `
    <label class="filter-zeile">
      <input type="checkbox" value="${sicher(fach.titel)}"
             ${abgewaehlteFaecher.has(fach.titel) ? "" : "checked"}>
      <span>${sicher(fach.titel)}</span>
      <span class="filter-anzahl">${fach.anzahl} Termine</span>
    </label>
  `).join("");

  liste.querySelectorAll("input").forEach(kasten => {
    kasten.addEventListener("change", () => {
      if (kasten.checked) abgewaehlteFaecher.delete(kasten.value);
      else abgewaehlteFaecher.add(kasten.value);
      filterSpeichern();
      allesZeichnen();
    });
  });
}


/* Der Abschnitt "Fächer" in den Einstellungen: wie viele belegt sind, und
   der Knopf zur Auswahl. Die Auswahl selbst ist das alte Filterfenster,
   das sich dann über die Einstellungen legt. */
function faecherBereichZeichnen() {
  const bereich = document.getElementById("faecherBereich");
  if (!bereich) return;
  const faecher = alleFaecher();
  const belegt = faecher.filter(f => !abgewaehlteFaecher.has(f.titel)).length;
  bereich.innerHTML = `
    <h3 class="melden-titel">Fächer</h3>
    <p class="filter-hinweis">
      ${belegt === faecher.length
        ? `Alle ${faecher.length} Fächer im Plan.`
        : `${belegt} von ${faecher.length} Fächern im Plan.`}
    </p>
    <button type="button" class="knopf-schlicht" id="faecherOeffnen">Fächer auswählen</button>
    ${waehlbareGruppen().map(modul => {
      const gewaehlt = gruppenWahl.wahl[modul.titel] || "";
      const knopf = (wert, text) => `
        <button type="button" data-gruppe-titel="${sicher(modul.titel)}" data-gruppe="${sicher(wert)}"
                class="${gewaehlt === wert ? "schalter-aktiv" : ""}"
                aria-pressed="${gewaehlt === wert ? "true" : "false"}">${sicher(text)}</button>`;
      return `
        <p class="filter-hinweis gruppen-titel">Deine Gruppe: ${sicher(kurzerModulTitel(modul.titel))}</p>
        <div class="schalter" role="group" aria-label="Gruppe ${sicher(modul.titel)}">
          ${knopf("", "Beide")}
          ${modul.gruppen.map(g => knopf(g.gruppe,
              g.gruppe + (g.dozent ? " · " + g.dozent : ""))).join("")}
        </div>`;
    }).join("")}`;
}

// "11 - Markt / Staat / Globalisierung" -> "Markt / Staat / Globalisierung"
function kurzerModulTitel(titel) {
  return String(titel || "").replace(/^\d+\s*-\s*/, "").trim();
}


/* -------------------------------------------------------------------------
   3. "Als Nächstes"

   Zeigt den Termin, der gerade läuft oder als nächster beginnt. Das ist der
   häufigste Grund, überhaupt in den Stundenplan zu schauen.
   ------------------------------------------------------------------------- */

function naechstenZeichnen() {
  const bereich = document.getElementById("naechsterBereich");
  const jetzt = new Date();

  // Ein laufender Termin ist interessanter als der nächste kommende,
  // deshalb wird zuerst danach gesucht.
  const termine = alleAngezeigtenTermine();
  let treffer = termine.find(t => alsDatum(t.start) <= jetzt && alsDatum(t.ende) > jetzt);
  let laeuftGerade = Boolean(treffer);

  if (!treffer) {
    treffer = termine.find(t => alsDatum(t.start) > jetzt);
  }

  if (!treffer) {
    bereich.innerHTML = `<div class="naechster-leer">
      Kein weiterer Termin im geladenen Zeitraum.
    </div>`;
    return;
  }

  const beginn = alsDatum(treffer.start);
  let marke;
  if (laeuftGerade) {
    marke = "Läuft gerade – bis " + uhrzeit(treffer.ende);
  } else if (tagesSchluessel(beginn) === tagesSchluessel(jetzt)) {
    marke = "Heute, " + uhrzeit(treffer.start) + "–" + uhrzeit(treffer.ende);
  } else if (tagesSchluessel(beginn) === tagesSchluessel(tageDazu(jetzt, 1))) {
    marke = "Morgen, " + uhrzeit(treffer.start) + "–" + uhrzeit(treffer.ende);
  } else {
    marke = zeitpunktLesbar(treffer.start) + "–" + uhrzeit(treffer.ende);
  }

  const zusatz = treffer.arbeit ? "im Betrieb"
    : [treffer.raum, treffer.dozent].filter(Boolean).join(" · ");

  /* Was danach kommt, steht nicht hier, sondern gleich darunter in der
     Karte "Heute". Beides zugleich war doppelt. */

  bereich.innerHTML = `
    <div class="naechster-karte" data-termin="${sicher(treffer.id)}" role="button" tabindex="0">
      <div class="naechster-marke">${sicher(marke)}</div>
      <div class="naechster-titel">${sicher(treffer.titel)}</div>
      <div class="naechster-zeile">${sicher(zusatz || "Raum noch offen")}</div>
      ${treffer.anmerkung
        ? `<div class="naechster-zeile"><strong>${sicher(treffer.anmerkung)}</strong></div>`
        : ""}
      ${notizText(treffer.id)
        ? `<div class="naechster-notiz">${
             istWichtig(treffer.id) ? "★" : "✎"} ${sicher(notizText(treffer.id))}</div>`
        : ""}
    </div>`;
}


/* -------------------------------------------------------------------------
   3b. Die Übersicht

   Die Startseite. Sie beantwortet beim Öffnen die Fragen, für die man
   sonst durch drei Reiter tippt: Wo muss ich hin? Was ist heute noch?
   Was ist fällig? Hat sich am Plan etwas geändert?

   Alles hier gibt es auch anderswo – die Übersicht rechnet nichts Neues
   aus, sie nimmt nur aus jedem Bereich die obersten Einträge. Deshalb
   benutzt sie dieselben Funktionen wie die Bereiche selbst
   (alleAngezeigtenTermine, aufgabenSammeln, zeitgruppeVon …): würde sie
   eigene Regeln haben, stünde hier irgendwann "2 To-dos fällig" und im
   Reiter "To-dos" etwas anderes.
   ------------------------------------------------------------------------- */

/* Kommt man nach längerer Pause zurück, beginnt die App wieder hier – auch
   wenn man zuletzt im Plan war. Innerhalb dieser Frist bleibt der Reiter,
   in dem man war: das iPhone beendet eine Home-Bildschirm-App gern im
   Hintergrund, und wer gerade eine Notiz nachschlagen wollte, soll nicht
   auf der Startseite landen. */
const SPEICHER_SEITE_ZEIT = "stundenplan.seiteZeit";
const ZURUECK_ZUR_UEBERSICHT_NACH = 15 * 60 * 1000;

/* Mit welchem Reiter die App aufgeht. Der gemerkte, wenn er bekannt ist
   und keine Viertelstunde her; sonst die Übersicht. Eine Zeit, die in der
   Zukunft liegt – Uhr des Geräts verstellt –, zählt nicht als frisch. */
function startseiteWaehlen(gemerkteSeite, gemerktAm, jetzt) {
  const bekannt = ["start", "plan", "training", "zettel", "todos"];
  const her = jetzt - (Number(gemerktAm) || 0);
  if (bekannt.indexOf(gemerkteSeite) >= 0 && her >= 0 && her < ZURUECK_ZUR_UEBERSICHT_NACH) {
    return gemerkteSeite;
  }
  return "start";
}

/* Die Kalenderwoche nach ISO 8601, so wie sie in deutschen Kalendern steht:
   Woche 1 ist die mit dem ersten Donnerstag des Jahres. Deshalb wird zum
   Donnerstag derselben Woche gesprungen und von dort aus gezählt. */
function kalenderwoche(datum) {
  const tag = new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()));
  const wochentag = tag.getUTCDay() || 7;
  tag.setUTCDate(tag.getUTCDate() + 4 - wochentag);
  const jahresanfang = new Date(Date.UTC(tag.getUTCFullYear(), 0, 1));
  return Math.ceil(((tag - jahresanfang) / 86400000 + 1) / 7);
}

/* Alles, was heute noch ansteht, für die Karte "Heute": die Termine, die
   noch nicht vorbei sind, die ganztägigen Einträge und die To-dos, die
   heute fällig oder schon überfällig sind.

   Eine Kurznotiz an einem heutigen Termin steht bereits beim Termin (✎).
   Als To-do darunter stünde sie doppelt, deshalb fehlt sie dort – außer
   ihr Termin ist schon vorbei, dann wäre sie sonst ganz weg. */
function heuteSammeln(jetzt) {
  const heute = tagesSchluessel(jetzt);
  const termineHeute = alleAngezeigtenTermine().filter(t => tagesSchluessel(t.start) === heute);
  const kommend = termineHeute.filter(t => alsDatum(t.ende) > jetzt);
  const beimTermin = new Set(kommend.map(t => t.id));

  const gruppen = nachZeitgruppen(aufgabenSammeln().filter(a => !a.erledigt), jetzt);
  const todos = gruppen.ueberfaellig.map(e => ({ eintrag: e, ueberfaellig: true }))
    .concat(gruppen.heute.map(e => ({ eintrag: e, ueberfaellig: false })))
    .filter(x => !(x.eintrag.art === "notiz" && beimTermin.has(x.eintrag.kennung)));

  return {
    termine: kommend,
    vorbei: termineHeute.length - kommend.length,
    ganztags: ganztagsTermineFuerTag(heute),
    todos: todos,
  };
}

/* Die vier nächsten offenen To-dos, in der Reihenfolge der Zeitgruppen:
   Überfälliges zuerst, dann heute, morgen und so weiter. Innerhalb einer
   Gruppe gilt die Reihenfolge aus aufgabenSammeln(), Wichtiges vorn.

   To-dos ohne Datum kommen zuletzt: sie füllen die Karte auf, wenn sonst
   nichts ansteht, drängen sich aber nie vor etwas mit Termin.

   Notizen ohne Termin im Plan fehlen hier. Im Reiter "To-dos" stehen sie. */
const START_TODOS_REIHENFOLGE = ["ueberfaellig", "heute", "morgen", "woche", "naechste", "spaeter",
                                 "ohneDatum"];
const START_TODOS_ANZAHL = 4;

function startTodos(jetzt) {
  const offen = aufgabenSammeln().filter(a => !a.erledigt);
  const gruppen = nachZeitgruppen(offen, jetzt);

  const auswahl = [];
  for (const name of START_TODOS_REIHENFOLGE) {
    for (const eintrag of gruppen[name]) {
      if (auswahl.length < START_TODOS_ANZAHL) auswahl.push({ eintrag, gruppe: name });
    }
  }

  return {
    auswahl: auswahl,
    offen: offen.length,
    dringend: gruppen.ueberfaellig.length + gruppen.heute.length + gruppen.morgen.length,
    ueberfaellig: gruppen.ueberfaellig.length,
  };
}

/* Die Änderungen am Plan, die du noch nicht gesehen hast – als flache
   Liste, neueste Erkennung zuerst. Dieselbe Regel wie die Zahl am Reiter,
   sonst stünde oben "3" und hier etwas anderes. */
function startAenderungen() {
  let zuletztGesehen = "";
  try { zuletztGesehen = localStorage.getItem(SPEICHER_GESEHEN) || ""; }
  catch (fehler) { /* dann gilt alles als neu */ }
  const abgehakt = new Set(aenderungenAbgehakt());

  const liste = [];
  for (const block of sichtbareBloecke()) {
    if (block.erkanntAm <= zuletztGesehen) continue;
    for (const eintrag of block.eintraege) {
      const schluessel = aenderungSchluessel(block.erkanntAm, eintrag);
      if (!abgehakt.has(schluessel)) liste.push(Object.assign({ schluessel }, eintrag));
    }
  }
  return liste;
}

/* Woran eine einzelne Änderung wiederzuerkennen ist: wann sie erkannt
   wurde, welche Art und welcher Termin. Die Termin-Kennung allein reicht
   nicht – derselbe Termin kann erst verschoben werden und später
   ausfallen, das sind zwei Änderungen, die man getrennt abhakt. */
function aenderungSchluessel(erkanntAm, eintrag) {
  const termin = eintrag.termin || {};
  return [erkanntAm, eintrag.typ, termin.id, termin.start].join("|");
}

function aenderungenAbgehakt() {
  try {
    const roh = JSON.parse(localStorage.getItem(SPEICHER_ABGEHAKT) || "[]");
    return Array.isArray(roh) ? roh.map(String) : [];
  } catch (fehler) {
    return [];
  }
}

/* Hakt eine Änderung ab. Dabei fliegt aus der Liste, was es nicht mehr
   gibt: abgleich.py hält nur einen begrenzten Verlauf, und ohne das
   wüchse die Liste im Speicher mit jedem Semester weiter. */
function aenderungAbhaken(schluessel) {
  const vorhanden = new Set();
  for (const block of sichtbareBloecke()) {
    for (const eintrag of block.eintraege) vorhanden.add(aenderungSchluessel(block.erkanntAm, eintrag));
  }
  const liste = aenderungenAbgehakt().filter(k => vorhanden.has(k));
  if (liste.indexOf(schluessel) < 0) liste.push(schluessel);
  try { localStorage.setItem(SPEICHER_ABGEHAKT, JSON.stringify(liste)); }
  catch (fehler) { /* dann bleibt sie bis zum Neuladen abgehakt */ }
}

/* Modulnamen tragen vorne ihre Nummer aus der Studienordnung: "4 -
   Management - MA- und UN-Führung". Auf der Übersicht ist das nur Länge,
   im Plan bleibt sie stehen. */
function kurzerTitel(titel) {
  return String(titel || "").replace(/^\d+\s*-\s*/, "");
}

/* Kleine Symbole für die Köpfe der Karten. Als SVG direkt im Text, damit
   sie keine eigene Datei brauchen und die Schriftfarbe übernehmen. */
const SYMBOLE = {
  heute: '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  todos: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 12.2l2.8 2.8L16 9.5"/>',
  training: '<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/>',
  notizen: '<path d="M14 3H6.5A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  hinweis: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.3v.2"/>',
  balken: '<path d="M4 20V11M10 20V5M16 20v-8M21.5 20h-19"/>',
  muskel: '<path d="M7 20c-2-3-2-7 1-10l3-3c1.5-1.5 4-1 4.5 1l.5 2c1.5-.5 3.5.5 3.5 2.5 0 3-3 5-6 5H11"/>',
  ziel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  gewicht: '<path d="M6.5 7h11l2 13h-15z"/><circle cx="12" cy="4.5" r="2"/>',
  pokal: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20.5h7"/>',
  pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
  phasen: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.5c3 2.2 8 2.2 11 0v-4.5M21.5 9.5v5"/>',
  verlauf: '<path d="M3 17l5.5-5.5 4 4L21 7"/><path d="M15 7h6v6"/>',
  // Post: Konten und Gruppen
  gmail: '<path d="M3.5 19V6.5l8.5 7 8.5-7V19"/><path d="M3.5 19h3.2M17.3 19h3.2"/>',
  familie: '<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M12 17.2l-2.3-2.2a1.5 1.5 0 0 1 2.3-1.9 1.5 1.5 0 0 1 2.3 1.9z"/>',
  alle: '<path d="M3.5 13l2.6-7.2A2 2 0 0 1 8 4.5h8a2 2 0 0 1 1.9 1.3l2.6 7.2v4.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 13H8l1.5 2.5h5L16 13h4.5"/>',
  note: '<circle cx="12" cy="9" r="5.5"/><path d="M8.6 13.4L7 21l5-2.6 5 2.6-1.6-7.6"/>',
  frist: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5M12 2.5v3"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/>',
  buch: '<path d="M12 6.5C10 5 7 4.5 3.5 4.7v13.6c3.5-.2 6.5.3 8.5 1.7 2-1.4 5-1.9 8.5-1.7V4.7C17 4.5 14 5 12 6.5z"/><path d="M12 6.5V20"/>',
  schild: '<path d="M3.5 11.5V4.5a1 1 0 0 1 1-1h7L20.5 12.5l-8 8z"/><circle cx="8" cy="8" r="1.3"/>',
  stern: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  klammer: '<path d="M19.5 11.5l-7.6 7.6a4.7 4.7 0 0 1-6.7-6.7l8-8a3.1 3.1 0 0 1 4.5 4.5l-7.9 7.9a1.6 1.6 0 0 1-2.2-2.2l7-7"/>',
  glocke: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/>',
  funken: '<path d="M11 4l1.7 5.3L18 11l-5.3 1.7L11 18l-1.7-5.3L4 11l5.3-1.7z"/><path d="M18.5 15.5v5M16 18h5"/>',
  post: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
  uhr: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  haken: '<path d="M2.5 12.5l4.5 4.5L16 8M12 16l1 1 8.5-9"/>',
  aufteilung: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 2.5A7 7 0 0 1 21.5 9H15z"/>',
};

function symbol(name) {
  return `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true" fill="none"
               stroke="currentColor" stroke-width="2" stroke-linecap="round"
               stroke-linejoin="round">${SYMBOLE[name] || ""}</svg>`;
}

/* Ein kleines Himmelssymbol vor dem Datum: tagsüber eine Sonne, deren
   Strahlen sich langsam drehen, abends ein Mond mit zwei funkelnden
   Sternen. Die Bewegung macht das CSS (.himmel-*), hier steht nur, was
   gezeichnet wird. */
function himmelSymbol(jetzt) {
  const stunde = jetzt.getHours();
  if (stunde >= 6 && stunde < 19) {
    return `<svg class="himmel himmel-tag" viewBox="0 0 24 24" aria-hidden="true">
      <g class="himmel-strahlen" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M12 1.5v2.5M12 20v2.5M1.5 12H4M20 12h2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/>
      </g>
      <circle cx="12" cy="12" r="4.6" fill="currentColor"/>
    </svg>`;
  }
  return `<svg class="himmel himmel-nacht" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.8A7 7 0 0 1 15.5 3.5z" fill="currentColor"/>
    <path class="himmel-stern" d="M19 3l.6 1.4L21 5l-1.4.6L19 7l-.6-1.4L17 5l1.4-.6z" fill="currentColor"/>
    <path class="himmel-stern himmel-stern-2" d="M21.5 9l.4.9.9.4-.9.4-.4.9-.4-.9-.9-.4.9-.4z" fill="currentColor"/>
  </svg>`;
}

function startZeichnen() {
  const bereich = document.getElementById("startInhalt");
  if (!bereich) return;
  const jetzt = new Date();

  const datumsZeile = document.getElementById("startDatum");
  if (datumsZeile) {
    datumsZeile.innerHTML = himmelSymbol(jetzt) + `<span>${sicher(WOCHENTAGE[jetzt.getDay()] + ", "
      + jetzt.toLocaleDateString("de-DE", { day: "numeric", month: "long" })
      + " · KW " + kalenderwoche(jetzt))}</span>`;
  }

  const todos = startTodos(jetzt);
  const aenderungen = startAenderungen();
  const stuecke = [];

  /* Hat sich der Stundenplan geändert, ist das das Wichtigste auf der
     Seite: ein Raum, der wechselt, eine Vorlesung, die ausfällt. Deshalb
     ein großer Kasten ganz oben, mit den Änderungen selbst darin, nicht
     nur einer Zahl. Jede Änderung hat einen Haken; abgehakte verschwinden,
     und mit der letzten verschwindet der Kasten. */
  if (aenderungen.length > 0) {
    stuecke.push(`
      <section class="start-geaendert">
        <h2>${aenderungen.length === 1
          ? "Eine Änderung am Stundenplan" : aenderungen.length + " Änderungen am Stundenplan"}</h2>
        ${aenderungen.slice(0, 3).map(e => `
          <div class="start-geaendert-zeile">
            <button type="button" class="todo-haken" data-aenderung-haken="${sicher(e.schluessel)}"
                    aria-label="Gesehen, abhaken"></button>
            ${eintragZeichnen(e)}
          </div>`).join("")}
        ${aenderungen.length > 3
          ? `<p class="start-mehr">und ${aenderungen.length - 3} weitere</p>` : ""}
        <div class="start-geaendert-knoepfe">
          <button type="button" class="knopf-schlicht" data-start-gesehen>${
            aenderungen.length === 1 ? "Abhaken" : "Alle abhaken"}</button>
          <button type="button" class="knopf-schlicht" data-start-verlauf>Alle Änderungen</button>
        </div>
      </section>`);
  }

  const karten = [];
  const trainingKarteStart = trainingStartKarte(jetzt);

  // --- Heute: Termine, Ganztägiges, fällige To-dos ------------------------
  const h = heuteSammeln(jetzt);
  const anzahlText = [
    h.termine.length ? h.termine.length + (h.termine.length === 1 ? " Termin" : " Termine") : "",
    h.todos.length ? h.todos.length + (h.todos.length === 1 ? " To-do" : " To-dos") : "",
  ].filter(Boolean).join(" · ");

  const ganztags = h.ganztags.map(t => `
    <button type="button" class="start-ganztags" data-termin="${sicher(t.id)}">
      ${t.wichtig ? "★ " : ""}${sicher(t.titel)}
    </button>`).join("");

  /* Eine Zeitleiste: links die Uhrzeit in fester Breite, daneben ein Punkt
     auf einer senkrechten Linie, rechts Titel und Raum. Die feste Breite
     ist der Grund, warum die Uhrzeiten jetzt genau untereinander stehen –
     vorher schob der Balken am laufenden Termin sie zur Seite. */
  /* Der nächste Termin, der noch nicht läuft: bekommt "in 25 Min.",
     wenn er innerhalb der nächsten drei Stunden beginnt. Die Übersicht
     wird jede Minute neu gezeichnet, die Zahl zählt also mit. */
  const naechsterKommt = h.termine.find(t => alsDatum(t.start) > jetzt);
  const termine = h.termine.map(t => {
    const laeuft = alsDatum(t.start) <= jetzt;
    // Wie weit der laufende Termin ist, als Anteil von 0 bis 1.
    const anteil = laeuft
      ? Math.max(0, Math.min(1, (jetzt - alsDatum(t.start)) / Math.max(1, alsDatum(t.ende) - alsDatum(t.start))))
      : 0;
    const minutenBis = t === naechsterKommt ? Math.round((alsDatum(t.start) - jetzt) / 60000) : -1;
    const bald = minutenBis >= 0 && minutenBis <= 180
      ? (minutenBis < 60 ? "in " + Math.max(1, minutenBis) + " Min."
         : "in " + Math.floor(minutenBis / 60) + " Std." + (minutenBis % 60 ? " " + (minutenBis % 60) + " Min." : ""))
      : "";
    const notiz = [notizText(t.id)]
      .concat(t.eigen || t.arbeit ? [] : modulnotizenFuer(t.titel).map(n => n.text))
      .filter(Boolean).join(" · ") || (t.anmerkung && !t.eigen ? t.anmerkung : "");
    return `
      <button type="button" class="heute-termin${laeuft ? " heute-jetzt" : ""}${
                t.eigen ? " heute-eigen" : ""}${t.arbeit ? " heute-arbeit" : ""}" data-termin="${sicher(t.id)}">
        <span class="heute-zeit">${uhrzeit(t.start)}<span>${uhrzeit(t.ende)}</span></span>
        <span class="heute-punkt" aria-hidden="true"></span>
        <span class="heute-text">
          <span class="heute-titel">${t.wichtig || istWichtig(t.id) ? "★ " : ""}${
            sicher(kurzerTitel(t.titel))}${laeuft ? ` <span class="heute-marke">läuft</span>` : ""}${
            bald ? ` <span class="heute-bald">${bald}</span>` : ""}</span>
          <span class="heute-ort">${sicher([t.raum ? t.raum.replace(/^CL:\s*/, "") : "",
                                             t.eigen ? "eigener Termin" : "",
                                             t.arbeit ? "im Betrieb" : ""].filter(Boolean).join(" · "))}</span>
          ${notiz ? `<span class="heute-notiz">✎ ${sicher(notiz)}</span>` : ""}
          ${laeuft ? `<span class="heute-fortschritt" aria-hidden="true"><span style="transform:scaleX(${anteil.toFixed(3)})"></span></span>` : ""}
        </span>
      </button>`;
  }).join("");

  const heuteTodos = h.todos.map(x => startTodoZeile(x.eintrag,
    x.ueberfaellig ? "Überfällig" : (x.eintrag.art === "notiz" && x.eintrag.termin
      ? "zu " + kurzerTitel(x.eintrag.termin.titel) : "Heute fällig"),
    x.ueberfaellig)).join("");

  /* Erinnerungen, die heute noch kommen: klein, als eine Zeile je
     Erinnerung. Ein Tipp führt zur Liste im To-do-Reiter. */
  const heuteErinnerungen = erinnerungenHeute(jetzt).map(k => `
    <button type="button" class="heute-erinnerung" data-start-seite="todos">
      <span class="heute-erinnerung-zeit">${sicher(k.naechstes.slice(11, 16))}</span>
      <span class="heute-erinnerung-text">${sicher(k.erinnerung.text)}</span>
    </button>`).join("");

  const leer = !termine && !heuteTodos && !ganztags;
  karten.push(startKarte("Heute", "plan", "Plan", `
    ${ganztags ? `<div class="start-ganztags-reihe">${ganztags}</div>` : ""}
    ${termine ? `<div class="heute-leiste">${termine}</div>`
      : `<p class="start-leer">${h.vorbei ? "Für heute keine Termine mehr." : "Heute keine Termine."}</p>`}
    ${heuteErinnerungen ? `<div class="heute-abschnitt">Erinnerungen</div>
      <div class="heute-erinnerungen">${heuteErinnerungen}</div>` : ""}
    ${heuteTodos ? `<div class="heute-abschnitt">To-dos für heute</div>${heuteTodos}` : ""}
    ${leer ? "" : ""}`,
    { symbol: "heute", farbe: "blau", breit: true, klasse: "start-karte-heute", unterzeile: anzahlText }));

  // --- Die vier nächsten To-dos -------------------------------------------
  const gruppenTitel = {};
  for (const gruppe of ZEITGRUPPEN) gruppenTitel[gruppe.schluessel] = gruppe.titel;
  const todoInhalt = todos.offen === 0
    ? `<p class="start-leer">Nichts offen.</p>`
    : todos.auswahl.map(({ eintrag, gruppe }) => startTodoZeile(eintrag,
        gruppe === "ueberfaellig" || gruppe === "heute" || gruppe === "morgen"
          || gruppe === "ohneDatum"
          ? gruppenTitel[gruppe]
          : tagLesbar(eintrag.art === "aufgabe" ? eintrag.datum : eintrag.termin.start.slice(0, 10)),
        gruppe === "ueberfaellig")).join("");
  const todosKarte = startKarte("Nächste To-dos", "todos", todos.offen > 0 ? "Alle " + todos.offen : "Alle",
    todoInhalt, { symbol: "todos", farbe: "gruen", klasse: "start-karte-todos" });

  // --- Training, rechts neben den To-dos ------------------------------------
  // Steht rechts neben den To-dos, siehe unten.

  // --- Notizen: die zwei obersten, markierte zuerst ------------------------
  const notizbuch = zettelSichtbar().slice(0, 2);
  let notizenKarte = "";
  if (notizbuch.length) {
    notizenKarte = startKarte("Notizen", "zettel", "Alle " + zettelSichtbar().length,
      notizbuch.map(z => `
        <button type="button" class="start-zettel" data-zettel-oeffnen="${sicher(z.id)}">
          <span class="start-zettel-titel">${z.angeheftet ? "📌 " : z.wichtig ? "★ " : ""}${sicher(zettelTitel(z))}</span>
          ${zettelVorschau(z)
            ? `<span class="start-zettel-vorschau">${sicher(zettelVorschau(z))}</span>` : ""}
        </button>`).join(""),
      { symbol: "notizen", farbe: "gelb", klasse: "start-karte-notizen" });
  }

  // --- Post: wichtige Mails, gleich nach "Heute" ---------------------------
  const postKarte = postStartKarte(jetzt);
  if (postKarte) karten.push(postKarte);

  /* To-dos links, Training und Notizen rechts übereinander. Beide Spalten
     gleich breit und unten bündig: die kürzere Seite streckt ihre letzte
     Karte, statt eine Lücke zu lassen. Fehlt rechts beides – auf fremden
     Geräten ohne Training und ohne Notizen –, gehen die To-dos über die
     ganze Breite. */
  const rechts = trainingKarteStart + notizenKarte;
  karten.push(rechts
    ? `<div class="start-paar">${todosKarte}<div class="start-spalte">${rechts}</div></div>`
    : `<div class="start-paar start-paar-allein">${todosKarte}</div>`);

  // --- Hinweise aus dem HWR-Plan, nächste 7 Tage, nur wenn es welche gibt -
  const grenze = tagesSchluessel(tageDazu(jetzt, 7));
  const hinweise = hinweiseSammeln()
    .filter(x => !istVorbei(x.start) && x.start.slice(0, 10) <= grenze)
    .slice(0, 2);
  if (hinweise.length > 0) {
    karten.push(startKarte("Hinweise im Plan", "todos", "Alle",
      hinweise.map(x => `
        <div class="start-hinweis">
          <span class="start-hinweis-text">${sicher(x.anmerkung)}</span>
          <span class="start-todo-wann">${sicher(tagLesbar(x.start.slice(0, 10)) + " · " + kurzerTitel(x.titel))}</span>
        </div>`).join(""),
      { symbol: "hinweis", farbe: "gelb", klasse: "start-karte-hinweise", breit: true }));
  }

  // Die Studienphasen stehen seit dem 19.10.2026 in den Einstellungen,
  // siehe uniplanBereichZeichnen() – auf Wunsch, die Übersicht war zu voll.

  stuecke.push(`<div class="start-raster">${karten.join("")}</div>`);
  bereich.innerHTML = stuecke.join("");
}

/* Eine Karte im Stil der Übersicht, für alle Bereiche: Kopf mit farbigem
   Symbol, Titel und Unterzeile, rechts Platz für einen Knopf, darunter
   der Inhalt. So sehen Plan, To-dos, Notizen und Training aus wie die
   Übersicht, ohne dass jeder Bereich seinen eigenen Kopf nachbaut.

   o: { titel, symbol, farbe, unterzeile, rechts, inhalt, klasse } */
function bereichKarte(o) {
  return `
    <section class="start-karte${o.klasse ? " " + o.klasse : ""}">
      <div class="start-karte-kopf">
        ${o.symbol ? `<span class="start-symbol start-symbol-${o.farbe || "blau"}">${symbol(o.symbol)}</span>` : ""}
        <div class="start-karte-titel">
          <h2>${sicher(o.titel)}</h2>
          ${o.unterzeile ? `<span class="start-unterzeile">${sicher(o.unterzeile)}</span>` : ""}
        </div>
        ${o.rechts || ""}
      </div>
      ${o.inhalt ? `<div class="start-karte-inhalt">${o.inhalt}</div>` : ""}
    </section>`;
}

/* Eine To-do-Zeile, wie sie in "Nächste To-dos" und in "Heute" steht. */
function startTodoZeile(eintrag, wann, ueberfaellig) {
  return `
    <div class="start-todo${ueberfaellig ? " start-todo-ueberfaellig" : ""}">
      <button type="button" class="todo-haken" data-todo-haken="${sicher(eintrag.kennung)}"
              aria-label="Als erledigt abhaken"></button>
      <button type="button" class="start-todo-text" data-start-todo="${sicher(eintrag.kennung)}">
        <span class="start-todo-titel">${eintrag.wichtig ? "★ " : ""}${sicher(eintrag.text)}</span>
        <span class="start-todo-wann">${sicher(wann)}${eintrag.erinnerung ? " · 🔔" : ""}</span>
      </button>
    </div>`;
}

/* Eine Karte der Übersicht: Kopf mit Symbol und Überschrift, rechts ein
   Weg in den ganzen Bereich, darunter der Inhalt. Die Farbe des Symbols
   unterscheidet die Karten auf einen Blick, auch ohne zu lesen.

   optionen: { symbol, farbe, breit, klasse, unterzeile } */
function startKarte(titel, ziel, zielText, inhalt, optionen) {
  const o = optionen || {};
  return `
    <section class="start-karte${o.breit ? " start-karte-breit" : ""}${o.klasse ? " " + o.klasse : ""}">
      <div class="start-karte-kopf">
        ${o.symbol ? `<span class="start-symbol start-symbol-${o.farbe || "blau"}">${symbol(o.symbol)}</span>` : ""}
        <div class="start-karte-titel">
          <h2>${sicher(titel)}</h2>
          ${o.unterzeile ? `<span class="start-unterzeile">${sicher(o.unterzeile)}</span>` : ""}
        </div>
        <button type="button" class="start-weiter" data-start-seite="${ziel}">${sicher(zielText)} ›</button>
      </div>
      <div class="start-karte-inhalt">${inhalt}</div>
    </section>`;
}

/* Die Knöpfe der Übersicht. Was es auch anderswo gibt – Termin antippen,
   To-do abhaken, Notiz öffnen –, geht an notizKlick(), damit es sich
   genau so verhält wie im Plan oder im To-do-Bereich. */
function startKlick(ereignis) {
  const ziel = ereignis.target && ereignis.target.closest
    ? ereignis.target.closest("[data-start-seite],[data-start-todo],"
                              + "[data-start-gesehen],[data-start-verlauf],"
                              + "[data-aenderung-haken]")
    : null;
  if (!ziel) { notizKlick(ereignis); return; }

  const neueSeite = ziel.getAttribute("data-start-seite");
  if (neueSeite) {
    // Der Uni-Plan ist kein Reiter, sondern ein Fenster.
    if (neueSeite === "uniplan") { uniplanFensterZeigen(); return; }
    if (neueSeite === "post") { postFensterZeigen(""); return; }
    // In den Plan heißt: diese Woche, heute oben.
    if (neueSeite === "plan") {
      angezeigterMontag = montagDerWoche(new Date());
      angezeigterMonat = monatsAnfang(new Date());
      vergangeneOffenFuer = "";
    }
    seiteSetzen(neueSeite);
    window.scrollTo(0, 0);
    return;
  }

  // Ein To-do antippen öffnet es dort, wo man es bearbeiten kann.
  const todo = ziel.getAttribute("data-start-todo");
  if (todo) {
    offeneNotiz = todo;
    seiteSetzen("todos");
    notizfeldAktivieren();
    return;
  }

  const haken = ziel.getAttribute("data-aenderung-haken");
  if (haken) {
    aenderungAbhaken(haken);
    allesZeichnen();
    return;
  }

  if (ziel.hasAttribute("data-start-gesehen")) {
    aenderungenAlsGesehenMerken();
    allesZeichnen();
    return;
  }

  if (ziel.hasAttribute("data-start-verlauf")) verlaufFensterZeigen();
}


/* -------------------------------------------------------------------------
   4. Wochenansicht
   ------------------------------------------------------------------------- */

/* Beide Ansichten zeigen dieselbe Woche, nur anders aufbereitet. Diese
   Funktion bereitet vor, was beide brauchen, und übergibt dann. */
function wocheZeichnen() {
  /* Der Monat ist ein eigenes Bild und braucht nichts von dem, was unten
     für die Woche vorbereitet wird. Der Name wocheZeichnen() bleibt, weil
     er an vierzig Stellen "den Plan neu zeichnen" bedeutet. */
  if (ansicht === "monat") {
    document.getElementById("wochenTitel").textContent =
      MONATSNAMEN[angezeigterMonat.getMonth()] + " " + angezeigterMonat.getFullYear();
    document.getElementById("tage").innerHTML =
      monatBauen(angezeigterMonat, new Date(), monatBahnen());
    if (tagesFensterSchluessel) tagesFensterZeichnen();
    return;
  }

  const montag = angezeigterMontag;
  const sonntag = tageDazu(montag, 6);
  const heuteSchluessel = tagesSchluessel(new Date());

  document.getElementById("wochenTitel").textContent =
    datumKurz(montag) + " – " + datumKurz(sonntag) + " " + sonntag.getFullYear();

  // Termine dieser Woche nach Tagen sortieren.
  const nachTag = new Map();
  for (const termin of alleAngezeigtenTermine()) {
    const schluessel = tagesSchluessel(termin.start);
    if (!nachTag.has(schluessel)) nachTag.set(schluessel, []);
    nachTag.get(schluessel).push(termin);
  }

  // Welche Tage überhaupt gezeigt werden. Samstag und Sonntag nur, wenn dort
  // etwas stattfindet – an der HWR ist das die Ausnahme, und leere Spalten
  // stören nur.
  const tage = [];
  for (let versatz = 0; versatz < 7; versatz++) {
    const tag = tageDazu(montag, versatz);
    const schluessel = tagesSchluessel(tag);
    const termineDesTages = nachTag.get(schluessel) || [];
    const aufgabenDesTages = aufgabenFuerTag(schluessel);
    const ganztagsDesTages = ganztagsTermineFuerTag(schluessel);

    // Am Wochenende ist normalerweise nichts – dann bleibt der Kasten weg.
    // Steht dort aber etwas Eigenes, muss der Tag sichtbar sein, sonst
    // käme man nicht heran. Seit es eigene Termine gibt, zählen die mit:
    // ein Geburtstag am Samstag darf den Tag nicht unsichtbar lassen.
    /* Im Kalender stehen Samstag und Sonntag immer da - eine Woche hat
       dort sieben Spalten, und wer am Wochenende etwas eintragen will,
       braucht die Spalte, bevor dort etwas steht. In der Liste bleiben
       leere Wochenenden weg, dort wären sie nur zwei Zeilen "Keine
       Veranstaltung". */
    if (ansicht !== "kalender" && versatz >= 5 && termineDesTages.length === 0
        && aufgabenDesTages.length === 0
        && ganztagsDesTages.length === 0) continue;

    tage.push({
      datum: tag,
      schluessel: schluessel,
      termine: termineDesTages,
      aufgaben: aufgabenDesTages,
      ganztags: ganztagsDesTages,
      istHeute: schluessel === heuteSchluessel,
    });
  }

  document.getElementById("tage").innerHTML =
    ansicht === "kalender" ? kalenderBauen(tage) : listeBauen(tage);

  // Erst zeichnen, dann messen, wie viel Platz bleibt, und mit der
  // passenden Stundenhöhe ein zweites Mal zeichnen.
  if (ansicht === "kalender" && kalenderHoeheAnpassen()) {
    document.getElementById("tage").innerHTML = kalenderBauen(tage);
  }

  if (ansicht === "kalender") kalenderTexteAnpassen();

  // Alles, was die Woche neu zeichnet, zeichnet auch das offene Tagesfenster.
  if (tagesFensterSchluessel) tagesFensterZeichnen();
}


/* Nachmessen, wie viel Text wirklich in jedes Kalenderkästchen passt.

   kalenderBauen() schätzt das schon beim Zeichnen – aber eben nur geschätzt,
   aus fest eingetragenen Zeilenhöhen. Die stehen doppelt: einmal im CSS,
   einmal im JavaScript. Beim Ausprobieren kam heraus, dass die Schätzung
   die Raum- und Hinweiszeile UNTER dem Titel vergaß: zwölf von achtzehn
   Kästchen liefen unten über, der Text wurde waagerecht durchgeschnitten.

   Statt die Zahlen nachzubessern und beim nächsten CSS-Umbau wieder falsch
   zu haben, fragt diese Funktion den Browser. Er weiß es genau.

   Die Reihenfolge beim Kürzen ist eine Rangfolge: Uhrzeit und Titel bleiben
   immer, danach fliegt der Raum, dann der HWR-Hinweis. Alles zusammen steht
   ohnehin im Fenster, das ein Tippen öffnet. */
function kalenderTexteAnpassen() {
  for (const kasten of document.querySelectorAll(".kalender-termin")) {
    const titel = kasten.querySelector(".kalender-termin-titel");

    /* Ist der Kalender gerade gar nicht sichtbar – etwa weil der To-do-
       Bereich offen ist –, misst der Browser überall null. Dann bliebe
       jedes Kästchen auf einer Zeile stehen. Lieber die Schätzung aus
       kalenderBauen() behalten und später neu messen, wenn er sichtbar
       ist; seiteSetzen() zeichnet dann ohnehin neu. */
    if (!titel || kasten.clientHeight === 0) continue;

    const alleZeilen = kasten.querySelectorAll(".kalender-termin-zeile");
    for (const zeile of alleZeilen) zeile.hidden = false;

    /* Die eigene Notiz wird getrennt behandelt.

       Raum und HWR-Hinweis darf der Titel verdraengen, die Notiz nicht:
       sie ist das Einzige im Kasten, was nicht aus dem HWR-System kommt,
       und sie steht nirgends sonst im Raster. Lieber ein einzeiliger
       Titel mit sichtbarer Notiz als zwei Titelzeilen ohne sie. */
    const notizZeile = kasten.querySelector(".kalender-termin-notiz");
    const zusatzZeilen = Array.prototype.filter.call(
      alleZeilen, zeile => zeile !== notizZeile);

    /* Passt die Zeitspanne nicht in die Spaltenbreite, bleibt nur die
       Anfangszeit stehen.

       Vorher wurde sie einfach abgeschnitten - auf dem Handy stand dann
       "08:00-09:3" da. Eine halbe Endzeit ist schlimmer als gar keine: sie
       sieht aus wie eine Angabe und ist doch keine. Die Anfangszeit allein
       ist vollstaendig und richtig, und genau sie war der Grund, die Zeit
       ueberhaupt in jedes Kaestchen zu schreiben - 9:45 liest man am
       Stundenraster nicht ab. */
    const zeitZeile = kasten.querySelector(".kalender-termin-zeit");
    const endzeit = zeitZeile && zeitZeile.querySelector(".kalender-zeit-ende");
    if (endzeit) {
      endzeit.hidden = false;
      if (zeitZeile.scrollWidth > zeitZeile.clientWidth + 1) endzeit.hidden = true;
    }

    const zeilenHoehe =
      parseFloat(getComputedStyle(titel).lineHeight) || 14;

    /* Wie viel Platz bleibt dem Titel?

       Naheliegend wäre "Kastenhöhe minus scrollHeight". Das geht aber
       nicht: der Kasten hat overflow:hidden, und dann ist scrollHeight nie
       kleiner als der Kasten selbst. Bei einem hohen Kästchen mit wenig
       Inhalt kommt so immer null heraus – gemessen wurde beim Ausprobieren
       genau eine Zeile, auch in einem 208 Bildpunkte hohen Kasten.

       Also andersherum: die Geschwister des Titels einzeln messen und von
       der Innenhöhe abziehen. Die kennt der Browser exakt. */
    const kastenStil = getComputedStyle(kasten);
    function platzFuerTitel() {
      let belegt = parseFloat(kastenStil.paddingTop)
                 + parseFloat(kastenStil.paddingBottom);
      for (const geschwister of kasten.children) {
        if (geschwister === titel || geschwister.hidden) continue;
        belegt += geschwister.getBoundingClientRect().height;
      }
      return kasten.clientHeight - belegt;
    }

    /* Angestrebt werden zwei Titelzeilen, nicht nur eine.

       Der Grund ist der Anlass für diesen ganzen Umbau: "34 - Schlüssel-
       kompetenzen V" auf einer Zeile ist "34 - Schlüsselkompe…" und damit
       kaum von einem anderen Fach zu unterscheiden. Zwei Zeilen reichen für
       fast jeden Modulnamen.

       Bezahlt wird das mit der Raumzeile, die dann weichen muss. Im Kalender
       sucht man den Termin, nicht den Raum – und wer ihn braucht, tippt das
       Kästchen an oder schaut in die Liste, wo er immer steht. */
    let naechste = 0;
    while (platzFuerTitel() < zeilenHoehe * 2 && naechste < zusatzZeilen.length) {
      zusatzZeilen[naechste].hidden = true;
      naechste++;
    }

    /* Die Notiz darf zwei Zeilen haben – aber nicht auf Kosten des Titels.

       Auf dem Handy sind die Kästchen schmal, und eine zweizeilige Notiz
       drückte den Titel auf "Natio-…". Damit weiß man zwar, was man sich
       notiert hat, aber nicht mehr, wozu. Also der Reihe nach nachgeben:
       erst die zweite Notizzeile, dann die zweite Titelzeile, und erst
       ganz zuletzt die Notiz selbst. Das ✎ in der Zeitzeile bleibt dann
       stehen und sagt wenigstens, dass es eine gibt. */
    if (notizZeile) {
      notizZeile.style.webkitLineClamp = "2";
      if (platzFuerTitel() < zeilenHoehe * 2) notizZeile.style.webkitLineClamp = "1";
      if (platzFuerTitel() < zeilenHoehe) notizZeile.hidden = true;
    }

    titel.style.webkitLineClamp =
      String(Math.max(1, Math.floor(platzFuerTitel() / zeilenHoehe)));
  }
}


/* --- Ansicht 1: Liste ---------------------------------------------------
   Ein Kasten je Tag, Termine untereinander. Gut auf schmalen Bildschirmen
   und beim schnellen Nachschauen. */

/* In der Listenansicht steht der heutige Tag oben.

   Montag und Dienstag sind am Mittwoch vorbei – und doch standen sie bis
   jetzt ganz oben, und man musste an ihnen vorbeiscrollen, um zu sehen,
   was heute ansteht. Jetzt sind sie eingeklappt, und ein Knopf darüber
   holt sie zurück.

   Das gilt nur für die LAUFENDE Woche. Blättert man zurück, will man ja
   gerade das Vergangene sehen; blättert man vor, gibt es nichts
   Vergangenes. Und nur für die Liste: im Kalender stehen die Tage
   nebeneinander, dort kostet ein vergangener Tag keinen Platz nach unten.

   heuteText lässt sich übergeben, damit der Test nicht vom Wochentag
   abhängt, an dem er läuft. */
function listeBauen(tage, heuteText) {
  const stuecke = [];
  const heute = heuteText || tagesSchluessel(new Date());

  let sichtbar = tage;
  if (tage.length > 0) {
    const montag = tagesSchluessel(montagDerWoche(tage[0].datum));
    const sonntag = tagesSchluessel(tageDazu(montagDerWoche(tage[0].datum), 6));
    const laufendeWoche = montag <= heute && heute <= sonntag;
    const vergangen = laufendeWoche
      ? tage.filter(eintrag => eintrag.schluessel < heute) : [];

    if (vergangen.length > 0) {
      const offen = vergangeneOffenFuer === montag;
      if (!offen) sichtbar = tage.filter(eintrag => eintrag.schluessel >= heute);

      stuecke.push(`
        <button type="button" class="vergangene-knopf"
                data-vergangene-umschalten="${sicher(montag)}">
          ${offen
            ? "▾ Vergangene Tage ausblenden"
            : "▸ " + vergangen.length + (vergangen.length === 1
                ? " vergangenen Tag" : " vergangene Tage")
              + " dieser Woche anzeigen"}
        </button>`);

      /* Ist heute ein freier Samstag, bleibt nach dem Einklappen nichts
         übrig. Ein leerer Bereich unter dem Knopf sähe aus wie ein Fehler. */
      if (!offen && sichtbar.length === 0) {
        stuecke.push(`<p class="leer-text">
          Für den Rest dieser Woche steht nichts mehr an.
        </p>`);
      }
    }
  }

  for (const eintrag of sichtbar) stuecke.push(tagKarteBauen(eintrag));
  return stuecke.join("");
}

/* Die Karte eines Tages: Kopf, Termine, Ganztägiges, To-dos, und im
   Bearbeiten-Modus die Knöpfe zum Anlegen. Die Listenansicht zeigt sie
   für jeden Tag, der Kalender im Tagesfenster (siehe tagesFensterZeigen).
   Eine Funktion für beide, damit Liste und Kalender nicht auseinander-
   laufen – was man in der einen kann, kann man in der anderen auch.

   mitKnoepfen: die Knöpfe zeigen, auch wenn der Bearbeiten-Modus aus ist
   (im Tagesfenster, das man ja genau dafür öffnet). */
function tagKarteBauen(eintrag, mitKnoepfen) {
  const tag = eintrag.datum;
  const termineDesTages = eintrag.termine;
  const istHeute = eintrag.istHeute;
  const knoepfe = bearbeitenModus || Boolean(mitKnoepfen);

  const kopfZusatz = termineDesTages.length === 0
    ? "frei"
    : uhrzeit(termineDesTages[0].start) + "–"
      + uhrzeit(termineDesTages[termineDesTages.length - 1].ende);

  // terminZeichnen() fragt den Bearbeiten-Modus selbst ab. Für das
  // Tagesfenster gilt er als an, solange die Karte gebaut wird.
  const vorher = bearbeitenModus;
  bearbeitenModus = knoepfe;
  const termine = termineDesTages.map(terminZeichnen).join("");
  bearbeitenModus = vorher;

  /* Ein neues To-do für genau diesen Tag wird hier geschrieben, in der
     Karte selbst. Früher entstand das Feld dafür nur im Reiter To-dos -
     aus dem Plan heraus tippte man "+ To-do für diesen Tag" und sah
     nichts. */
  const neuesTodo = offeneNotiz === "neu:" + eintrag.schluessel
    ? `<div class="termin termin-aufgabe">${notizFeldZeichnen(offeneNotiz, "", eintrag.schluessel)}</div>`
    : "";

  return `
    <div class="tag tag-wt-${tag.getDay()}${istHeute ? " tag-heute" : ""}">
      <div class="tag-kopf">
        <span class="tag-kachel"><small>${WOCHENTAGE[tag.getDay()].slice(0, 2)}</small><strong>${tag.getDate()}</strong></span>
        <span class="tag-kopf-titel">${WOCHENTAGE[tag.getDay()]}, ${datumKurz(tag)}${istHeute ? " · heute" : ""}
          <span class="tag-kopf-zusatz">${kopfZusatz}${termineDesTages.length
            ? " · " + termineDesTages.length + (termineDesTages.length === 1 ? " Termin" : " Termine") : ""}</span></span>
      </div>
      ${termineDesTages.length === 0 ? `<div class="tag-leer">Keine Veranstaltung.</div>` : termine}
      ${(eintrag.ganztags || []).map(ganztagsTerminZeichnen).join("")}
      ${eintrag.aufgaben.map(freieAufgabeZeichnen).join("")}
      ${neuesTodo}
      ${knoepfe && !neuesTodo
        ? `<div class="tag-fuss">
             <button type="button" class="notiz-neu"
                     data-aufgabe-neu="${sicher(eintrag.schluessel)}">
               + To-do für diesen Tag
             </button>
             <button type="button" class="notiz-neu"
                     data-termin-neu="${sicher(eintrag.schluessel)}">
               + Termin an diesem Tag
             </button>
           </div>`
        : ""}
    </div>`;
}

/* Alles, was an einem Tag steht, in der Form, die tagKarteBauen() und
   kalenderBauen() erwarten. */
function tagEintragBauen(datum) {
  const schluessel = tagesSchluessel(datum);
  return {
    datum: datum,
    schluessel: schluessel,
    termine: alleAngezeigtenTermine().filter(t => tagesSchluessel(t.start) === schluessel),
    aufgaben: aufgabenFuerTag(schluessel),
    ganztags: ganztagsTermineFuerTag(schluessel),
    istHeute: schluessel === tagesSchluessel(new Date()),
  };
}


/* --- Das Tagesfenster (Kalenderansicht) ---------------------------------

   Im Kalender ist in den schmalen Spalten kein Platz für Knöpfe und
   Eingabefelder. Ein Tippen auf den Tag oben öffnet deshalb ein Fenster
   mit genau der Karte, die die Listenansicht für diesen Tag zeigt – mit
   allen Knöpfen. Ein Tippen auf ein To-do im Kalender öffnet dasselbe
   Fenster, mit dem To-do gleich zum Bearbeiten. */
let tagesFensterSchluessel = "";

function tagesFensterZeigen(schluessel, zuBearbeiten) {
  tagesFensterSchluessel = schluessel;
  offeneNotiz = zuBearbeiten || null;
  tagesFensterZeichnen();
  const fenster = document.getElementById("tagHintergrund");
  if (fenster) fenster.hidden = false;
  if (zuBearbeiten) notizfeldAktivieren();
}

function tagesFensterZeichnen() {
  const inhalt = document.getElementById("tagInhalt");
  if (!inhalt || !tagesFensterSchluessel) return;
  const datum = alsDatum(tagesFensterSchluessel + "T12:00");
  const titel = document.getElementById("tagFensterTitel");
  if (titel) titel.textContent = WOCHENTAGE[datum.getDay()] + ", " + datumKurz(datum);
  inhalt.innerHTML = tagKarteBauen(tagEintragBauen(datum), true);
}

function tagesFensterSchliessen() {
  const fenster = document.getElementById("tagHintergrund");
  if (fenster) fenster.hidden = true;
  tagesFensterSchluessel = "";
  // Ein halb offenes Eingabefeld darf nicht in der Liste weiterleben.
  if (offeneNotiz) { offeneNotiz = null; wocheZeichnen(); todosZeichnen(); }
}

function terminZeichnen(termin) {
  /* Bei eigenen Terminen ist "art" immer "eigen" – das als Detail
     anzuzeigen wäre eine leere Zeile. Bei HWR-Terminen steht dort SU, SI
     oder Ü, und das sagt etwas. */
  const details = termin.eigen
    ? [termin.raum].filter(Boolean).join(" · ")
    : [termin.raum, termin.dozent, termin.art].filter(Boolean).join(" · ");

  return `
    <div class="termin${termin.eigen ? " termin-eigen" : ""}${termin.arbeit ? " termin-arbeit" : ""}"${
      termin.eigen ? ` data-termin-bearbeiten="${sicher(termin.id)}"` : ""}>
      <div class="termin-zeit"><strong>${uhrzeit(termin.start)}</strong><span>${uhrzeit(termin.ende)}</span></div>
      <div class="termin-inhalt">
        <div class="termin-titel">${sicher(termin.titel)}</div>
        <div class="termin-details">${sicher(details)}</div>
        ${termin.anmerkung
          ? `<div class="termin-anmerkung">${sicher(termin.anmerkung)}</div>`
          : ""}
        ${termin.korrektur
          ? `<div class="termin-korrektur">✎ ${sicher(termin.korrektur)}</div>`
          : ""}
        ${notizZeichnen(termin)}
        ${modulnotizenZeichnen(termin, termin.id)}
        ${terminZettelZeile(termin)}
        ${terminKnoepfeZeichnen(termin)}
      </div>
    </div>`;
}


/* --- Eigene Notizen ------------------------------------------------------

   Für alles, was nicht im HWR-System steht: "heute online", "Abgabe bis
   Freitag", "fällt aus". Ein Klick auf die Notiz öffnet sie zum Bearbeiten.
   ---------------------------------------------------------------------- */

/* Liest die Notizen und bringt sie auf das aktuelle Format.

   In der ersten Fassung war eine Notiz einfach ein Text. Jetzt ist sie ein
   kleines Objekt mit Text und Häkchen: { text: "...", erledigt: false }.
   Damit vorhandene Notizen beim Umstieg nicht verschwinden, wird die alte
   Schreibweise hier stillschweigend umgewandelt. */
function notizenLaden() {
  try {
    const roh = localStorage.getItem(SPEICHER_NOTIZEN);
    const gelesen = roh ? JSON.parse(roh) : {};
    const ergebnis = {};
    for (const kennung of Object.keys(gelesen)) {
      const wert = gelesen[kennung];
      if (typeof wert === "string") {
        ergebnis[kennung] = { text: wert, erledigt: false, wichtig: false,
                              geaendert: 0 };
      } else if (wert && typeof wert.text === "string") {
        ergebnis[kennung] = {
          text: wert.text,
          erledigt: Boolean(wert.erledigt),
          // Fehlt das Feld, ist die Notiz aus einer älteren Fassung.
          wichtig: Boolean(wert.wichtig),
          /* Wann diese Notiz zuletzt angefasst wurde – der Schiedsrichter
             beim Geräteabgleich. Notizen aus der Zeit davor bekommen eine 0
             und verlieren damit gegen jede Fassung, die seither irgendwo
             bearbeitet wurde. Genau richtig: die 0 heißt "unbekannt alt". */
          geaendert: Number(wert.geaendert) || 0,
        };
      }
    }
    return ergebnis;
  } catch (fehler) {
    return {};
  }
}

/* Der Text einer Notiz, oder "" wenn es keine gibt. Spart überall die
   Prüfung, ob der Eintrag überhaupt existiert. */
function notizText(kennung) {
  return notizen[kennung] ? notizen[kennung].text : "";
}

function notizErledigt(kennung) {
  return Boolean(notizen[kennung] && notizen[kennung].erledigt);
}

/* Ist dieser Eintrag als wichtig markiert? Funktioniert für beide Sorten –
   Notizen an Vorlesungen wie freie Aufgaben. */
function istWichtig(kennung) {
  if (kennung.indexOf("eigen-") === 0) {
    const aufgabe = aufgabeZuKennung(kennung);
    return Boolean(aufgabe && aufgabe.wichtig);
  }
  return Boolean(notizen[kennung] && notizen[kennung].wichtig);
}

function erledigtUmschalten(kennung) {
  if (!notizen[kennung]) return;
  notizen[kennung].erledigt = !notizen[kennung].erledigt;
  notizen[kennung].geaendert = Abgleich.jetzt();
  notizenSpeichern();
}

function notizenSpeichern() {
  try {
    localStorage.setItem(SPEICHER_NOTIZEN, JSON.stringify(notizen));
  } catch (fehler) {
    // Der Browser kann das Speichern verweigern, etwa im privaten Modus.
    // Dann steht die Notiz noch auf dem Bildschirm, ist aber nach dem
    // Neuladen weg. Besser als ein Absturz.
  }
  Abgleich.anstossen();
}

/* Setzt oder entfernt eine Notiz. Ein leerer Text löscht sie – so braucht es
   keinen eigenen Löschweg für "ich hab mich vertippt". */
function notizSetzen(kennung, text, wichtig) {
  const sauber = (text || "").trim();
  if (sauber) {
    // Ein vorhandenes Häkchen bleibt erhalten, wenn nur der Text geändert wird.
    notizen[kennung] = {
      text: sauber,
      erledigt: notizErledigt(kennung),
      wichtig: wichtig === undefined ? istWichtig(kennung) : Boolean(wichtig),
      geaendert: Abgleich.jetzt(),
    };
    // Schreibt man an derselben Stelle wieder etwas hin, ist der Grabstein
    // hinfällig. Bliebe er stehen, würde er die neue Notiz beim Abgleich
    // gleich wieder beerdigen.
    grabsteinEntfernen(kennung);
  } else {
    delete notizen[kennung];
    grabsteinSetzen(kennung);
  }
  notizenSpeichern();
}

/* --- Erinnerungen --------------------------------------------------------

   Eine Erinnerung besteht aus zwei Feldern, und das hat einen Grund:

     erinnerungVorgabe  "vortag18"           – was du ausgewählt hast
     erinnerung         "2026-09-24T18:00"   – wann das konkret ist

   Gespeichert wird beides. Die Vorgabe, damit die Auswahl beim nächsten
   Öffnen wieder dasteht und damit die Erinnerung MITWANDERT, wenn du das
   Fälligkeitsdatum verschiebst. Der ausgerechnete Zeitpunkt, damit der
   Server nichts rechnen muss: er vergleicht zwei Zeichenketten, fertig.

   Die Alternative wäre gewesen, nur die Vorgabe zu speichern und den
   Server rechnen zu lassen. Dann stünde dieselbe Rechnerei zweimal da –
   einmal hier in JavaScript, einmal in TypeScript auf dem Server – und
   liefe beim nächsten Umbau auseinander. Dass eine Erinnerung ein paar
   Zeichen mehr Platz braucht, ist der bessere Preis.

   Die Zeitangabe ist ORTSZEIT ohne Zeitzone: "2026-09-24T18:00" heißt
   18 Uhr in Berlin. Der Server vergleicht sie mit der Berliner Zeit im
   selben Format. Damit gibt es die Sommerzeit an dieser Stelle gar nicht
   erst – wer in UTC rechnet, muss zweimal im Jahr richtig liegen.
   ------------------------------------------------------------------------ */

/* Für Dinge mit Tag, aber ohne Uhrzeit: To-dos und ganztägige Termine.
   "Eine Stunde vorher" ergibt dort nichts – vor wann? */
const ERINNERUNG_TAG = [
  ["", "Keine Erinnerung"],
  ["tag9", "Am Tag, 9:00"],
  ["tag18", "Am Tag, 18:00"],
  ["vortag18", "Am Vortag, 18:00"],
  ["3tage18", "3 Tage vorher, 18:00"],
  ["woche18", "1 Woche vorher, 18:00"],
];

/* Für Dinge mit Uhrzeit: eigene Termine. */
const ERINNERUNG_UHRZEIT = [
  ["", "Keine Erinnerung"],
  ["15min", "15 Minuten vorher"],
  ["1std", "1 Stunde vorher"],
  ["3std", "3 Stunden vorher"],
  ["1tag", "1 Tag vorher, gleiche Zeit"],
  ["vortag18", "Am Vortag, 18:00"],
  ["woche18", "1 Woche vorher, 18:00"],
];

function erinnerungBeschriftung(vorgabe) {
  const alle = ERINNERUNG_TAG.concat(ERINNERUNG_UHRZEIT);
  for (const eintrag of alle) {
    if (eintrag[0] === vorgabe) return eintrag[1];
  }
  return "";
}

/* Rechnet aus, wann erinnert wird.

   bezug ist "2026-09-25" (ein To-do) oder "2026-09-25T14:00" (ein Termin).
   Kommt nichts Sinnvolles heraus, ist das Ergebnis leer – dann gibt es
   eben keine Erinnerung, statt einer zu einem erfundenen Zeitpunkt.

   Tage und Minuten werden getrennt gerechnet und nie vermischt. Das ist
   der Trick gegen die Sommerzeit: "einen Tag früher" verschiebt nur das
   Datum und lässt die Uhrzeit stehen, "eine Stunde früher" nur die
   Uhrzeit. Würde man beides über einen Zeitstempel rechnen, verschöbe
   sich zweimal im Jahr die Uhrzeit um eine Stunde. */
function erinnerungZeitpunkt(vorgabe, bezug) {
  if (!vorgabe || !bezug || bezug.length < 10) return "";

  const datum = bezug.slice(0, 10);
  const zeit = bezug.length >= 16 ? bezug.slice(11, 16) : "";

  if (vorgabe === "tag9") return datum + "T09:00";
  if (vorgabe === "tag18") return datum + "T18:00";

  const abendsVorTagen = { vortag18: 1, "3tage18": 3, woche18: 7 };
  if (Object.prototype.hasOwnProperty.call(abendsVorTagen, vorgabe)) {
    return tagVerschieben(datum, -abendsVorTagen[vorgabe]) + "T18:00";
  }

  // Gleiche Uhrzeit, einen Tag früher. Ohne Uhrzeit hilfsweise 9 Uhr.
  if (vorgabe === "1tag") {
    return tagVerschieben(datum, -1) + "T" + (zeit || "09:00");
  }

  const vorMinuten = { "15min": 15, "1std": 60, "3std": 180 };
  if (Object.prototype.hasOwnProperty.call(vorMinuten, vorgabe)) {
    // Ohne Uhrzeit gibt es keinen Bezugspunkt, von dem aus man abzieht.
    if (!zeit) return "";
    let minuten = Number(zeit.slice(0, 2)) * 60 + Number(zeit.slice(3, 5))
                - vorMinuten[vorgabe];
    let tag = datum;
    // Über Mitternacht zurück: ein Termin um 00:30 minus eine Stunde.
    while (minuten < 0) {
      minuten += 1440;
      tag = tagVerschieben(tag, -1);
    }
    return tag + "T" + String(Math.floor(minuten / 60)).padStart(2, "0")
               + ":" + String(minuten % 60).padStart(2, "0");
  }

  return "";
}

/* Tage auf ein Datum rechnen, ohne über die Ortszeit zu stolpern.

   Der Umweg über 12:00 UTC ist Absicht: rechnete man ab Mitternacht,
   läge man in der Nacht der Zeitumstellung eine Stunde daneben und
   bekäme den Vortag oder den Folgetag. Mittags ist der Abstand zu beiden
   Rändern so groß, dass das nicht passieren kann. */
function tagVerschieben(datum, tage) {
  const punkt = new Date(datum + "T12:00:00Z");
  if (!isFinite(punkt.getTime())) return datum;
  punkt.setUTCDate(punkt.getUTCDate() + tage);
  return punkt.toISOString().slice(0, 10);
}

/* Die Erinnerung eines Eintrags neu ausrechnen.

   Wird bei JEDEM Speichern aufgerufen, nicht nur wenn man die Auswahl
   anfasst. Genau darin liegt der Sinn: verschiebst du ein To-do von
   Freitag auf Montag, wandert die Erinnerung mit, ohne dass du daran
   denken musst. */
function erinnerungFelder(vorgabe, bezug) {
  const sauber = erinnerungBeschriftung(vorgabe) ? vorgabe : "";
  const zeitpunkt = erinnerungZeitpunkt(sauber, bezug);
  // Lässt sich nichts ausrechnen, gilt die Erinnerung als nicht gesetzt -
  // eine Vorgabe ohne Zeitpunkt wäre ein Versprechen, das niemand einlöst.
  if (!zeitpunkt) return { erinnerungVorgabe: "", erinnerung: "" };
  return { erinnerungVorgabe: sauber, erinnerung: zeitpunkt };
}

/* Lesbar für die Anzeige: "Am Vortag, 18:00 · Mi 24.09., 18:00". */
function erinnerungLesbar(eintrag) {
  if (!eintrag || !eintrag.erinnerung) return "";
  const beschriftung = erinnerungBeschriftung(eintrag.erinnerungVorgabe);
  const wann = zeitpunktLesbar(eintrag.erinnerung);
  return beschriftung ? beschriftung + " · " + wann : wann;
}

/* Die Schnellwahl beim Fälligkeitsdatum.

   Ein Datumsfeld ist auf dem Handy drei Drehrädchen. "Morgen" ist aber
   das, was man in neun von zehn Fällen meint – dafür sollte man nicht
   durch einen Kalender blättern müssen. */
const DATUM_SCHNELL = [
  ["heute", "Heute"],
  ["morgen", "Morgen"],
  ["uebermorgen", "Übermorgen"],
  ["montag", "Nächster Montag"],
  // Seit 16.11.2026: leert das Feld. Ein To-do ohne Fälligkeitstag.
  ["ohne", "Ohne Datum"],
];

function datumSchnellRechnen(name, heuteText) {
  const heute = heuteText || tagesSchluessel(new Date());
  if (name === "ohne") return "";
  if (name === "heute") return heute;
  if (name === "morgen") return tagVerschieben(heute, 1);
  if (name === "uebermorgen") return tagVerschieben(heute, 2);

  /* "Nächster Montag" heißt immer der KOMMENDE, nie heute.

     Steht man an einem Montag und tippt darauf, ist eine Aufgabe für
     heute nicht gemeint – dafür gibt es den Knopf daneben. Also immer
     mindestens ein Tag Abstand, höchstens sieben. */
  if (name === "montag") {
    const wochentag = new Date(heute + "T12:00:00Z").getUTCDay();  // 0 = So
    const bisMontag = ((8 - wochentag) % 7) || 7;
    return tagVerschieben(heute, bisMontag);
  }
  return heute;
}


/* --- Freie Aufgaben ------------------------------------------------------

   Alles, was an einem Tag zu tun ist, ohne zu einer Vorlesung zu gehören.
   ---------------------------------------------------------------------- */

function aufgabenLaden() {
  try {
    const roh = localStorage.getItem(SPEICHER_AUFGABEN);
    const gelesen = roh ? JSON.parse(roh) : [];
    if (!Array.isArray(gelesen)) return [];
    // Nur brauchbare Einträge übernehmen – eine kaputte Zeile soll nicht
    // die ganze Liste unbenutzbar machen.
    return gelesen
      .filter(a => a && typeof a.text === "string" && typeof a.datum === "string")
      .map(a => ({
        id: String(a.id || neueAufgabenKennung()),
        text: a.text,
        datum: a.datum,
        erledigt: Boolean(a.erledigt),
        wichtig: Boolean(a.wichtig),
        erinnerungVorgabe: typeof a.erinnerungVorgabe === "string"
                             ? a.erinnerungVorgabe : "",
        erinnerung: typeof a.erinnerung === "string" ? a.erinnerung : "",
        // Siehe notizenLaden() – 0 heißt "von vor dem Geräteabgleich".
        geaendert: Number(a.geaendert) || 0,
      }));
  } catch (fehler) {
    return [];
  }
}

function aufgabenSpeichern() {
  try {
    localStorage.setItem(SPEICHER_AUFGABEN, JSON.stringify(aufgaben));
  } catch (fehler) { /* siehe notizenSpeichern() */ }
  Abgleich.anstossen();
}


/* --- Grabsteine ----------------------------------------------------------

   Warum es sie gibt, steht bei SPEICHER_GRABSTEINE weiter oben.
   ---------------------------------------------------------------------- */

function grabsteineLaden() {
  try {
    const roh = localStorage.getItem(SPEICHER_GRABSTEINE);
    const gelesen = roh ? JSON.parse(roh) : {};
    if (!gelesen || typeof gelesen !== "object") return {};
    const ergebnis = {};
    for (const kennung of Object.keys(gelesen)) {
      const zeitpunkt = Number(gelesen[kennung]);
      if (isFinite(zeitpunkt) && zeitpunkt > 0) ergebnis[kennung] = zeitpunkt;
    }
    return ergebnis;
  } catch (fehler) {
    return {};
  }
}

function grabsteineSpeichern() {
  try {
    localStorage.setItem(SPEICHER_GRABSTEINE, JSON.stringify(grabsteine));
  } catch (fehler) { /* siehe notizenSpeichern() */ }
}

function grabsteinSetzen(kennung) {
  grabsteine[kennung] = Abgleich.jetzt();
  grabsteineSpeichern();
}

/* --- Eigene Termine ------------------------------------------------------

   Der Schritt vom Stundenplan zum Planer. Alles hier betrifft Termine, die
   du selbst einträgst – die HWR-Termine kommen unverändert aus
   daten/plan.js und werden nie angefasst.
   ---------------------------------------------------------------------- */

function eigeneTermineLaden() {
  try {
    const roh = localStorage.getItem(SPEICHER_TERMINE);
    const gelesen = roh ? JSON.parse(roh) : [];
    if (!Array.isArray(gelesen)) return [];
    return gelesen
      .filter(t => t && typeof t.titel === "string" && typeof t.start === "string")
      .map(t => ({
        id: String(t.id || neueTerminKennung()),
        titel: t.titel,
        start: t.start,
        // Ohne Ende wäre der Termin im Kalender nicht zeichenbar. Eine
        // Stunde ist die Annahme, die am seltensten stört.
        ende: typeof t.ende === "string" && t.ende ? t.ende : stundeSpaeter(t.start),
        ganztags: Boolean(t.ganztags),
        ort: typeof t.ort === "string" ? t.ort : "",
        notiz: typeof t.notiz === "string" ? t.notiz : "",
        wichtig: Boolean(t.wichtig),
        urlaub: Boolean(t.urlaub),
        erinnerungVorgabe: typeof t.erinnerungVorgabe === "string"
                             ? t.erinnerungVorgabe : "",
        erinnerung: typeof t.erinnerung === "string" ? t.erinnerung : "",
        geaendert: Number(t.geaendert) || 0,
      }));
  } catch (fehler) {
    return [];
  }
}

function eigeneTermineSpeichern() {
  try {
    localStorage.setItem(SPEICHER_TERMINE, JSON.stringify(eigeneTermine));
  } catch (fehler) { /* siehe notizenSpeichern() */ }
  Abgleich.anstossen();
}

function neueTerminKennung() {
  return "termin-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
}

/* Eine Stunde auf eine Zeitangabe draufrechnen, ohne die Form zu verlieren.

   Über Date zu gehen wäre der naheliegende Weg, birgt aber die
   Zeitumstellung: am letzten Oktobersonntag hat ein Tag 25 Stunden, und
   ein Termin um 02:30 rutscht dann auf eine Uhrzeit, die es zweimal gibt.
   Hier wird deshalb schlicht auf der Uhr gerechnet – der Kalender zeigt
   ohnehin Ortszeit an. */
function stundeSpaeter(zeitangabe) {
  const stunde = Number(zeitangabe.slice(11, 13));
  if (!isFinite(stunde)) return zeitangabe;
  if (stunde >= 23) return zeitangabe.slice(0, 11) + "23:59";
  return zeitangabe.slice(0, 11)
       + String(stunde + 1).padStart(2, "0") + zeitangabe.slice(13, 16);
}

function terminZuEigenerKennung(kennung) {
  return eigeneTermine.filter(t => t.id === kennung)[0] || null;
}

/* Legt einen Termin an oder ändert ihn. Ein leerer Titel löscht ihn –
   dieselbe Regel wie bei Notizen und Aufgaben, damit man sich nur eine
   merken muss. */
function terminSetzen(kennung, felder) {
  const titel = (felder.titel || "").trim();

  if (!titel) {
    eigeneTermine = eigeneTermine.filter(t => t.id !== kennung);
    grabsteinSetzen(kennung);
    eigeneTermineSpeichern();
    return;
  }

  const vorhandener = terminZuEigenerKennung(kennung);
  const neuer = {
    id: kennung,
    titel: titel,
    start: felder.start,
    ende: felder.ende || stundeSpaeter(felder.start),
    ganztags: Boolean(felder.ganztags),
    ort: (felder.ort || "").trim(),
    notiz: (felder.notiz || "").trim(),
    wichtig: Boolean(felder.wichtig),
    /* Urlaub entsteht im Uni-Plan-Fenster. Wird er später übers normale
       Terminformular geändert, kennt das Formular das Feld nicht – dann
       bleibt es, wie es war, statt still zu verschwinden. */
    urlaub: felder.urlaub !== undefined ? Boolean(felder.urlaub)
                                        : Boolean(vorhandener && vorhandener.urlaub),
    geaendert: Abgleich.jetzt(),
  };

  /* Die Erinnerung hängt am Anfang des Termins und wird bei jedem
     Speichern neu ausgerechnet – verschiebst du den Termin, wandert sie
     mit. Bei einem ganztägigen Termin gibt es keine Uhrzeit, deshalb
     bekommt erinnerungZeitpunkt() nur das Datum zu sehen. */
  Object.assign(neuer, erinnerungFelder(
    felder.erinnerungVorgabe || "",
    neuer.ganztags ? neuer.start.slice(0, 10) : neuer.start));

  /* Ende vor Anfang wäre im Kalender ein Kästchen mit negativer Höhe –
     also unsichtbar. Lieber stillschweigend geraderücken als einen Termin
     anzeigen, den man nicht sieht. */
  if (!neuer.ganztags && neuer.ende <= neuer.start) {
    neuer.ende = stundeSpaeter(neuer.start);
  }

  if (vorhandener) {
    eigeneTermine = eigeneTermine.map(t => (t.id === kennung ? neuer : t));
  } else {
    eigeneTermine.push(neuer);
  }
  grabsteinEntfernen(kennung);
  eigeneTermineSpeichern();
}

/* Bringt eigene Termine in dieselbe Form wie die HWR-Termine.

   Das ist der Kniff, der den ganzen Umbau klein hält: Listenansicht,
   Kalenderraster, Überlappungsrechnung und das Detailfenster arbeiten
   alle mit dieser einen Form. Wer sie bedient, wird von allen vier
   gezeichnet, ohne dass dort auch nur eine Zeile geändert werden müsste.

   Das Feld "eigen" unterscheidet sie trotzdem – für die Farbe und dafür,
   dass der Fächerfilter sie nicht wegnimmt. */
function eigeneTermineAlsPlan() {
  return eigeneTermine.filter(t => !t.ganztags).map(t => ({
    id: t.id,
    start: t.start,
    ende: t.ende,
    titel: t.titel,
    raum: t.ort || "",
    dozent: "",
    anmerkung: t.notiz || "",
    art: "eigen",
    gruppe: "",
    eigen: true,
    wichtig: Boolean(t.wichtig),
  }));
}

function ganztagsTermineFuerTag(tagesschluessel) {
  return eigeneTermine.filter(
    t => t.ganztags && t.start.slice(0, 10) <= tagesschluessel
                    && (t.ende || t.start).slice(0, 10) >= tagesschluessel);
}

/* Alles, was in Plan und Kalender erscheinen soll: HWR plus deine eigenen.

   Der Fächerfilter greift nur in sichtbareTermine() und damit nur auf die
   HWR-Termine. Ein eigener Termin soll nicht verschwinden, weil ein Fach
   abgewählt wurde, mit dem er nichts zu tun hat. */
function alleAngezeigtenTermine() {
  return sichtbareTermine().concat(eigeneTermineAlsPlan(), arbeitsTermine())
    .sort((a, b) => a.start.localeCompare(b.start));
}

/* --- Das Notizbuch -------------------------------------------------------

   Freie Notizen, die für sich stehen, und die Verknüpfungen von dort zu
   Terminen, Modulen und anderen Notizen.

   Ein Verweis ist eine Zeichenkette mit einem Doppelpunkt darin:

     "termin:sked.de1200309"   genau diese eine Veranstaltung
     "fach:34 - Schlüsselkompetenzen V"   das ganze Modul, alle Termine
     "zettel:zettel-1789…"     eine andere Notiz

   Warum eine Zeichenkette und kein Objekt mit zwei Feldern? Weil der
   Abgleich jeden Eintrag als Text abdrückt, um bei gleichem Zeitstempel
   entscheiden zu können, welche Fassung gewinnt. Ein verschachteltes
   Objekt würde dort als "[object Object]" landen und zwei verschiedene
   Verweise sähen gleich aus.

   Die Liste wird immer sortiert gespeichert. Aus demselben Grund: sonst
   hinge das Ergebnis des Abgleichs davon ab, in welcher Reihenfolge man
   die Verknüpfungen angetippt hat.
   ------------------------------------------------------------------------ */

function zettelLaden() {
  try {
    const roh = localStorage.getItem(SPEICHER_ZETTEL);
    const gelesen = roh ? JSON.parse(roh) : [];
    if (!Array.isArray(gelesen)) return [];
    return gelesen.filter(z => z && typeof z.id === "string")
                  .map(zettelGeraderuecken);
  } catch (fehler) {
    return [];
  }
}

/* Bringt einen gelesenen Zettel auf die Form, mit der der Rest arbeitet.

   Steht an einer Stelle und nicht an fünf: ein Zettel kommt aus dem
   Browserspeicher, aus dem Abgleich oder aus dem Formular, und in allen
   drei Fällen soll hinterher dasselbe herauskommen. */
function zettelGeraderuecken(roh) {
  /* position: die Stelle in der Liste, die du von Hand festgelegt hast
     (kleiner = weiter oben). null heißt: noch nie verschoben – solche
     Notizen stehen oben, die jüngste zuerst. So landet eine neue Notiz
     ganz oben, ohne dass alle anderen umnummeriert werden müssen. */
  const position = roh.position === null || roh.position === undefined || roh.position === ""
    ? null : Number(roh.position);
  return {
    id: String(roh.id),
    text: typeof roh.text === "string" ? roh.text : "",
    verweise: verweiseSaeubern(roh.verweise),
    wichtig: Boolean(roh.wichtig),
    angeheftet: roh.angeheftet === true || roh.angeheftet === "true",
    // Ausgeblendet (seit 22.10.2026): steht nur noch im zugeklappten
    // Bereich unten im Notizbuch, sonst nirgends.
    ausgeblendet: roh.ausgeblendet === true || roh.ausgeblendet === "true",
    position: isFinite(position) ? position : null,
    geaendert: Number(roh.geaendert) || 0,
  };
}

function verweiseSaeubern(liste) {
  if (!Array.isArray(liste)) return [];
  const gesehen = {};
  const sauber = [];
  for (const eintrag of liste) {
    if (typeof eintrag !== "string") continue;
    const wert = eintrag.trim();
    // Ohne Doppelpunkt fehlt die Art - damit ist der Verweis unbrauchbar.
    if (wert.indexOf(":") < 1) continue;
    if (gesehen[wert]) continue;
    gesehen[wert] = true;
    sauber.push(wert);
  }
  return sauber.sort();
}

function zettelSpeichern() {
  try {
    localStorage.setItem(SPEICHER_ZETTEL, JSON.stringify(zettel));
  } catch (fehler) { /* siehe notizenSpeichern() */ }
  Abgleich.anstossen();
}

/* Eine Kennung für eine neue Notiz.

   "zettel-" und nicht "notiz-": an "notiz" hängt im Abgleich schon die
   Notiz am Termin, und die hat eine ganz andere Form. Dieselbe Falle wie
   bei "eigen-" und "termin-", siehe SPEICHER_TERMINE. */
function neueZettelKennung() {
  return "zettel-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
}

function zettelZuKennung(kennung) {
  return zettel.filter(z => z.id === kennung)[0] || null;
}

/* Die Überschrift einer Notiz ist ihre erste Zeile.

   So macht es die Notizen-App von Apple auch, und es erspart ein zweites
   Eingabefeld. Wer eine Überschrift will, schreibt sie einfach zuerst;
   wer nur schnell etwas hinwirft, bekommt trotzdem eine brauchbare Zeile
   in der Übersicht. */
function zettelTitel(z) {
  if (!z) return "";
  const zeilen = String(z.text || "").split("\n");
  for (const zeile of zeilen) {
    const sauber = zeile.trim();
    if (sauber) return sauber.length > 90 ? sauber.slice(0, 90) + "…" : sauber;
  }
  return "Ohne Titel";
}

/* Zerlegt den Text in Überschrift und Rest.

   Im Fenster stehen zwei Felder: oben eine fette Zeile für die
   Überschrift, darunter der Fließtext. Gespeichert wird trotzdem EIN
   Text, in dem die erste Zeile die Überschrift ist – so wie in der
   Notizen-App von Apple.

   Warum nicht zwei Felder auch im Speicher? Weil es dieselbe Notiz
   bliebe, nur mit einem Feld mehr, das durch den Abgleich muss und das
   ältere Geräte nicht kennen. Und weil eine Notiz ohne Überschrift dann
   eine leere Überschrift hätte statt einfach keine.

   Die Zerlegung ist umkehrbar: was hier auseinandergeht, fügt
   zettelZusammensetzen() genau so wieder zusammen. Ohne das wanderte beim
   Öffnen und Schließen jedes Mal eine Zeile nach oben. */
function zettelTeile(text) {
  const zeilen = String(text || "").split("\n");
  let i = 0;
  while (i < zeilen.length && !zeilen[i].trim()) i++;
  if (i >= zeilen.length) return { titel: "", rest: "" };
  return {
    titel: zeilen[i].trim(),
    rest: zeilen.slice(i + 1).join("\n").replace(/^\n+/, ""),
  };
}

function zettelZusammensetzen(titel, rest) {
  const kopf = String(titel || "").replace(/[\r\n]+/g, " ").trim();
  const koerper = String(rest || "");
  if (!kopf) return koerper.trim();
  if (!koerper.trim()) return kopf;
  return kopf + "\n\n" + koerper.replace(/^\n+/, "");
}

/* Alles nach der Überschrift, in einer Zeile, für die Übersicht. */
function zettelVorschau(z) {
  if (!z) return "";
  const zeilen = String(z.text || "").split("\n");
  let uebersprungen = false;
  const rest = [];
  for (const zeile of zeilen) {
    if (!uebersprungen) {
      if (zeile.trim()) uebersprungen = true;
      continue;
    }
    if (zeile.trim()) rest.push(zeile.trim());
  }
  const text = rest.join(" · ");
  return text.length > 160 ? text.slice(0, 160) + "…" : text;
}

/* Legt eine Notiz an oder ändert sie. Leerer Text UND keine Verknüpfung
   löscht sie – dieselbe Regel wie bei Notizen, Aufgaben und Terminen.

   Anders als dort zählt hier auch die Verknüpfung: eine Notiz, die nur aus
   "gehört zu diesem Termin" besteht, ist zwar seltsam, aber sie ist etwas,
   das jemand absichtlich angelegt hat. Sie stillschweigend wegzuwerfen
   wäre schlechter als sie leer stehen zu lassen. */
function zettelSetzen(kennung, felder) {
  const text = String((felder && felder.text) || "").trim();
  const verweise = verweiseSaeubern(felder && felder.verweise);

  if (!text && verweise.length === 0) {
    zettel = zettel.filter(z => z.id !== kennung);
    grabsteinSetzen(kennung);
    zettelSpeichern();
    return;
  }

  const vorhandener = zettelZuKennung(kennung);
  const warAngeheftet = Boolean(vorhandener && vorhandener.angeheftet);
  const angeheftet = felder && felder.angeheftet !== undefined
                       ? Boolean(felder.angeheftet) : warAngeheftet;
  const neuer = zettelGeraderuecken({
    id: kennung,
    text: text,
    verweise: verweise,
    wichtig: felder && felder.wichtig !== undefined
               ? Boolean(felder.wichtig)
               : Boolean(vorhandener && vorhandener.wichtig),
    angeheftet: angeheftet,
    ausgeblendet: felder && felder.ausgeblendet !== undefined
                    ? Boolean(felder.ausgeblendet)
                    : Boolean(vorhandener && vorhandener.ausgeblendet),
    /* Wer angeheftet oder abgelöst wird, wechselt den Abschnitt und
       steht dort zuerst oben. Die alte Stelle gälte in der anderen Liste
       nichts mehr. */
    position: angeheftet !== warAngeheftet ? null : (vorhandener ? vorhandener.position : null),
    geaendert: Abgleich.jetzt(),
  });

  if (vorhandener) zettel = zettel.map(z => z.id === kennung ? neuer : z);
  else zettel.push(neuer);

  // Siehe notizSetzen(): ein Grabstein an derselben Kennung ist jetzt falsch.
  grabsteinEntfernen(kennung);
  zettelSpeichern();
}

/* Die Notizen, sortiert wie man sie sucht: zuletzt angefasste zuerst,
   Wichtiges ganz oben. */
/* Angeheftete zuerst. Innerhalb eines Abschnitts gilt die Reihenfolge,
   die du durch Ziehen festgelegt hast; Notizen ohne feste Stelle (neu,
   noch nie verschoben) stehen davor, die jüngste zuerst.

   Früher kam "wichtig" nach oben. Seit man selbst sortieren kann, würde
   das jede von Hand gewählte Reihenfolge durcheinanderwerfen – den Platz
   ganz oben regelt jetzt das Anheften. */
function zettelSortiert() {
  return zettel.slice().sort((a, b) => {
    if (a.angeheftet !== b.angeheftet) return a.angeheftet ? -1 : 1;
    const aFrei = a.position === null, bFrei = b.position === null;
    if (aFrei !== bFrei) return aFrei ? -1 : 1;
    if (!aFrei && a.position !== b.position) return a.position - b.position;
    return (Number(b.geaendert) || 0) - (Number(a.geaendert) || 0);
  });
}

/* Legt die Reihenfolge eines Abschnitts fest: kennungen in der neuen
   Folge, von oben nach unten. Nur Notizen, deren Stelle sich wirklich
   ändert, bekommen einen neuen Zeitstempel – sonst zöge ein einziges
   Verschieben sämtliche Notizen durch den Abgleich. */
function zettelReihenfolgeSetzen(kennungen) {
  const jetzt = Abgleich.jetzt();
  let geaendert = false;
  kennungen.forEach((kennung, stelle) => {
    const z = zettelZuKennung(kennung);
    if (!z || z.position === stelle) return;
    z.position = stelle;
    z.geaendert = jetzt;
    geaendert = true;
  });
  if (geaendert) zettelSpeichern();
  return geaendert;
}

/* Die Notizen ohne die ausgeblendeten - für alles, was Notizen zeigt:
   Liste, Übersicht, Terminfenster. Nur der Bereich "Ausgeblendet" unten
   im Notizbuch und das Verknüpfen arbeiten mit allen. */
function zettelSichtbar() {
  return zettelSortiert().filter(z => !z.ausgeblendet);
}

function zettelAusblendenUmschalten(kennung) {
  const z = zettelZuKennung(kennung);
  if (!z) return;
  zettelSetzen(kennung, { text: z.text, verweise: z.verweise, wichtig: z.wichtig,
                          angeheftet: z.angeheftet, ausgeblendet: !z.ausgeblendet });
}

function zettelAnheftenUmschalten(kennung) {
  const z = zettelZuKennung(kennung);
  if (!z) return;
  zettelSetzen(kennung, { text: z.text, verweise: z.verweise, wichtig: z.wichtig,
                          angeheftet: !z.angeheftet });
}


/* --- Der Einkaufszettel -------------------------------------------------

   Eine Liste zum Abhaken, oben im Notizbuch angeheftet. Jeder Artikel ist
   ein eigener Eintrag im Abgleich und nicht eine Zeile in einem großen
   Text: hakt man im Laden auf dem Handy "Milch" ab, während am Laptop
   "Brot" dazukommt, bleibt beides erhalten. Ein einziger Text würde beim
   Zusammenführen eine der beiden Änderungen verlieren.

   Der Text steht im Feld "inhalt", nicht "text" – aus demselben Grund wie
   beim Notizbuch (siehe abgleichSammeln): eine ältere Fassung der App
   machte aus einem Eintrag mit "text" sonst eine Notiz an einem Termin. */
const SPEICHER_EINKAUF = "stundenplan.einkauf";
let einkauf = [];

function einkaufGeraderuecken(roh) {
  return {
    id: String(roh.id),
    text: typeof roh.text === "string" ? roh.text : "",
    erledigt: roh.erledigt === true || roh.erledigt === "true",
    angelegt: Number(roh.angelegt) || Number(roh.geaendert) || 0,
    geaendert: Number(roh.geaendert) || 0,
  };
}

function einkaufLaden() {
  try {
    const roh = JSON.parse(localStorage.getItem(SPEICHER_EINKAUF) || "[]");
    return Array.isArray(roh)
      ? roh.filter(p => p && typeof p.id === "string" && p.text).map(einkaufGeraderuecken) : [];
  } catch (fehler) {
    return [];
  }
}

function einkaufSpeichern() {
  try { localStorage.setItem(SPEICHER_EINKAUF, JSON.stringify(einkauf)); }
  catch (fehler) { /* siehe notizenSpeichern() */ }
  Abgleich.anstossen();
}

/* Offenes in der Reihenfolge, in der es aufgeschrieben wurde; Gekauftes
   darunter, zuletzt Abgehaktes zuerst. */
function einkaufSortiert() {
  const offen = einkauf.filter(p => !p.erledigt).sort((a, b) => a.angelegt - b.angelegt);
  const gekauft = einkauf.filter(p => p.erledigt).sort((a, b) => b.geaendert - a.geaendert);
  return { offen, gekauft };
}

function einkaufHinzufuegen(text) {
  const sauber = String(text || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!sauber) return false;
  const jetzt = Abgleich.jetzt();
  const kennung = "einkauf-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
  einkauf.push({ id: kennung, text: sauber, erledigt: false, angelegt: jetzt, geaendert: jetzt });
  grabsteinEntfernen(kennung);
  einkaufSpeichern();
  return true;
}

function einkaufUmschalten(kennung) {
  const posten = einkauf.filter(p => p.id === kennung)[0];
  if (!posten) return;
  posten.erledigt = !posten.erledigt;
  posten.geaendert = Abgleich.jetzt();
  einkaufSpeichern();
}

function einkaufEntfernen(kennungen) {
  const weg = new Set(kennungen);
  if (!weg.size) return;
  einkauf = einkauf.filter(p => !weg.has(p.id));
  for (const kennung of weg) grabsteinSetzen(kennung);
  einkaufSpeichern();
}

/* --- Modulnotizen ------------------------------------------------------

   Kurze Notizen zu einem Modul: "Präsi am 13.10.", "Laptop mitbringen",
   "Folien liegen im Moodle". Eine Zeile, kein Häkchen, kein Titel.

   Bewusst KEIN Eintrag im Notizbuch. Früher legte "+ Notiz" am Termin eine
   vollwertige Notiz an, die dann im Reiter Notizen zwischen den langen
   Texten stand. Für eine Zeile zum Modul war das zu viel.

   Sie hängen am Modul, also am Titel des Termins ("4 - Management -
   Controlling"), und stehen damit an jeder Vorlesung dieses Moduls - in
   der Liste, im Kalenderkästchen, im Terminfenster und unter "Heute".
   Text im Feld "inhalt", damit ältere Fassungen sie als unbekannt
   aufheben, statt eine Notiz an einem Termin daraus zu machen. */
const SPEICHER_MODULNOTIZEN = "stundenplan.modulnotizen";
let modulnotizen = [];
// An welchem Termin gerade das Feld für eine neue Modulnotiz offen ist.
let offeneModulnotiz = "";

function modulnotizGeraderuecken(roh) {
  return {
    id: String(roh.id),
    fach: typeof roh.fach === "string" ? roh.fach : "",
    text: typeof roh.text === "string" ? roh.text : "",
    angelegt: Number(roh.angelegt) || Number(roh.geaendert) || 0,
    geaendert: Number(roh.geaendert) || 0,
  };
}

function modulnotizenLaden() {
  try {
    const roh = JSON.parse(localStorage.getItem(SPEICHER_MODULNOTIZEN) || "[]");
    return Array.isArray(roh)
      ? roh.filter(n => n && typeof n.id === "string" && n.text && n.fach).map(modulnotizGeraderuecken) : [];
  } catch (fehler) {
    return [];
  }
}

function modulnotizenSpeichern() {
  try { localStorage.setItem(SPEICHER_MODULNOTIZEN, JSON.stringify(modulnotizen)); }
  catch (fehler) { /* siehe notizenSpeichern() */ }
  Abgleich.anstossen();
}

/* Die Notizen eines Moduls, in der Reihenfolge, in der sie entstanden. */
function modulnotizenFuer(fach) {
  if (!fach) return [];
  return modulnotizen.filter(n => n.fach === fach).sort((a, b) => a.angelegt - b.angelegt);
}

function modulnotizHinzufuegen(fach, text) {
  const sauber = String(text || "").replace(/\s+/g, " ").trim().slice(0, 160);
  if (!sauber || !fach) return false;
  const jetzt = Abgleich.jetzt();
  const kennung = "modulnotiz-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
  modulnotizen.push({ id: kennung, fach: fach, text: sauber, angelegt: jetzt, geaendert: jetzt });
  grabsteinEntfernen(kennung);
  modulnotizenSpeichern();
  return true;
}

function modulnotizEntfernen(kennung) {
  const vorher = modulnotizen.length;
  modulnotizen = modulnotizen.filter(n => n.id !== kennung);
  if (modulnotizen.length === vorher) return;
  grabsteinSetzen(kennung);
  modulnotizenSpeichern();
}

/* --- Gedächtnis für Claude (seit 19.10.2026) ----------------------------

   Was Claude sich über Friedrich merkt ("Cardio heißt Laufen", "arbeitet
   in Praxisphasen 8 bis 16:30"). Angelegt wird es von Claude über den
   Connector (supabase/functions/planer-mcp), hier ist es zu sehen und zu
   löschen. Eintragsart "gedaechtnis", Text in "inhalt" - wie bei den
   Modulnotizen, damit ältere Fassungen es nur aufheben. */
const SPEICHER_GEDAECHTNIS = "stundenplan.gedaechtnis";
let gedaechtnis = [];

function gedaechtnisLaden() {
  try {
    const roh = JSON.parse(localStorage.getItem(SPEICHER_GEDAECHTNIS) || "[]");
    return Array.isArray(roh) ? roh.filter(g => g && typeof g.id === "string" && g.text) : [];
  } catch (fehler) {
    return [];
  }
}

function gedaechtnisEntfernen(kennung) {
  const vorher = gedaechtnis.length;
  gedaechtnis = gedaechtnis.filter(g => g.id !== kennung);
  if (gedaechtnis.length === vorher) return;
  grabsteinSetzen(kennung);
  try { localStorage.setItem(SPEICHER_GEDAECHTNIS, JSON.stringify(gedaechtnis)); }
  catch (fehler) { /* siehe notizenSpeichern() */ }
  Abgleich.anstossen();
}

/* --- Eigene Erinnerungen (seit 20.10.2026) -----------------------------

   Eine Erinnerung, die an nichts hängt: "Wäsche aufhängen, heute 18:00",
   "Miete prüfen, monatlich am 1.". Anders als die Erinnerung an einem
   To-do (siehe oben) gibt es hier kein Abhaken: einmalige sind nach dem
   Termin "vorbei", wiederkehrende laufen, bis man sie löscht.

   Eintragsart "erinnerung", Text in "inhalt", das erste Mal in
   "erinnerung" (dasselbe Feld wie bei To-dos, damit der Server es
   findet), die Regel in "wiederholung". Wann sie das nächste Mal dran
   ist, rechnet vorkommen.js aus - dieselbe Datei wie auf dem Server. */
const SPEICHER_ERINNERUNGEN = "stundenplan.erinnerungen";
let erinnerungen = [];

function erinnerungGeraderuecken(roh) {
  const e = roh && typeof roh === "object" ? roh : {};
  const regel = typeof e.wiederholung === "string" && typeof ErinnerungVorkommen !== "undefined"
    && ErinnerungVorkommen.regelGueltig(e.wiederholung) ? e.wiederholung : "";
  return {
    id: String(e.id || ""),
    text: typeof e.text === "string" ? e.text : "",
    anker: typeof e.anker === "string" ? e.anker : "",
    wiederholung: regel,
    angelegt: Number(e.angelegt) || Number(e.geaendert) || 0,
    geaendert: Number(e.geaendert) || 0,
  };
}

function erinnerungenLaden() {
  try {
    const roh = JSON.parse(localStorage.getItem(SPEICHER_ERINNERUNGEN) || "[]");
    return Array.isArray(roh)
      ? roh.map(erinnerungGeraderuecken).filter(e => e.id && e.text && e.anker) : [];
  } catch (fehler) {
    return [];
  }
}

function erinnerungenSpeichern() {
  try { localStorage.setItem(SPEICHER_ERINNERUNGEN, JSON.stringify(erinnerungen)); }
  catch (fehler) { /* siehe notizenSpeichern() */ }
  Abgleich.anstossen();
}

/* Jetzt als Ortszeit "2026-10-20T14:05", wie die Erinnerungen selbst. */
function jetztOrtszeit(jetzt) {
  const d = jetzt || new Date();
  return tagesSchluessel(d) + "T" + String(d.getHours()).padStart(2, "0")
    + ":" + String(d.getMinutes()).padStart(2, "0");
}

/* Legt eine Erinnerung an. Gibt "" zurück oder sagt, was fehlt. */
function erinnerungHinzufuegen(text, anker, wiederholung, jetzt) {
  const sauber = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const regel = wiederholung || "";
  if (!sauber) return "Woran soll ich dich erinnern?";
  if (typeof ErinnerungVorkommen === "undefined" || !ErinnerungVorkommen.gueltig(anker)) {
    return "Bitte Tag und Uhrzeit wählen.";
  }
  if (!ErinnerungVorkommen.regelGueltig(regel)) return "Unbekannte Wiederholung.";
  if (!regel && anker <= jetztOrtszeit(jetzt)) return "Der Zeitpunkt ist schon vorbei.";
  const zeitpunkt = Abgleich.jetzt();
  const kennung = "erinnerung-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
  erinnerungen.push({ id: kennung, text: sauber, anker: anker, wiederholung: regel,
                      angelegt: zeitpunkt, geaendert: zeitpunkt });
  grabsteinEntfernen(kennung);
  erinnerungenSpeichern();
  return "";
}

function erinnerungEntfernen(kennungen) {
  const weg = new Set(kennungen);
  const vorher = erinnerungen.length;
  erinnerungen = erinnerungen.filter(e => !weg.has(e.id));
  if (erinnerungen.length === vorher) return;
  weg.forEach(grabsteinSetzen);
  erinnerungenSpeichern();
}

/* Kommende nach dem nächsten Mal sortiert, vergangene einmalige für sich. */
function erinnerungenSortiert(jetzt) {
  const nun = jetztOrtszeit(jetzt);
  const kommend = [], vorbei = [];
  for (const e of erinnerungen) {
    const naechstes = ErinnerungVorkommen.naechstes(e.anker, e.wiederholung, nun);
    if (naechstes) kommend.push({ erinnerung: e, naechstes: naechstes });
    else vorbei.push(e);
  }
  kommend.sort((a, b) => a.naechstes.localeCompare(b.naechstes));
  vorbei.sort((a, b) => b.anker.localeCompare(a.anker));
  return { kommend: kommend, vorbei: vorbei };
}

/* Was heute noch an Erinnerungen kommt, nach Uhrzeit. Für die Karte
   "Heute" auf der Übersicht; vergangene von heute fallen weg. */
function erinnerungenHeute(jetzt) {
  if (typeof ErinnerungVorkommen === "undefined") return [];
  const heute = tagesSchluessel(jetzt);
  return erinnerungenSortiert(jetzt).kommend.filter(k => k.naechstes.slice(0, 10) === heute);
}

/* Die Schnellwahl über dem Formular: aus "morgen9" wird ein Zeitpunkt. */
const ERINNERUNG_SCHNELL = [
  ["30min", "In 30 Min."],
  ["1std", "In 1 Std."],
  ["heute18", "Heute 18:00"],
  ["morgen9", "Morgen 9:00"],
  ["samstag10", "Sa 10:00"],
];

function erinnerungSchnellZeit(art, jetzt) {
  const d = new Date((jetzt || new Date()).getTime());
  const uhr = (h, m) => String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  const heute = tagesSchluessel(d);
  if (art === "30min" || art === "1std") {
    // Auf volle 5 Minuten aufgerundet: 14:07 + 1 Std. ergibt 15:10.
    const spaeter = new Date(d.getTime() + (art === "30min" ? 30 : 60) * 60000);
    const minuten = Math.ceil(spaeter.getMinutes() / 5) * 5;
    spaeter.setMinutes(minuten, 0, 0);
    return tagesSchluessel(spaeter) + "T" + uhr(spaeter.getHours(), spaeter.getMinutes());
  }
  if (art === "heute18") return heute + "T18:00";
  if (art === "morgen9") return tagVerschieben(heute, 1) + "T09:00";
  if (art === "samstag10") {
    // Der nächste Samstag; ist heute Samstag vor 10 Uhr, dann heute.
    let abstand = (6 - d.getDay() + 7) % 7;
    if (abstand === 0 && d.getHours() >= 10) abstand = 7;
    return tagVerschieben(heute, abstand) + "T10:00";
  }
  return "";
}

/* "heute 18:00", "morgen 09:00", "Do 22.10., 09:00" */
function erinnerungWannText(zeitpunkt, jetzt) {
  const heute = tagesSchluessel(jetzt || new Date());
  const tag = zeitpunkt.slice(0, 10), uhr = zeitpunkt.slice(11, 16);
  if (tag === heute) return "heute " + uhr;
  if (tag === tagVerschieben(heute, 1)) return "morgen " + uhr;
  return zeitpunktLesbar(zeitpunkt);
}

/* Volltextsuche über Überschrift und Text. Kleinschreibung auf beiden
   Seiten, damit "hwr" auch "HWR" findet. */
function zettelGefunden(suchwort) {
  const wort = String(suchwort || "").trim().toLowerCase();
  if (!wort) return zettelSortiert();
  return zettelSortiert().filter(
    z => String(z.text || "").toLowerCase().indexOf(wort) >= 0);
}


/* --- Die Rückrichtung: was hängt an diesem Termin? ----------------------

   Das ist der eigentliche Zweck der Verknüpfungen. Man tippt einen Termin
   an und sieht, was man sich dazu notiert hat – ohne im Notizbuch suchen
   zu müssen.

   Ein Termin erbt dabei die Notizen seines Moduls: schreibt man eine Notiz
   zu "34 - Schlüsselkompetenzen V", steht sie bei jedem Termin dieses
   Moduls. Andersherum wäre es nutzlos, denn welcher der zwanzig Termine
   eines Moduls gemeint ist, weiß man beim Notieren meistens selbst nicht.
   -------------------------------------------------------------------- */

function zettelFuerTermin(terminKennung) {
  const termin = terminZuKennung(terminKennung);
  const fach = termin && !termin.eigen ? termin.titel : "";
  return zettelSichtbar().filter(z =>
    z.verweise.indexOf("termin:" + terminKennung) >= 0
    || (fach && z.verweise.indexOf("fach:" + fach) >= 0));
}

function zettelFuerFach(fachname) {
  return zettelSichtbar().filter(
    z => z.verweise.indexOf("fach:" + fachname) >= 0);
}

/* Wer verweist auf diese Notiz? Im Obsidian-Vault heißt das Rückverweis,
   und genau dafür ist es hier auch gut: man sieht beim Lesen, in welchem
   Zusammenhang die Notiz sonst noch steht. */
function zettelRueckverweise(kennung) {
  return zettelSichtbar().filter(
    z => z.id !== kennung && z.verweise.indexOf("zettel:" + kennung) >= 0);
}

/* Aus einem Verweis wieder etwas Lesbares machen.

   Gibt immer etwas zurück, auch wenn das Ziel nicht mehr existiert – ein
   Termin kann aus dem Zeitfenster gefallen sein, eine verknüpfte Notiz
   gelöscht. Dann steht dort "nicht mehr da" statt einer leeren Zeile, und
   man weiß wenigstens, dass es den Verweis gibt. */
function verweisBeschreiben(verweis) {
  const trenner = verweis.indexOf(":");
  const art = verweis.slice(0, trenner);
  const wert = verweis.slice(trenner + 1);

  if (art === "fach") {
    return { art: art, wert: wert, symbol: "▦", titel: wert,
             zusatz: "Modul", fehlt: false };
  }

  if (art === "zettel") {
    const ziel = zettelZuKennung(wert);
    return { art: art, wert: wert, symbol: "✎",
             titel: ziel ? zettelTitel(ziel) : "Notiz nicht mehr da",
             zusatz: "Notiz", fehlt: !ziel };
  }

  if (art === "termin") {
    const ziel = terminZuKennung(wert);
    return { art: art, wert: wert, symbol: "◷",
             titel: ziel ? ziel.titel : "Termin nicht mehr im Plan",
             zusatz: ziel ? zeitpunktLesbar(ziel.start) : "",
             fehlt: !ziel };
  }

  return { art: art, wert: wert, symbol: "•", titel: wert, zusatz: "",
           fehlt: false };
}


function grabsteinEntfernen(kennung) {
  if (!(kennung in grabsteine)) return;
  delete grabsteine[kennung];
  grabsteineSpeichern();
}

/* Eine Kennung für eine neue Aufgabe. Die Zeit allein reicht nicht: legt man
   zwei Aufgaben in derselben Millisekunde an, gäbe es sie doppelt. Deshalb
   kommt eine Zufallszahl dazu. Das Vorzeichen "eigen-" unterscheidet sie von
   den Termin-Kennungen der HWR ("sked.de..."). */
function neueAufgabenKennung() {
  return "eigen-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
}

function aufgabeZuKennung(kennung) {
  return aufgaben.filter(a => a.id === kennung)[0] || null;
}

function aufgabenFuerTag(tagesschluessel) {
  return aufgaben.filter(a => a.datum === tagesschluessel);
}

/* Legt eine Aufgabe an oder ändert eine bestehende. Leerer Text löscht sie –
   genau wie bei den Notizen.

   datum (seit 16.11.2026):
     "2026-11-20"   fällig an diesem Tag
     ""             ohne Fälligkeitstag – steht im Reiter To-dos unter
                    "Ohne Datum" und in keinem Tag des Plans
     undefined      nichts ändern (bei einer neuen Aufgabe: heute)

   Der Unterschied zwischen "" und undefined ist der ganze Punkt: bis
   dahin hieß ein leeres Datum "lass es, wie es ist", und damit ließ sich
   ein Datum nie wieder entfernen. */
function aufgabeSetzen(kennung, text, datum, wichtig, erinnerungVorgabe) {
  const sauber = (text || "").trim();

  if (!sauber) {
    aufgaben = aufgaben.filter(a => a.id !== kennung);
    grabsteinSetzen(kennung);
    aufgabenSpeichern();
    return;
  }

  const vorhandene = aufgabeZuKennung(kennung);
  if (vorhandene) {
    vorhandene.text = sauber;
    if (typeof datum === "string") vorhandene.datum = datum;
    if (wichtig !== undefined) vorhandene.wichtig = Boolean(wichtig);
    if (erinnerungVorgabe !== undefined) {
      vorhandene.erinnerungVorgabe = erinnerungVorgabe;
    }
    /* Die Erinnerung wird bei JEDEM Speichern neu ausgerechnet, nicht nur
       wenn man die Auswahl anfasst. Verschiebst du ein To-do von Freitag
       auf Montag, wandert sie damit von selbst mit. */
    Object.assign(vorhandene, erinnerungFelder(
      vorhandene.erinnerungVorgabe, vorhandene.datum));
    vorhandene.geaendert = Abgleich.jetzt();
  } else {
    const tag = typeof datum === "string" ? datum : tagesSchluessel(new Date());
    aufgaben.push(Object.assign({
      id: kennung,
      text: sauber,
      datum: tag,
      erledigt: false,
      wichtig: Boolean(wichtig),
      geaendert: Abgleich.jetzt(),
    }, erinnerungFelder(erinnerungVorgabe || "", tag)));
  }
  // Siehe notizSetzen(): ein Grabstein an derselben Kennung ist jetzt falsch.
  grabsteinEntfernen(kennung);
  aufgabenSpeichern();
}

function aufgabeErledigtUmschalten(kennung) {
  const aufgabe = aufgabeZuKennung(kennung);
  if (!aufgabe) return;
  aufgabe.erledigt = !aufgabe.erledigt;
  aufgabe.geaendert = Abgleich.jetzt();
  aufgabenSpeichern();
}

/* Das Textfeld zum Schreiben einer Notiz. Steht als eigene Funktion da, weil
   es an zwei Stellen gebraucht wird: im Plan und im To-do-Bereich. */
function notizFeldZeichnen(kennung, text, datum) {
  // Ein Datumsfeld gibt es nur bei freien Aufgaben. Eine Notiz an einer
  // Vorlesung hat ihr Datum schon durch den Termin.
  const mitDatum = typeof datum === "string";

  return `
    <div class="notiz-bearbeiten">
      <textarea id="notizFeld" class="notiz-feld" rows="2"
      >${sicher(text)}</textarea>
      <div class="notiz-felder">
        ${mitDatum
          ? `<label class="notiz-datum">
               Tag
               <input type="date" id="aufgabeDatum" value="${sicher(datum)}">
             </label>`
          : ""}
        <label class="notiz-wichtig">
          <input type="checkbox" id="notizWichtig"
                 ${istWichtig(kennung) ? "checked" : ""}>
          <span>★ Wichtig</span>
        </label>
      </div>

      ${mitDatum ? `
        <div class="datum-schnell">
          ${DATUM_SCHNELL.map(eintrag => `
            <button type="button" class="notiz-neu"
                    data-datum-schnell="${eintrag[0]}">${eintrag[1]}</button>`).join("")}
        </div>` : ""}

      ${mitDatum ? `
        <label class="notiz-erinnerung">
          <span>🔔 Erinnerung</span>
          <select id="aufgabeErinnerung">
            ${ERINNERUNG_TAG.map(eintrag => `
              <option value="${eintrag[0]}"${
                (aufgabeZuKennung(kennung) || {}).erinnerungVorgabe === eintrag[0]
                  ? " selected" : ""}>${eintrag[1]}</option>`).join("")}
          </select>
        </label>
        <p class="erinnerung-hinweis" id="erinnerungHinweis"></p>` : ""}
      <div class="notiz-knoepfe">
        <button type="button" class="knopf-schlicht"
                data-notiz-speichern="${sicher(kennung)}">Speichern</button>
        <button type="button" class="knopf-schlicht"
                data-notiz-abbrechen="ja">Abbrechen</button>
        ${text ? `<button type="button" class="knopf-schlicht notiz-loeschen"
                          data-notiz-loeschen="${sicher(kennung)}">Löschen</button>` : ""}
      </div>
    </div>`;
}

/* Zeichnet eine freie Aufgabe im Tageskasten des Plans. */
function freieAufgabeZeichnen(aufgabe) {
  if (offeneNotiz === aufgabe.id) {
    return `<div class="termin termin-aufgabe">
              ${notizFeldZeichnen(aufgabe.id, aufgabe.text, aufgabe.datum)}
            </div>`;
  }

  const klassen = "notiz notiz-aufgabe"
    + (aufgabe.erledigt ? " notiz-erledigt" : "")
    + (aufgabe.wichtig && !aufgabe.erledigt ? " notiz-wichtig-markiert" : "");

  let zeichen = "○";
  if (aufgabe.erledigt) zeichen = "✓";
  else if (aufgabe.wichtig) zeichen = "★";

  return `
    <div class="termin termin-aufgabe">
      <div class="termin-zeit">To-do</div>
      <div class="termin-inhalt">
        <div class="${klassen}" data-notiz-oeffnen="${sicher(aufgabe.id)}"
             title="Zum Bearbeiten anklicken">
          <span class="notiz-symbol">${zeichen}</span>
          <span>${sicher(aufgabe.text)}</span>
        </div>
      </div>
    </div>`;
}

/* Ein ganztägiger eigener Termin in der Listenansicht.

   Er bekommt dieselbe Zeile wie eine freie Aufgabe, nur mit "Ganztägig"
   statt "Aufgabe" davor – die Stelle, wo sonst die Uhrzeit steht, bleibt
   sonst leer und das Auge sucht. */
function ganztagsTerminZeichnen(termin) {
  const zusatz = [termin.ort, termin.notiz].filter(Boolean).join(" · ");
  return `
    <div class="termin termin-eigen" data-termin-bearbeiten="${sicher(termin.id)}">
      <div class="termin-zeit">Ganztägig</div>
      <div class="termin-inhalt">
        <div class="termin-titel">${termin.wichtig ? "★ " : ""}${sicher(termin.titel)}</div>
        ${zusatz ? `<div class="termin-details">${sicher(zusatz)}</div>` : ""}
      </div>
    </div>`;
}

function notizZeichnen(termin) {
  const text = notizText(termin.id);

  if (offeneNotiz === termin.id) {
    return notizFeldZeichnen(termin.id, text);
  }

  if (text) {
    // Klassenliste ohne überflüssige Leerzeichen zusammensetzen.
    const klassen = "notiz"
      + (notizErledigt(termin.id) ? " notiz-erledigt" : "")
      + (istWichtig(termin.id) ? " notiz-wichtig-markiert" : "");
    return `
      <div class="${klassen}"
           data-notiz-oeffnen="${sicher(termin.id)}"
           title="Zum Bearbeiten anklicken">
        <span class="notiz-symbol">${istWichtig(termin.id) ? "★" : "✎"}</span>
        <span>${sicher(text)}</span>
      </div>`;
  }

  /* Ohne Kurznotiz steht hier nichts. Die Knöpfe zum Anlegen stehen in
     terminKnoepfeZeichnen() – siehe dort, warum sie getrennt sind. */
  return "";
}


/* Die beiden Knöpfe unter einem Termin im Bearbeiten-Modus.

   Früher stand hier ein einziger Knopf "+ Notiz". Der war falsch
   beschriftet: was er anlegte, war die Kurznotiz – und die steht mit einem
   Häkchen im To-do-Bereich. Man drückte also auf "Notiz" und bekam ein
   To-do. Seit es das Notizbuch gibt, sind das zwei verschiedene Dinge, und
   beide sollen von hier aus erreichbar sein:

     + Notiz   legt eine Notiz im Notizbuch an, gleich mit diesem Termin
               verknüpft. Langer Text, kein Häkchen.
     + To-do   legt die Kurznotiz an. Eine Zeile, abhakbar, steht im
               Kalenderkästchen und im To-do-Bereich.

   Sichtbar nur im Bearbeiten-Modus: zwei Knöpfe unter jedem der über
   hundert Termine machten die Liste sonst unlesbar. */
function terminKnoepfeZeichnen(termin) {
  if (!bearbeitenModus) return "";
  if (offeneNotiz === termin.id) return "";

  /* "+ Notiz" legt seit dem 14.10.2026 eine Modulnotiz an, keine Notiz
     im Notizbuch mehr - siehe modulnotizenZeichnen(). Eigene Termine und
     die Arbeit haben kein Modul; dort gibt es nur "+ To-do". */
  const mitModul = !termin.eigen && !termin.arbeit;
  const notizKnopf = mitModul && offeneModulnotiz !== termin.id
    ? `<button type="button" class="notiz-neu" data-modulnotiz-neu="${sicher(termin.id)}">+ Notiz</button>`
    : "";
  const todoKnopf = notizText(termin.id) ? "" : `
        <button type="button" class="notiz-neu"
                data-notiz-oeffnen="${sicher(termin.id)}">+ To-do</button>`;
  if (!notizKnopf && !todoKnopf) return "";
  return `
    <div class="termin-knoepfe">
      ${notizKnopf}${todoKnopf}
    </div>`;
}

/* Die Modulnotizen an einem Termin: jede eine Zeile mit ✎. Im
   Bearbeiten-Modus und im Terminfenster mit × zum Löschen, und wenn an
   diesem Termin gerade "+ Notiz" getippt wurde, mit Eingabefeld.

   ort: die Kennung, unter der das Feld offen ist. In der Liste ist das
   der Termin, im Terminfenster "fenster:" + Termin - sonst stünde das
   Feld nach dem Tippen im Fenster auch noch in der Liste dahinter. */
function modulnotizenZeichnen(termin, ort, immerBearbeitbar) {
  if (!termin || termin.eigen || termin.arbeit) return "";
  const fach = termin.titel;
  const liste = modulnotizenFuer(fach);
  const bearbeitbar = Boolean(immerBearbeitbar) || bearbeitenModus;
  const offen = offeneModulnotiz === ort;
  if (!liste.length && !offen) return "";

  return `
    <div class="modulnotizen">
      ${liste.map(n => `
        <div class="modulnotiz">
          <span class="modulnotiz-zeichen" aria-hidden="true">✎</span>
          <span class="modulnotiz-text">${sicher(n.text)}</span>
          ${bearbeitbar ? `<button type="button" class="modulnotiz-weg"
                  data-modulnotiz-weg="${sicher(n.id)}" aria-label="Notiz löschen">×</button>` : ""}
        </div>`).join("")}
      ${offen ? `
        <form class="modulnotiz-neu" data-modulnotiz-form="${sicher(fach)}" autocomplete="off">
          <input type="text" class="modulnotiz-feld" maxlength="160" enterkeyhint="done"
                 aria-label="Notiz zu ${sicher(kurzerTitel(fach))}">
          <button type="submit" class="knopf-schlicht knopf-betont modulnotiz-plus"
                  aria-label="Notiz hinzufügen">+</button>
        </form>` : ""}
    </div>`;
}

/* Nach dem Neuzeichnen den Cursor ins offene Feld setzen, damit man
   gleich weiterschreiben kann - auch die zweite und dritte Notiz. */
function modulnotizFeldAktivieren() {
  if (!offeneModulnotiz) return;
  const felder = document.querySelectorAll(".modulnotiz-feld");
  const feld = felder[felder.length - 1];
  if (feld && feld.focus) feld.focus();
}


/* Die Notizen aus dem Notizbuch, die an DIESEM Termin hängen.

   Modulweite Notizen bleiben hier bewusst draußen. Sie gelten zwar auch
   für diesen Termin – im Fenster eines angetippten Termins stehen sie
   deshalb mit dabei –, aber in einer Wochenliste erschiene dieselbe Notiz
   unter jeder einzelnen Vorlesung des Moduls. Bei zwanzig Terminen wäre
   das zwanzigmal derselbe Text. */
function terminZettelZeile(termin) {
  const passende = zettel.filter(
    z => !z.ausgeblendet && z.verweise.indexOf("termin:" + termin.id) >= 0);
  if (passende.length === 0) return "";

  return passende.map(z => `
    <button type="button" class="termin-zettel-marke"
            data-zettel-oeffnen="${sicher(z.id)}">
      ${z.wichtig ? "★" : "✎"} ${sicher(zettelTitel(z))}
    </button>`).join("");
}

/* Schreibt unter die Auswahl, wann konkret erinnert wird.

   Ohne das steht dort "Am Vortag, 18:00" und man muss selbst nachrechnen,
   welcher Tag das ist. Die Zeile beantwortet genau die Frage, die man beim
   Einstellen hat: bekomme ich das rechtzeitig? */
function erinnerungHinweisSetzen() {
  const hinweis = document.getElementById("erinnerungHinweis");
  if (!hinweis) return;

  const auswahl = document.getElementById("aufgabeErinnerung");
  const datumsfeld = document.getElementById("aufgabeDatum");
  const vorgabe = auswahl ? auswahl.value : "";
  const datum = datumsfeld ? datumsfeld.value : "";

  const zeitpunkt = erinnerungZeitpunkt(vorgabe, datum);
  if (!zeitpunkt) {
    // Gewählt, aber kein Tag: sonst speicherte man und es käme nie etwas.
    hinweis.textContent = vorgabe && !datum ? "Ohne Datum keine Erinnerung." : "";
    hinweis.classList.toggle("erinnerung-vorbei", Boolean(vorgabe && !datum));
    return;
  }

  const vergangen = zeitpunkt < new Date().toISOString().slice(0, 16);
  hinweis.textContent = vergangen
    ? "Zeitpunkt schon vorbei."
    : "Meldet sich " + zeitpunktLesbar(zeitpunkt) + ".";
  hinweis.classList.toggle("erinnerung-vorbei", vergangen);
}

/* Nach dem Öffnen den Cursor ins Textfeld setzen, und zwar ans Ende des
   vorhandenen Textes – nicht an den Anfang, wo man beim Weiterschreiben
   alles verschieben würde. */
function notizfeldAktivieren() {
  /* Die Hinweiszeile muss auf jede Änderung reagieren – an Datum wie an
     Auswahl. Die Zuhörer hängen hier und nicht in knoepfeVerbinden(),
     weil es die Felder dort noch gar nicht gibt: sie entstehen erst,
     wenn jemand ein To-do öffnet. */
  const auswahl = document.getElementById("aufgabeErinnerung");
  const datumsfeld = document.getElementById("aufgabeDatum");
  if (auswahl) auswahl.addEventListener("change", erinnerungHinweisSetzen);
  if (datumsfeld) datumsfeld.addEventListener("change", erinnerungHinweisSetzen);
  erinnerungHinweisSetzen();

  const feld = document.getElementById("notizFeld");
  if (!feld) return;
  feld.focus();
  if (typeof feld.setSelectionRange === "function") {
    feld.setSelectionRange(feld.value.length, feld.value.length);
  }
}

/* Ein einziger Zuhörer für alle Notiz-Knöpfe.

   Die Terminliste wird bei jeder Änderung komplett neu aufgebaut. Würde an
   jedem Knopf einzeln ein Zuhörer hängen, wäre er danach verschwunden.
   Deshalb hängt er am Kasten drumherum, der bestehen bleibt, und schaut bei
   jedem Klick nach, wo genau er gelandet ist. */
function notizKlick(ereignis) {
  const ziel = ereignis.target && ereignis.target.closest
    ? ereignis.target.closest("[data-notiz-oeffnen],[data-notiz-speichern],"
                              + "[data-notiz-abbrechen],[data-notiz-loeschen],"
                              + "[data-todo-haken],[data-aufgabe-neu],[data-termin],"
                              + "[data-termin-neu],[data-termin-bearbeiten],"
                              + "[data-zettel-neu],[data-zettel-oeffnen],"
                              + "[data-datum-schnell],[data-vergangene-umschalten],"
                              + "[data-tag-oeffnen]")
    : null;
  if (!ziel) return;

  // Kalender: Tag oder To-do angetippt – das Tagesfenster öffnen.
  const tagOeffnen = ziel.getAttribute("data-tag-oeffnen");
  if (tagOeffnen) {
    tagesFensterZeigen(tagOeffnen, ziel.getAttribute("data-tag-bearbeiten"));
    return;
  }

  // Vergangene Tage der laufenden Woche auf- oder zuklappen.
  const woche = ziel.getAttribute("data-vergangene-umschalten");
  if (woche) {
    vergangeneOffenFuer = vergangeneOffenFuer === woche ? "" : woche;
    wocheZeichnen();
    return;
  }

  /* Schnellwahl beim Fälligkeitsdatum. Ändert nur das Feld, speichert
     nicht – so kann man erst "Morgen" tippen und dann noch den Text
     fertig schreiben. Ein Neuzeichnen wäre hier sogar schädlich: es
     würde das Textfeld ersetzen und den halb getippten Text wegwerfen. */
  const schnell = ziel.getAttribute("data-datum-schnell");
  if (schnell) {
    const feld = document.getElementById("aufgabeDatum");
    if (feld) {
      feld.value = datumSchnellRechnen(schnell, tagesSchluessel(new Date()));
      erinnerungHinweisSetzen();
    }
    return;
  }

  /* Notizbuch: eine neue Notiz, schon mit dem Termin verknüpft, oder eine
     vorhandene öffnen.

     Die Knöpfe liegen innerhalb eines Termin-Kastens, der bei eigenen
     Terminen selbst ein data-termin-bearbeiten trägt. Das geht gut, weil
     closest() den NÄCHSTEN Treffer von innen nach außen liefert – und das
     ist der Knopf selbst. */
  const neueNotiz = ziel.getAttribute("data-zettel-neu");
  if (neueNotiz) { zettelFensterZeigen("", [neueNotiz]); return; }

  const zettelOeffnen = ziel.getAttribute("data-zettel-oeffnen");
  if (zettelOeffnen) { zettelFensterZeigen(zettelOeffnen); return; }

  // Eigener Termin: neu anlegen oder ändern.
  const neuerTermin = ziel.getAttribute("data-termin-neu");
  if (neuerTermin) { terminFormularZeigen("", neuerTermin); return; }

  const zuAendern = ziel.getAttribute("data-termin-bearbeiten");
  if (zuAendern) { terminFormularZeigen(zuAendern); return; }

  // Ein Kästchen im Kalenderraster: alles zeigen, was dort nicht hinpasst.
  const angetippterTermin = ziel.getAttribute("data-termin");
  if (angetippterTermin) {
    terminFensterZeigen(angetippterTermin);
    return;
  }

  /* Neue freie Aufgabe anlegen.

     Der Eintrag entsteht erst beim Speichern. Bis dahin merkt sich
     offeneNotiz nur "neu:2026-08-11" – so bleibt keine leere Aufgabe
     zurück, wenn man abbricht. */
  const neuerTag = ziel.getAttribute("data-aufgabe-neu");
  if (neuerTag) {
    offeneNotiz = "neu:" + neuerTag;
    wocheZeichnen();
    todosZeichnen();
    notizfeldAktivieren();
    return;
  }

  // Abhaken im To-do-Bereich – für beide Sorten.
  const zuHaken = ziel.getAttribute("data-todo-haken");
  if (zuHaken) {
    const umschalten = () => {
      if (zuHaken.indexOf("eigen-") === 0) aufgabeErledigtUmschalten(zuHaken);
      else erledigtUmschalten(zuHaken);
      allesZeichnen();
    };
    /* Erst ein kurzer Haken-Hüpfer, dann verschwindet die Zeile. Die
       Viertelsekunde blockiert nichts: alles andere bleibt antippbar.
       Ein zweites Tippen auf denselben Haken in der Zeit zählt nicht,
       sonst wäre er gleich wieder ab. */
    if (BEWEGUNG_REDUZIERT.matches || !ziel.classList) { umschalten(); return; }
    if (ziel.classList.contains("haken-pop")) return;
    ziel.classList.add("haken-pop");
    if (ziel.parentElement && ziel.parentElement.classList) ziel.parentElement.classList.add("todo-weg");
    setTimeout(umschalten, 260);
    return;
  }

  const zuOeffnen = ziel.getAttribute("data-notiz-oeffnen");
  if (zuOeffnen) {
    offeneNotiz = zuOeffnen;
    // Beide Bereiche neu zeichnen: geöffnet werden kann aus dem Plan
    // heraus wie aus der To-do-Liste.
    wocheZeichnen();
    todosZeichnen();
    notizfeldAktivieren();
    return;
  }

  const zuSpeichern = ziel.getAttribute("data-notiz-speichern");
  if (zuSpeichern) {
    const feld = document.getElementById("notizFeld");
    const datumsfeld = document.getElementById("aufgabeDatum");
    const wichtigfeld = document.getElementById("notizWichtig");
    const erinnerungsfeld = document.getElementById("aufgabeErinnerung");
    const text = feld ? feld.value : "";
    /* Gibt es das Datumsfeld, gilt, was drinsteht – auch leer, das heißt
       "ohne Datum". Gibt es keins (Notiz an einem Termin), bleibt das
       Datum unberührt. */
    const datum = datumsfeld ? datumsfeld.value : undefined;
    const wichtig = wichtigfeld ? Boolean(wichtigfeld.checked) : false;
    const erinnerung = erinnerungsfeld ? erinnerungsfeld.value : "";

    if (zuSpeichern.indexOf("neu:") === 0) {
      // Erst jetzt bekommt die Aufgabe eine Kennung.
      aufgabeSetzen(neueAufgabenKennung(), text,
                    datum === undefined ? zuSpeichern.slice(4) : datum, wichtig, erinnerung);
    } else if (zuSpeichern.indexOf("eigen-") === 0) {
      aufgabeSetzen(zuSpeichern, text, datum, wichtig, erinnerung);
    } else {
      notizSetzen(zuSpeichern, text, wichtig);
    }

    offeneNotiz = null;
    allesZeichnen();
    return;
  }

  const zuLoeschen = ziel.getAttribute("data-notiz-loeschen");
  if (zuLoeschen) {
    if (zuLoeschen.indexOf("eigen-") === 0) aufgabeSetzen(zuLoeschen, "");
    else notizSetzen(zuLoeschen, "");
    offeneNotiz = null;
    allesZeichnen();
    return;
  }

  if (ziel.getAttribute("data-notiz-abbrechen")) {
    offeneNotiz = null;
    wocheZeichnen();
    todosZeichnen();
  }
}


/* --- Ansicht 2: Kalenderraster ------------------------------------------

   Tage als Spalten, die Uhrzeit läuft senkrecht. Ein Termin ist ein Kästchen,
   dessen Höhe seiner Dauer entspricht – so sieht man Lücken und lange Blöcke
   auf einen Blick.
   ---------------------------------------------------------------------- */

/* Wie viele Bildpunkte eine Stunde hoch ist.

   Auf dem Handy im Hochformat soll eine ganze Woche auf einen Blick
   draufpassen. Dein Plan läuft von 8 bis 19 Uhr, also 11 Stunden:

     58 px/Stunde -> 638 px Raster – zu hoch, man muss scrollen
     40 px/Stunde -> 440 px Raster + 42 px Kopfzeile = 482 px – passt

   Am großen Bildschirm darf es luftiger bleiben, dort stört die Höhe nicht. */
const STUNDE_HOEHE_GROSS = 58;
const STUNDE_HOEHE_HANDY = 40;

/* Dieselbe Grenze wie im style.css. Über matchMedia fragen wir den Browser,
   welche der beiden Größen gerade gilt – und lassen uns benachrichtigen,
   wenn sich das ändert (Gerät gedreht, Fenster verkleinert). */
const SCHMALER_BILDSCHIRM = window.matchMedia("(max-width: 520px)");

function stundenHoehe() {
  if (gemesseneStundeHoehe) return gemesseneStundeHoehe;
  return SCHMALER_BILDSCHIRM.matches ? STUNDE_HOEHE_HANDY : STUNDE_HOEHE_GROSS;
}

// Zeigt der Kalender keine Termine, wird trotzdem dieser Bereich dargestellt –
// ein Raster ganz ohne Zeitachse wäre verwirrend.
const STANDARD_VON = 8;
const STANDARD_BIS = 19;

/* Rechnet "2026-08-10T08:45" in Minuten seit Mitternacht um: 525. Damit
   lässt sich einfach rechnen, wo ein Termin sitzt und wie hoch er ist. */
function minutenAmTag(zeitangabe) {
  return Number(zeitangabe.slice(11, 13)) * 60 + Number(zeitangabe.slice(14, 16));
}

/* Verteilt gleichzeitig laufende Termine auf nebeneinanderliegende Spalten.

   Ohne das läge bei dir donnerstags Personalmanagement unsichtbar unter
   Nachhaltigem Wirtschaften – beide gehen von 8 Uhr bis nach 13 Uhr.

   Vorgehen in zwei Schritten:
   1. Termine zu Gruppen zusammenfassen, die sich zeitlich berühren.
   2. Innerhalb einer Gruppe jeden Termin in die erste Spalte legen, die zu
      seiner Startzeit schon wieder frei ist.

   Zurück kommt je Termin, in welcher Spalte er liegt und wie viele Spalten
   die Gruppe insgesamt breit ist. */
function spaltenVerteilen(termine) {
  const sortiert = [...termine].sort((a, b) => a.start.localeCompare(b.start));
  const ergebnis = [];

  let gruppe = [];
  let gruppenEnde = "";

  function gruppeAbschliessen() {
    if (gruppe.length === 0) return;
    // Je Spalte merken wir uns, wann der bisher letzte Termin darin endet.
    const spaltenEnde = [];
    const zuordnung = [];
    for (const termin of gruppe) {
      let spalte = spaltenEnde.findIndex(ende => ende <= termin.start);
      if (spalte < 0) {
        spaltenEnde.push(termin.ende);
        spalte = spaltenEnde.length - 1;
      } else {
        spaltenEnde[spalte] = termin.ende;
      }
      zuordnung.push({ termin: termin, spalte: spalte });
    }
    for (const eintrag of zuordnung) {
      eintrag.spaltenGesamt = spaltenEnde.length;
      ergebnis.push(eintrag);
    }
    gruppe = [];
    gruppenEnde = "";
  }

  for (const termin of sortiert) {
    // Beginnt der Termin erst, nachdem alles Bisherige vorbei ist, fängt
    // eine neue Gruppe an.
    if (gruppe.length > 0 && termin.start >= gruppenEnde) gruppeAbschliessen();
    gruppe.push(termin);
    if (termin.ende > gruppenEnde) gruppenEnde = termin.ende;
  }
  gruppeAbschliessen();

  return ergebnis;
}

/* Die Ganztagszeile als eigenes kleines Raster über allen Tagen.

   Vorher hatte jeder Tag sein eigenes Kästchen, und ein Urlaub über fünf
   Tage stand fünfmal da, jedes Mal nach zwölf Zeichen abgeschnitten. Jetzt
   ist ein mehrtägiger Termin EIN Balken über seine Tage, wie im Kalender
   auf dem iPhone. Dadurch hat er Platz für den ganzen Titel.

   Die Balken liegen in Bahnen übereinander. Jeder Eintrag kommt in die
   oberste Bahn, die an all seinen Tagen noch frei ist. Erst die
   mehrtägigen (die längsten zuerst), dann die eintägigen, dann die
   To-dos. So liegen lange Balken oben durchgehend und die kurzen darunter. */
function ganztagsZeileBauen(tage) {
  const anzahl = tage.length;
  const eintraege = [];

  const gesehen = new Map();
  tage.forEach((tag, spalte) => {
    for (const termin of tag.ganztags || []) {
      if (gesehen.has(termin.id)) {
        gesehen.get(termin.id).bis = spalte;
      } else {
        const e = { art: "termin", termin, von: spalte, bis: spalte };
        gesehen.set(termin.id, e);
        eintraege.push(e);
      }
    }
  });
  eintraege.sort((a, b) => (b.bis - b.von) - (a.bis - a.von) || a.von - b.von);
  tage.forEach((tag, spalte) => {
    for (const aufgabe of tag.aufgaben) {
      eintraege.push({ art: "aufgabe", aufgabe, schluessel: tag.schluessel, von: spalte, bis: spalte });
    }
  });
  if (!eintraege.length) return "";

  // Bahnen vergeben: belegt[bahn][spalte] = true
  const belegt = [];
  for (const e of eintraege) {
    let bahn = 0;
    for (;; bahn++) {
      if (!belegt[bahn]) belegt[bahn] = [];
      let frei = true;
      for (let s = e.von; s <= e.bis; s++) if (belegt[bahn][s]) frei = false;
      if (frei) break;
    }
    for (let s = e.von; s <= e.bis; s++) belegt[bahn][s] = true;
    e.bahn = bahn;
  }
  const bahnen = belegt.length;

  const ersterTag = tage[0].schluessel;
  const letzterTag = tage[anzahl - 1].schluessel;

  const kacheln = eintraege.map(e => {
    const lage = `grid-column:${e.von + 1} / ${e.bis + 2}; grid-row:${e.bahn + 1}`;
    if (e.art === "termin") {
      const t = e.termin;
      const zusatz = [t.ort, t.notiz].filter(Boolean).join(" · ");
      // Läuft der Termin über den Wochenrand, fehlt dort die runde Ecke:
      // man sieht, dass es weitergeht.
      const vorher = t.start.slice(0, 10) < ersterTag;
      const nachher = (t.ende || t.start).slice(0, 10) > letzterTag;
      const spanne = (t.ende || t.start).slice(0, 10) > t.start.slice(0, 10)
        ? datumKurz(alsDatum(t.start.slice(0, 10) + "T12:00")) + " – "
          + datumKurz(alsDatum((t.ende || t.start).slice(0, 10) + "T12:00"))
        : "";
      return `
        <div class="kalender-ganztag-balken${t.urlaub ? " kalender-ganztag-urlaub" : ""}${
               t.wichtig ? " kalender-aufgabe-wichtig" : ""}${
               vorher ? " kalender-ganztag-weiter-links" : ""}${
               nachher ? " kalender-ganztag-weiter-rechts" : ""}"
             style="${lage}" data-termin-bearbeiten="${sicher(t.id)}" role="button" tabindex="0"
             title="${sicher([t.titel, spanne, zusatz].filter(Boolean).join(" · "))}">
          <div class="kalender-ganztag-titel">${t.wichtig ? "★ " : ""}${sicher(t.titel)}</div>
          ${zusatz || (spanne && e.bis > e.von)
            ? `<div class="kalender-ganztag-zusatz">${sicher(
                [e.bis > e.von ? spanne : "", zusatz].filter(Boolean).join(" · "))}</div>`
            : ""}
        </div>`;
    }
    const a = e.aufgabe;
    return `
      <div class="kalender-ganztag-balken kalender-ganztag-todo${
             a.erledigt ? " kalender-aufgabe-erledigt" : ""}${
             a.wichtig && !a.erledigt ? " kalender-aufgabe-wichtig" : ""}"
           style="${lage}" data-tag-oeffnen="${sicher(e.schluessel)}"
           data-tag-bearbeiten="${sicher(a.id)}" title="${sicher(a.text)}">
        <div class="kalender-ganztag-titel">${a.wichtig ? "★ " : ""}${a.erledigt ? "✓ " : "○ "}${sicher(a.text)}</div>
      </div>`;
  }).join("");

  // Darunter die leeren Tagesfelder: Linien, der heutige Tag getönt, und
  // ein Tippen auf freie Fläche öffnet den Tag.
  const felder = tage.map((tag, spalte) => `
    <div class="kalender-ganztag ${tag.istHeute ? "kalender-ganztag-heute" : ""}"
         style="grid-column:${spalte + 1}; grid-row:1 / -1"
         data-tag-oeffnen="${sicher(tag.schluessel)}"></div>`).join("");

  return `
    <div class="kalender-ganztag-ecke">Ganz&shy;tags</div>
    <div class="kalender-ganztag-flaeche"
         style="grid-template-columns:repeat(${anzahl}, minmax(0, 1fr)); grid-template-rows:repeat(${bahnen}, auto)">
      ${felder}
      ${kacheln}
    </div>`;
}

/* Wie hoch eine Stunde sein darf, damit der ganze Tag ohne Scrollen auf
   den Bildschirm passt. Gemessen wird, wo das Raster anfängt (darüber
   stehen Kopf, Wochenleiste und die Ganztagszeile, die je nach Woche
   verschieden hoch ist) und wo unten Schluss ist (auf dem Handy liegt
   dort die Reiterleiste). Der Rest geteilt durch die Stunden.

   Nach unten gibt es eine Grenze: kleiner als 30 Bildpunkte pro Stunde
   wird ein 45-Minuten-Termin unlesbar, dann lieber scrollen. Nach oben
   auch: auf einem großen Bildschirm sähen 90 Bildpunkte aufgeblasen aus.

   Liefert true, wenn sich der Wert geändert hat und neu gezeichnet
   werden muss. */
let gemesseneStundeHoehe = 0;

function kalenderHoeheAnpassen() {
  if (typeof window.innerHeight !== "number") return false;
  const achse = document.querySelector("#tage .kalender-zeitachse");
  if (!achse || !achse.getBoundingClientRect) return false;
  const rahmen = achse.getBoundingClientRect();
  if (!rahmen.height) return false;   // gerade nicht sichtbar

  const stunden = Number(achse.getAttribute("data-stunden")) || (STANDARD_BIS - STANDARD_VON);
  const oben = rahmen.top + (window.scrollY || 0);

  let unten = 16;
  const leiste = document.querySelector(".reiter");
  if (leiste && getComputedStyle(leiste).position === "fixed") {
    const l = leiste.getBoundingClientRect();
    if (l.top > window.innerHeight / 2) unten = window.innerHeight - l.top + 10;
  }

  const schmal = SCHMALER_BILDSCHIRM.matches;
  const frei = window.innerHeight - oben - unten;
  const neu = Math.max(schmal ? 30 : 34, Math.min(schmal ? 48 : 64, Math.floor(frei / stunden)));
  if (neu === stundenHoehe()) return false;
  gemesseneStundeHoehe = neu;
  return true;
}

function kalenderBauen(tage) {
  const alleTermine = tage.reduce((liste, t) => liste.concat(t.termine), []);
  const stundeHoehe = stundenHoehe();
  const proMinute = stundeHoehe / 60;

  // Der gezeigte Zeitbereich richtet sich nach der Woche, bleibt aber
  // mindestens beim Standard – sonst springt das Raster jede Woche.
  let vonStunde = STANDARD_VON;
  let bisStunde = STANDARD_BIS;
  for (const termin of alleTermine) {
    vonStunde = Math.min(vonStunde, Math.floor(minutenAmTag(termin.start) / 60));
    bisStunde = Math.max(bisStunde, Math.ceil(minutenAmTag(termin.ende) / 60));
  }

  const startMinute = vonStunde * 60;
  const hoehe = (bisStunde - vonStunde) * stundeHoehe;

  // Die Zeitachse links.
  const stundenBeschriftung = [];
  const rasterLinien = [];
  for (let stunde = vonStunde; stunde <= bisStunde; stunde++) {
    const oben = (stunde - vonStunde) * stundeHoehe;
    if (stunde < bisStunde) {
      stundenBeschriftung.push(
        `<div class="kalender-stunde" style="top:${oben}px">
           ${String(stunde).padStart(2, "0")}:00
         </div>`);
    }
    rasterLinien.push(`<div class="kalender-linie" style="top:${oben}px"></div>`);
  }

  // Der rote Strich für "jetzt", aber nur wenn die aktuelle Woche gezeigt wird.
  const jetzt = new Date();
  const heuteSchluessel = tagesSchluessel(jetzt);
  const jetztMinute = jetzt.getHours() * 60 + jetzt.getMinutes();
  const jetztSichtbar = jetztMinute >= startMinute && jetztMinute <= bisStunde * 60;
  const jetztOben = (jetztMinute - startMinute) * proMinute;

  const kopfSpalten = tage.map(eintrag => `
    <div class="kalender-tagkopf ${eintrag.istHeute ? "kalender-tagkopf-heute" : ""}"
         data-tag-oeffnen="${sicher(eintrag.schluessel)}" role="button" tabindex="0">
      ${bearbeitenModus ? `<span class="kalender-tag-plus" aria-hidden="true">+</span>` : ""}
      <div class="kalender-tagname">${WOCHENTAGE[eintrag.datum.getDay()].slice(0, 2)}</div>
      <div class="kalender-tagzahl">${String(eintrag.datum.getDate()).padStart(2, "0")}.${String(eintrag.datum.getMonth() + 1).padStart(2, "0")}.</div>
    </div>`).join("");

  /* Die Ganztagszeile zwischen Kopf und Raster.

     Freie Aufgaben haben keine Uhrzeit – sie ins Zeitraster zu setzen wäre
     gelogen. Echte Kalender lösen das mit einem schmalen Streifen über dem
     Raster, und genau das ist das hier. Die Zeile erscheint nur, wenn in
     dieser Woche überhaupt eine Aufgabe liegt; sonst kostet sie nur Höhe. */
  const ganztagsZeile = ganztagsZeileBauen(tage);

  const tagSpalten = tage.map(eintrag => {
    const istHeuteSpalte = tagesSchluessel(eintrag.datum) === heuteSchluessel;

    const kaesten = spaltenVerteilen(eintrag.termine).map(platz => {
      const termin = platz.termin;
      const beginn = minutenAmTag(termin.start) - startMinute;
      const dauer = minutenAmTag(termin.ende) - minutenAmTag(termin.start);

      const oben = beginn * proMinute;
      // Zwei Bildpunkte Luft nach unten, damit sich Termine optisch nicht
      // berühren. Die Untergrenze ist so gewählt, dass immer zwei Zeilen
      // hineinpassen – Uhrzeit und Titel.
      const kastenHoehe = Math.max(dauer * proMinute - 2, 28);
      const breite = 100 / platz.spaltenGesamt;
      const links = platz.spalte * breite;

      // Die Uhrzeit steht in JEDEM Kästchen, und zwar zuerst.
      //
      // Das war zwischenzeitlich anders: die Idee war, dass man die Zeit an
      // der Zeitachse abliest und der Platz besser dem Raum gehört. Das
      // stimmt aber nicht – die Rasterlinien liegen im Stundentakt, und ob
      // ein Kästchen bei 9:45 oder 10:00 anfängt, sieht man daran eben nicht.
      //
      // Was darunter noch Platz findet, hängt von der Höhe ab.
      const knapp = kastenHoehe < stundeHoehe * 0.8;

      /* Wie viele Zeilen der Titel bekommen darf.

         Vorher war das nicht ausgerechnet, sondern dem "overflow: hidden"
         des Kastens überlassen. Das schnitt die letzte Zeile waagerecht
         durch – man sah eine halbe Buchstabenreihe und wusste nicht, ob da
         noch etwas kommt. Jetzt wird gezählt, was hineinpasst, und der Rest
         bekommt drei Pünktchen. Abgeschnitten wird also immer noch, aber
         sichtbar statt heimlich.

         Die Zahlen sind die im CSS gesetzten Zeilenhöhen. Sie stehen hier
         doppelt, weil JavaScript sie vor dem Zeichnen nicht messen kann. */
      const schmal = SCHMALER_BILDSCHIRM.matches;
      const polsterung = schmal ? 4 : 6;
      const zeitZeile = schmal ? 12 : 14;
      const titelZeile = schmal ? 12 : 15;
      const titelZeilen = Math.max(1, Math.floor(
        (kastenHoehe - polsterung - zeitZeile) / titelZeile));

      /* Die eigene Notiz zum Termin. Bisher stand im Kasten nur ein ✎ und
         man musste tippen, um zu sehen, was man sich notiert hat. Genau
         umgekehrt herum ist es richtig: die Notiz ist der einzige Teil des
         Kastens, den man selbst geschrieben hat. */
      /* Bei einem eigenen Termin steckt in "anmerkung" das Notizfeld aus
         dem Formular – also ebenfalls etwas Selbstgeschriebenes. Es
         gehoert deshalb in die Notizzeile und nicht in die Zeile fuer
         HWR-Hinweise, die als Erste weicht, wenn es eng wird. */
      const hwrHinweis = termin.eigen ? "" : termin.anmerkung;
      /* Modulnotizen gehören in dieselbe Zeile: auch sie hat man selbst
         geschrieben. Durchgestrichen wird die Zeile nur, wenn außer dem
         abgehakten To-do nichts darin steht. */
      const modulTexte = termin.eigen || termin.arbeit ? [] : modulnotizenFuer(termin.titel).map(n => n.text);
      const notiz = [termin.eigen ? termin.anmerkung : "", notizText(termin.id)]
                    .concat(modulTexte).filter(Boolean).join(" · ");
      const notizNurErledigt = notizErledigt(termin.id) && !modulTexte.length
                               && !(termin.eigen && termin.anmerkung);

      const volltext = uhrzeit(termin.start) + "–" + uhrzeit(termin.ende)
                     + " " + termin.titel
                     + (termin.raum ? " · " + termin.raum : "")
                     + (termin.dozent ? " · " + termin.dozent : "")
                     + (termin.anmerkung ? " · " + termin.anmerkung : "")
                     + (notiz ? " · ✎ " + notiz : "");

      /* Antippbar. Auf dem Handy gibt es kein Überfahren mit der Maus, also
         auch keinen Hinweistext – ohne das hier bliebe ein knapper Kasten
         schlicht unlesbar. */
      return `
        <div class="kalender-termin ${termin.eigen ? "kalender-termin-eigen"
                                      : termin.arbeit ? "kalender-termin-arbeit"
                                      : (termin.anmerkung ? "kalender-termin-hinweis" : "")}"
             style="top:${oben}px; height:${kastenHoehe}px; left:${links}%; width:calc(${breite}% - 2px)"
             data-termin="${sicher(termin.id)}"
             role="button" tabindex="0"
             title="${sicher(volltext)}">
          <div class="kalender-termin-zeit">${uhrzeit(termin.start)}<span
               class="kalender-zeit-ende">–${uhrzeit(termin.ende)}</span>${
            notizText(termin.id) || modulTexte.length
              ? ` <span class="kalender-notizzeichen">${
                  istWichtig(termin.id) ? "★" : "✎"}</span>`
              : ""}</div>
          <div class="kalender-termin-titel"
               style="-webkit-line-clamp:${titelZeilen}">${sicher(kurzerTitel(termin.titel))}</div>
          ${knapp ? "" : `
            ${termin.raum ? `<div class="kalender-termin-zeile">${sicher(termin.raum)}</div>` : ""}
            ${hwrHinweis ? `<div class="kalender-termin-zeile"><strong>${sicher(hwrHinweis)}</strong></div>` : ""}`}
          ${notiz ? `<div class="kalender-termin-zeile kalender-termin-notiz${
              notizNurErledigt ? " kalender-termin-notiz-erledigt" : ""}">${
              sicher(notiz)}</div>` : ""}
        </div>`;
    }).join("");

    return `
      <div class="kalender-spalte ${istHeuteSpalte ? "kalender-spalte-heute" : ""}">
        ${rasterLinien.join("")}
        ${istHeuteSpalte && jetztSichtbar
          ? `<div class="kalender-jetzt" style="top:${jetztOben}px"
                 data-start-minute="${startMinute}" data-pro-minute="${proMinute}"
                 data-ende-minute="${bisStunde * 60}"></div>` : ""}
        ${kaesten}
      </div>`;
  }).join("");

  /* Die Mindestbreite einer Tagesspalte steht im CSS, weil sie vom
     Bildschirm abhängt: am großen Bildschirm 96 px, auf dem Handy 0 – dort
     sollen sich fünf Spalten die vorhandene Breite teilen, statt das Raster
     seitlich hinauszuschieben. */
  const spaltenVorlage =
    "var(--zeitspalte) repeat(" + tage.length + ", minmax(var(--tagspalte), 1fr))";

  return `
    <div class="kalender-rahmen">
      <div class="kalender" style="grid-template-columns:${spaltenVorlage}">
        <div class="kalender-ecke"></div>
        ${kopfSpalten}
        ${ganztagsZeile}
        <div class="kalender-zeitachse" style="height:${hoehe}px" data-stunden="${bisStunde - vonStunde}">
          ${stundenBeschriftung.join("")}
        </div>
        ${tagSpalten}
      </div>
    </div>`;
}


/* Die rote Jetzt-Linie wandert jede Minute ein Stück weiter, ohne dass
   der Kalender neu gezeichnet wird. Wie weit, steht an der Linie selbst. */
function jetztLinieVerschieben() {
  const linie = document.querySelector("#tage .kalender-jetzt");
  if (!linie) return;
  const jetzt = new Date();
  const minute = jetzt.getHours() * 60 + jetzt.getMinutes();
  const start = Number(linie.getAttribute("data-start-minute"));
  const ende = Number(linie.getAttribute("data-ende-minute"));
  const proMinute = Number(linie.getAttribute("data-pro-minute"));
  if (!isFinite(start) || !isFinite(proMinute)) return;
  linie.hidden = minute < start || minute > ende;
  linie.style.top = ((minute - start) * proMinute) + "px";
}


/* --- Ansicht 3: der ganze Monat (seit 16.11.2026) ------------------------

   Wie die Monatsübersicht im Kalender auf dem iPhone: sieben Spalten von
   Montag bis Sonntag, je Woche eine Zeile, in jedem Tag die Zahl und
   darunter kleine farbige Streifen für das, was dort steht. Ein Tippen
   auf einen Tag öffnet das Tagesfenster – dasselbe wie in der Wochen-
   ansicht, mit allen Knöpfen.

   Was in den Streifen steht:
     - Ganztägiges und Mehrtägiges als EIN Balken über seine Tage
     - Vorlesungen und eigene Termine, je Fach und Tag einmal: drei Blöcke
       desselben Fachs hintereinander sind hier ein Streifen, nicht drei
     - offene To-dos
   Was fehlt: die Arbeitstage aus dem Uni-Plan. In einer Praxisphase
   stünde sonst an jedem Werktag "Arbeit", und der Monat sähe überall
   gleich voll aus. Im Tagesfenster steht sie weiterhin.

   Mehr als monatBahnen() Streifen passen nicht in einen Tag. Der Rest
   steht als "+2" darunter. */

const MONATSNAMEN = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli",
                     "August", "September", "Oktober", "November", "Dezember"];

function monatsAnfang(datum) {
  return new Date(datum.getFullYear(), datum.getMonth(), 1);
}

/* Die Wochen eines Monats, jede als sieben Tage von Montag bis Sonntag.
   Die erste und die letzte reichen in die Nachbarmonate hinein. Je nach
   Monat sind es vier (Februar, der am Montag beginnt) bis sechs Zeilen. */
function monatWochen(monat) {
  const wochen = [];
  const naechsterMonat = new Date(monat.getFullYear(), monat.getMonth() + 1, 1);
  for (let montag = montagDerWoche(monat); montag < naechsterMonat; montag = tageDazu(montag, 7)) {
    const woche = [];
    for (let versatz = 0; versatz < 7; versatz++) woche.push(tageDazu(montag, versatz));
    wochen.push(woche);
  }
  return wochen;
}

/* Von der Woche zum Monat, beim Umschalten in die Monatsansicht.

   Steht die laufende Woche da, ist der laufende Monat gemeint – auch
   wenn die Woche am Monatsrand liegt. Sonst entscheidet der Donnerstag,
   so wie bei der Kalenderwoche: er liegt in dem Monat, zu dem die Woche
   mehrheitlich gehört. */
function monatZurWoche(montag, jetzt) {
  if (tagesSchluessel(montag) === tagesSchluessel(montagDerWoche(jetzt))) return monatsAnfang(jetzt);
  return monatsAnfang(tageDazu(montag, 3));
}

/* Und zurück. Passt die Woche, die vorher zu sehen war, noch zum Monat,
   bleibt sie stehen: wer nur kurz in den Monat schaut, soll danach nicht
   woanders landen. Sonst die laufende Woche, wenn es der laufende Monat
   ist, und in jedem anderen Monat die Woche mit dem Ersten. */
function wocheZumMonat(monat, montagVorher, jetzt) {
  if (tagesSchluessel(monatZurWoche(montagVorher, jetzt)) === tagesSchluessel(monat)) return montagVorher;
  if (tagesSchluessel(monatsAnfang(jetzt)) === tagesSchluessel(monat)) return montagDerWoche(jetzt);
  return montagDerWoche(monat);
}

/* Wie viele Streifen in einen Tag passen. Am Handy drei, sonst wäre der
   Monat höher als der Bildschirm; am großen Bildschirm vier. */
function monatBahnen() {
  return typeof window !== "undefined" && window.innerWidth >= 700 ? 4 : 3;
}

function monatBauen(monat, jetzt, sichtbar) {
  const heute = tagesSchluessel(jetzt);

  // Die Termine einmal nach Tagen ablegen, statt für jeden der bis zu
  // 42 Tage alle Termine des Semesters durchzusehen.
  const nachTag = new Map();
  for (const termin of alleAngezeigtenTermine()) {
    if (termin.arbeit) continue;
    const schluessel = tagesSchluessel(termin.start);
    if (!nachTag.has(schluessel)) nachTag.set(schluessel, []);
    nachTag.get(schluessel).push(termin);
  }

  const kopf = [1, 2, 3, 4, 5, 6, 0].map(wochentag =>
    `<span${wochentag === 0 || wochentag === 6 ? ` class="monat-kopf-we"` : ""}>${
      WOCHENTAGE[wochentag].slice(0, 2)}</span>`).join("");

  return `
    <div class="kalender-rahmen monat-rahmen">
      <div class="monat" style="--monat-bahnen:${sichtbar}">
        <div class="monat-kopf" aria-hidden="true">${kopf}</div>
        ${monatWochen(monat).map(woche =>
            monatWocheBauen(woche, monat, heute, nachTag, sichtbar)).join("")}
      </div>
    </div>`;
}

/* Eine Wochenzeile. Die Streifen liegen in Bahnen übereinander, nach
   derselben Regel wie die Ganztagszeile der Wochenansicht: jeder Eintrag
   kommt in die oberste Bahn, die an all seinen Tagen noch frei ist. */
function monatWocheBauen(woche, monat, heute, nachTag, sichtbar) {
  const schluessel = woche.map(tag => tagesSchluessel(tag));
  const fremd = woche.map(tag => tag.getMonth() !== monat.getMonth());
  const eintraege = [];

  // 1. Ganztägiges: ein Balken über alle Tage, die es in dieser Woche hat.
  const gesehen = new Map();
  schluessel.forEach((tag, spalte) => {
    for (const termin of ganztagsTermineFuerTag(tag)) {
      if (gesehen.has(termin.id)) { gesehen.get(termin.id).bis = spalte; continue; }
      const eintrag = {
        von: spalte, bis: spalte, text: termin.titel,
        klasse: termin.wichtig ? "monat-streifen-wichtig"
              : termin.urlaub ? "monat-streifen-urlaub" : "monat-streifen-eigen",
        // Geht es vor oder nach dieser Woche weiter, fehlt dort die Rundung.
        weiterLinks: termin.start.slice(0, 10) < schluessel[0],
        weiterRechts: (termin.ende || termin.start).slice(0, 10) > schluessel[6],
      };
      gesehen.set(termin.id, eintrag);
      eintraege.push(eintrag);
    }
  });
  eintraege.sort((a, b) => (b.bis - b.von) - (a.bis - a.von) || a.von - b.von);

  // 2. Termine mit Uhrzeit, in der Reihenfolge des Tages. Je Titel einer.
  schluessel.forEach((tag, spalte) => {
    const titelGesehen = new Set();
    for (const termin of nachTag.get(tag) || []) {
      if (titelGesehen.has(termin.titel)) continue;
      titelGesehen.add(termin.titel);
      eintraege.push({
        von: spalte, bis: spalte, text: kurzerTitel(termin.titel),
        klasse: termin.wichtig || istWichtig(termin.id) ? "monat-streifen-wichtig"
              : termin.eigen ? "monat-streifen-eigen"
              : termin.anmerkung ? "monat-streifen-hinweis" : "",
      });
    }
  });

  // 3. Offene To-dos. Abgehaktes steht im Tagesfenster, hier wäre es nur
  //    ein durchgestrichener Streifen, der Platz wegnimmt.
  schluessel.forEach((tag, spalte) => {
    for (const aufgabe of aufgabenFuerTag(tag)) {
      if (aufgabe.erledigt) continue;
      eintraege.push({
        von: spalte, bis: spalte, text: aufgabe.text,
        klasse: aufgabe.wichtig ? "monat-streifen-wichtig" : "monat-streifen-todo",
      });
    }
  });

  // Bahnen vergeben: belegt[bahn][spalte] = true
  const belegt = [];
  for (const eintrag of eintraege) {
    let bahn = 0;
    for (;; bahn++) {
      if (!belegt[bahn]) belegt[bahn] = [];
      let frei = true;
      for (let s = eintrag.von; s <= eintrag.bis; s++) if (belegt[bahn][s]) frei = false;
      if (frei) break;
    }
    for (let s = eintrag.von; s <= eintrag.bis; s++) belegt[bahn][s] = true;
    eintrag.bahn = bahn;
  }

  const anzahl = [0, 0, 0, 0, 0, 0, 0];     // alles an diesem Tag
  const versteckt = [0, 0, 0, 0, 0, 0, 0];  // was keinen Platz mehr hatte
  const streifen = eintraege.map(eintrag => {
    for (let s = eintrag.von; s <= eintrag.bis; s++) {
      anzahl[s]++;
      if (eintrag.bahn >= sichtbar) versteckt[s]++;
    }
    if (eintrag.bahn >= sichtbar) return "";
    // Liegt ein Streifen ganz im Nachbarmonat, ist er blass wie die Zahl.
    let nurFremd = true;
    for (let s = eintrag.von; s <= eintrag.bis; s++) if (!fremd[s]) nurFremd = false;
    return `<div class="monat-streifen ${eintrag.klasse}${
              eintrag.weiterLinks ? " monat-streifen-weiter-links" : ""}${
              eintrag.weiterRechts ? " monat-streifen-weiter-rechts" : ""}${
              nurFremd ? " monat-streifen-fremd" : ""}"
         style="grid-column:${eintrag.von + 1} / ${eintrag.bis + 2}; grid-row:${eintrag.bahn + 2}"
         aria-hidden="true">${sicher(eintrag.text)}</div>`;
  }).join("");

  /* Die Tage selbst liegen als Knöpfe UNTER den Streifen und reichen über
     die ganze Zeilenhöhe. Die Streifen lassen Tippen durch (pointer-events
     im Stilblatt): wohin man in einem Tag auch tippt, es öffnet den Tag.
     Was dort steht, sagt der Knopf selbst an, die Streifen sind für
     Vorleseprogramme ausgeblendet – sonst stünde alles doppelt da. */
  const tage = woche.map((datum, spalte) => {
    const ansage = WOCHENTAGE[datum.getDay()] + ", " + datumKurz(datum)
      + (schluessel[spalte] === heute ? ", heute" : "")
      + (anzahl[spalte] ? ", " + anzahl[spalte] + (anzahl[spalte] === 1 ? " Eintrag" : " Einträge") : "");
    return `<button type="button" class="monat-tag${
                schluessel[spalte] === heute ? " monat-tag-heute" : ""}${
                fremd[spalte] ? " monat-tag-fremd" : ""}${
                spalte >= 5 ? " monat-tag-we" : ""}"
              style="grid-column:${spalte + 1}"
              data-tag-oeffnen="${sicher(schluessel[spalte])}"
              aria-label="${sicher(ansage)}"><span class="monat-zahl">${datum.getDate()}</span></button>`;
  }).join("");

  const mehr = versteckt.map((n, spalte) => n
    ? `<div class="monat-mehr${fremd[spalte] ? " monat-streifen-fremd" : ""}"
            style="grid-column:${spalte + 1}" aria-hidden="true">+${n}</div>` : "").join("");

  return `<div class="monat-woche">${tage}${streifen}${mehr}</div>`;
}


/* Ein angetipptes Kalenderkästchen ausführlich zeigen.

   Im Kalender ist der Platz begrenzt – ein 45-Minuten-Kästchen ist keine
   50 Bildpunkte hoch. Am Rechner half der Hinweistext beim Überfahren mit
   der Maus, auf dem Handy gibt es den nicht. Deshalb dieses Fenster: das
   Raster zeigt, was hineinpasst, ein Tippen zeigt alles. */
// Welcher Termin im Terminfenster steht - zum Neuzeichnen nach einer Modulnotiz.
let terminFensterKennung = "";

function terminFensterZeigen(kennung) {
  const termin = terminZuKennung(kennung);
  const fenster = document.getElementById("terminHintergrund");
  const inhalt = document.getElementById("terminInhalt");
  if (!termin || !fenster || !inhalt) return;
  // Ein anderer Termin: ein offenes Notizfeld vom vorigen gehört nicht hierher.
  if (terminFensterKennung !== kennung && offeneModulnotiz.indexOf("fenster:") === 0) offeneModulnotiz = "";
  terminFensterKennung = kennung;

  /* Die Erinnerung steht am eigenen Termin, nicht an der Plandarstellung.
     eigeneTermineAlsPlan() lässt sie weg, weil ein HWR-Termin keine hat -
     hier wird sie deshalb beim Original nachgeschlagen. */
  const eigener = termin.eigen ? terminZuEigenerKennung(kennung) : null;

  const zeilen = [
    ["Wann", zeitpunktLesbar(termin.start) + "–" + uhrzeit(termin.ende)],
    ["Erinnerung", eigener && eigener.erinnerung
                     ? "🔔 " + erinnerungLesbar(eigener) : ""],
    ["Raum", termin.raum],
    ["Dozent", termin.dozent],
    ["Gruppe", termin.gruppe],
    ["Art", termin.art],
    ["Hinweis der HWR", termin.anmerkung],
    ["Woher", termin.arbeit
      ? "Praxisphase laut Uni-Plan. Arbeitszeit und Urlaub unter ⚙ → Uni-Plan." : ""],
    ["Korrigiert", termin.korrektur],
  ].filter(zeile => zeile[1]);

  inhalt.innerHTML = `
    <h3 class="termin-titel">${sicher(termin.titel)}</h3>
    <dl class="termin-liste">
      ${zeilen.map(zeile => `
        <dt>${sicher(zeile[0])}</dt>
        <dd>${sicher(zeile[1])}</dd>`).join("")}
    </dl>
    ${notizText(kennung) ? `
      <div class="termin-notiz termin-todo${notizErledigt(kennung) ? " termin-todo-erledigt" : ""}">
        <button type="button" class="todo-haken" data-todo-haken="${sicher(kennung)}"
                aria-label="${notizErledigt(kennung) ? "Wieder öffnen" : "Als erledigt abhaken"}">${
          notizErledigt(kennung) ? "✓" : ""}</button>
        <div>
          <div class="termin-notiz-kopf">${istWichtig(kennung) ? "★ " : ""}To-do</div>
          <div class="termin-todo-text">${sicher(notizText(kennung))}</div>
        </div>
      </div>` : ""}
    ${terminZettelZeichnen(termin, kennung)}
    <div class="filter-knoepfe">
      <button type="button" class="knopf-schlicht" data-notiz-bearbeiten="${sicher(kennung)}">
        ${notizText(kennung) ? "To-do bearbeiten" : "+ To-do"}
      </button>
      ${termin.eigen ? `
        <button type="button" class="knopf-schlicht knopf-betont"
                data-termin-bearbeiten="${sicher(kennung)}">
          Termin ändern
        </button>` : ""}
    </div>`;

  fenster.hidden = false;
}

/* Der Abschnitt "Notizen" im Terminfenster.

   Das ist die Rückrichtung der Verknüpfungen und der eigentliche Zweck der
   ganzen Sache: man tippt einen Termin an und sieht, was man sich dazu
   notiert hat. Ohne das müsste man wissen, dass es eine Notiz gibt, und
   sie im Notizbuch suchen – dann könnte man sie auch gleich weglassen.

   Gezeigt wird beides zusammen: was an genau diesem Termin hängt und was
   am Modul. Woran genau, steht an der Notiz selbst, damit man beim Ändern
   nicht daneben greift. */
/* Hier treffen zwei Sorten Notiz aufeinander, und das Fenster muss sie
   auseinanderhalten:

   - Die KURZNOTIZ hängt an genau diesem Termin, ist eine Zeile lang und
     steht im Kalenderkästchen. "11:25 Beginn".
   - Eine NOTIZ aus dem Notizbuch steht für sich, ist so lang wie man will
     und kann an mehreren Terminen gleichzeitig hängen.

   Deshalb heißt die erste im Terminfenster ausdrücklich "Kurznotiz". Beide
   "Notiz" zu nennen wäre bequem und genau einmal verwirrend gewesen -
   nämlich jedes Mal. */
function terminZettelZeichnen(termin, kennung) {
  const passende = zettelFuerTermin(kennung);
  const fach = termin.eigen || termin.arbeit ? "" : termin.titel;

  /* Neue Notizen zum Modul entstehen hier als Modulnotiz (eine Zeile,
     nicht im Notizbuch). Notizen aus dem Notizbuch, die mit dem Termin
     oder Modul verknüpft sind, stehen weiter darunter. */
  const modulTeil = fach ? `
    <div class="termin-modulnotizen">
      <div class="termin-notiz-kopf">✎ Notizen zum Modul</div>
      ${modulnotizenZeichnen(termin, "fenster:" + kennung, true)}
      ${offeneModulnotiz === "fenster:" + kennung ? "" : `
        <button type="button" class="knopf-schlicht" data-modulnotiz-neu="fenster:${sicher(kennung)}">
          + Notiz
        </button>`}
    </div>` : "";
  const knoepfe = modulTeil + (fach && zettelFuerFach(fach).length > 0 ? `
    <div class="termin-zettel-knoepfe">
      <button type="button" class="knopf-schlicht" data-zettel-fach="${sicher(fach)}">
        Alle Notizen zum Modul
      </button>
    </div>` : "");

  if (passende.length === 0) return knoepfe;

  return `
    <div class="termin-zettel">
      <div class="termin-notiz-kopf">✎ Notizen</div>
      ${passende.map(z => `
        <button type="button" class="termin-zettel-zeile"
                data-zettel-oeffnen="${sicher(z.id)}">
          <strong>${z.wichtig ? "★ " : ""}${sicher(zettelTitel(z))}</strong>
          <small>${z.verweise.indexOf("termin:" + kennung) >= 0
                    ? "zu diesem Termin" : "zum Modul"}</small>
        </button>`).join("")}
    </div>
    ${knoepfe}`;
}




/* -------------------------------------------------------------------------
   4b. Der Bereich "To-dos"

   Sammelt zwei Sorten von Dingen:

   1. deine eigenen Notizen – die kann man abhaken
   2. Hinweise, die schon im HWR-Plan stehen (ONLINE, Klausur, Exkursion)

   Beides sortiert nach Datum, Vergangenes getrennt vom Kommenden.
   ------------------------------------------------------------------------- */

/* Sucht zu einer Termin-Kennung den Termin. Notizen können auch an Terminen
   hängen, die inzwischen aus dem Zeitfenster gefallen sind – dann gibt es
   hier nichts, und der Eintrag wird als "Termin nicht mehr im Plan" gezeigt,
   statt still zu verschwinden. */
function terminZuKennung(kennung) {
  // Arbeit aus dem Uni-Plan: nicht gespeichert, sondern ausgerechnet.
  if (String(kennung).indexOf("arbeit-") === 0) {
    return arbeitsTermine().filter(t => t.id === kennung)[0] || null;
  }
  /* Erst die eigenen. Sie stehen nicht in STUNDENPLAN.termine, würden also
     sonst nicht gefunden – und damit hinge eine Notiz an einem eigenen
     Termin im Leeren. */
  const eigener = eigeneTermineAlsPlan().filter(t => t.id === kennung)[0];
  if (eigener) return eigener;
  const ganztags = eigeneTermine.filter(t => t.id === kennung)[0];
  if (ganztags) {
    return { id: ganztags.id, start: ganztags.start, ende: ganztags.ende,
             titel: ganztags.titel, raum: ganztags.ort || "", dozent: "",
             anmerkung: ganztags.notiz || "", art: "eigen", gruppe: "",
             eigen: true, ganztags: true };
  }
  return terminZuKennungAusPlan(kennung);
}

function terminZuKennungAusPlan(kennung) {
  return STUNDENPLAN.termine.filter(t => t.id === kennung)[0] || null;
}

/* Baut die Liste für den To-do-Bereich – aus beiden Quellen.

   Notizen hängen an einer Vorlesung und werden nach deren Anfangszeit
   einsortiert. Freie Aufgaben haben nur einen Tag; damit sie an diesem Tag
   oben stehen, bekommen sie beim Sortieren die Uhrzeit 00:00. */
function aufgabenSammeln() {
  const liste = [];

  for (const kennung of Object.keys(notizen)) {
    const termin = terminZuKennung(kennung);
    liste.push({
      kennung: kennung,
      art: "notiz",
      text: notizen[kennung].text,
      erledigt: notizen[kennung].erledigt,
      wichtig: Boolean(notizen[kennung].wichtig),
      termin: termin,
      // Ohne Termin ans Ende sortieren.
      start: termin ? termin.start : "9999",
    });
  }

  for (const aufgabe of aufgaben) {
    liste.push({
      kennung: aufgabe.id,
      art: "aufgabe",
      text: aufgabe.text,
      erledigt: aufgabe.erledigt,
      wichtig: Boolean(aufgabe.wichtig),
      termin: null,
      datum: aufgabe.datum,
      erinnerung: aufgabe.erinnerung || "",
      erinnerungVorgabe: aufgabe.erinnerungVorgabe || "",
      // Ohne Datum ans Ende sortieren, wie die Notiz ohne Termin.
      start: aufgabe.datum ? aufgabe.datum + "T00:00" : "9999",
    });
  }

  /* Streng nach Datum und Uhrzeit, das Früheste zuerst.

     Bis zum 02.10.2026 stand Wichtiges innerhalb einer Zeitgruppe oben.
     Das sah durcheinander aus: unter "Nächste Woche" kam Samstag vor
     Dienstag, nur weil am Samstag ein Stern war. Der Stern bleibt als
     Markierung, die Reihenfolge macht der Kalender.

     Bei gleichem Zeitpunkt entscheidet der Text, damit die Folge bei
     jedem Neuzeichnen dieselbe ist. */
  liste.sort((a, b) => a.start.localeCompare(b.start) || String(a.text).localeCompare(String(b.text), "de"));
  return liste;
}

/* Die Hinweise aus dem Stundenplan – zusammengefasst.

   Ohne Zusammenfassen stünde der 04.09. sechsmal untereinander mit
   "online": das sind sechs Zeitblöcke desselben Fachs am selben Tag. Für
   eine Übersicht ist das eine Zeile, von der ersten bis zur letzten Uhrzeit.
   Zusammengefasst wird nach Tag, Fach und Wortlaut des Hinweises. */
function hinweiseSammeln() {
  const nachSchluessel = new Map();

  for (const termin of sichtbareTermine()) {
    if (!termin.anmerkung) continue;
    const schluessel = termin.start.slice(0, 10) + "|" + termin.titel + "|" + termin.anmerkung;
    const vorhanden = nachSchluessel.get(schluessel);
    if (vorhanden) {
      if (termin.start < vorhanden.start) vorhanden.start = termin.start;
      if (termin.ende > vorhanden.ende) vorhanden.ende = termin.ende;
      vorhanden.anzahl += 1;
    } else {
      nachSchluessel.set(schluessel, {
        start: termin.start,
        ende: termin.ende,
        titel: termin.titel,
        anmerkung: termin.anmerkung,
        raum: termin.raum,
        anzahl: 1,
      });
    }
  }

  return [...nachSchluessel.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/* Ist ein Zeitpunkt schon vorbei? Verglichen wird auf den Tag genau: ein
   Termin, der heute früher war, gilt nicht als vergangen – die Notiz dazu
   ist ja womöglich noch aktuell. */
function istVorbei(zeitangabe) {
  return zeitangabe.slice(0, 10) < tagesSchluessel(new Date());
}

/* Die Zeitgruppen, in denen offene Aufgaben stehen – in dieser Reihenfolge.

   Eine flache Liste nach Datum war ab einem Dutzend Einträgen unübersicht-
   lich: man sah nicht mehr, was drängt und was noch Zeit hat. Vor allem
   Überfälliges ging unter, weil es zwar oben stand, sich aber nicht vom
   Rest abhob.

   "ohne" fängt die Notizen ab, deren Termin nicht mehr im Plan steht – etwa
   weil das Semester weitergelaufen ist. Ohne dieses Fach hätten sie keins,
   und "keins" hieße hier: nicht angezeigt. */
const ZEITGRUPPEN = [
  { schluessel: "ueberfaellig", titel: "Überfällig", klasse: "todo-gruppe-dringend" },
  { schluessel: "heute",        titel: "Heute" },
  { schluessel: "morgen",       titel: "Morgen" },
  { schluessel: "woche",        titel: "Diese Woche" },
  { schluessel: "naechste",     titel: "Nächste Woche" },
  { schluessel: "spaeter",      titel: "Später" },
  // To-dos, die du bewusst ohne Fälligkeitstag angelegt hast.
  { schluessel: "ohneDatum",    titel: "Ohne Datum" },
  { schluessel: "ohne",         titel: "Ohne Termin im Plan" },
];

/* In welches Fach ein Eintrag gehört.

   Wichtig ist hier vor allem eins: die Funktion gibt IMMER etwas zurück.
   Fiele ein Eintrag durch alle Bedingungen, wäre er in der Anzeige
   verschwunden – und niemand würde es merken, weil nichts fehlt, was man
   vermissen könnte. Deshalb ist "spaeter" nicht die letzte Bedingung,
   sondern der Rückfall. tests/test_gruppen.js prüft genau das. */
function zeitgruppeVon(eintrag, heuteDatum) {
  const bezug = eintrag.art === "aufgabe"
    ? eintrag.datum
    : (eintrag.termin ? eintrag.termin.start.slice(0, 10) : "");

  if (!bezug) return eintrag.art === "aufgabe" ? "ohneDatum" : "ohne";

  const heute = tagesSchluessel(heuteDatum);
  if (bezug < heute) return "ueberfaellig";
  if (bezug === heute) return "heute";
  if (bezug === tagesSchluessel(tageDazu(heuteDatum, 1))) return "morgen";

  /* Die Woche endet sonntags. Wichtig ist, dass "diese Woche" von HEUTE aus
     gerechnet wird und nicht von Montag: am Freitag heißt "diese Woche"
     noch Samstag und Sonntag, nicht die vier Tage davor. Die liegen in
     "Überfällig". */
  const dieseWocheEnde = tagesSchluessel(tageDazu(montagDerWoche(heuteDatum), 6));
  if (bezug <= dieseWocheEnde) return "woche";

  const naechsteWocheEnde = tagesSchluessel(tageDazu(montagDerWoche(heuteDatum), 13));
  if (bezug <= naechsteWocheEnde) return "naechste";

  return "spaeter";
}

/* Verteilt die Einträge auf die Fächer. Gibt eine Zuordnung
   Fachschlüssel -> Liste zurück, leere Fächer eingeschlossen. */
function nachZeitgruppen(eintraege, heuteDatum) {
  const faecher = {};
  for (const gruppe of ZEITGRUPPEN) faecher[gruppe.schluessel] = [];

  for (const eintrag of eintraege) {
    const fach = zeitgruppeVon(eintrag, heuteDatum);

    /* Doppelter Boden.

       zeitgruppeVon() gibt immer eines der bekannten Fächer zurück - aber
       wenn dort jemals eine Bedingung dazukommt und der Rückfall verrutscht,
       stünde hier "faecher[undefined].push(...)". Das ist kein stiller
       Fehler, sondern ein Absturz mitten im Zeichnen: der ganze To-do-
       Bereich bliebe leer, samt der Aufgaben, die richtig zugeordnet waren.

       Lieber ein Eintrag an der falschen Stelle als zwanzig unsichtbare. */
    (faecher[fach] || faecher.spaeter).push(eintrag);
  }
  return faecher;
}

function todosZeichnen() {
  const alle = aufgabenSammeln();
  const offen = alle.filter(a => !a.erledigt);
  const erledigt = alle.filter(a => a.erledigt);
  const hinweise = hinweiseSammeln().filter(h => !istVorbei(h.start));

  const stuecke = [];
  const faecher = nachZeitgruppen(offen, new Date());

  /* Der Kopf zeigt nur noch die Zahlen. Den Verteilungsbalken darunter
     gab es vom 24.09. bis 02.10.2026; er kam wieder raus. */
  stuecke.push(bereichKarte({
    titel: "Meine To-dos",
    symbol: "todos", farbe: "gruen",
    unterzeile: [offen.length + " offen",
                 faecher.ueberfaellig.length ? faecher.ueberfaellig.length + " überfällig" : "",
                 erledigt.length ? erledigt.length + " erledigt" : ""].filter(Boolean).join(" · "),
    rechts: seite === "todos" && offeneNotiz && offeneNotiz.indexOf("neu:") === 0 ? "" : `
      <button type="button" class="knopf-schlicht start-klein"
              data-aufgabe-neu="${sicher(tagesSchluessel(new Date()))}">+ Neues To-do</button>`,
    klasse: "bereich-kopf",
  }));

  /* Wird gerade eine neue Aufgabe geschrieben, steht das Feld gleich
     darunter – aber nur, wenn man im Reiter To-dos ist. Sonst gäbe es das
     Feld zweimal (hier versteckt, und im Plan sichtbar), und das Speichern
     läse womöglich das versteckte. */
  if (seite === "todos" && offeneNotiz && offeneNotiz.indexOf("neu:") === 0) {
    stuecke.push(`
      <div class="todo todo-offen-bearbeiten todo-einzeln">
        ${notizFeldZeichnen(offeneNotiz, "", offeneNotiz.slice(4))}
      </div>`);
  }

  /* Jede Zeitgruppe ist eine eigene Karte, mit einem Farbpunkt im Kopf,
     der zur Farbe im Balken oben passt. */
  const GRUPPEN_FARBE = { ueberfaellig: "rot", heute: "gelb", morgen: "blau", woche: "blau",
                          naechste: "lila", spaeter: "grau", ohneDatum: "grau", ohne: "grau" };

  if (alle.length === 0) {
    stuecke.push(`
      <p class="leer-text">Keine To-dos.</p>`);
  } else if (offen.length === 0) {
    stuecke.push(`<p class="leer-text">Nichts offen. Alles abgehakt.</p>`);
  } else {
    for (const gruppe of ZEITGRUPPEN) {
      const drin = faecher[gruppe.schluessel];
      if (drin.length === 0) continue;          // leere Fächer bleiben stumm
      stuecke.push(`
        <section class="start-karte gruppen-karte gruppen-karte-${gruppe.schluessel}">
          <div class="start-karte-kopf todo-gruppe ${gruppe.klasse || ""}">
            <span class="gruppen-punkt gruppen-punkt-${GRUPPEN_FARBE[gruppe.schluessel] || "grau"}"></span>
            <div class="start-karte-titel"><h2>${sicher(gruppe.titel)}</h2></div>
            <span class="todo-anzahl">${drin.length}</span>
          </div>
          <div class="start-karte-inhalt">
            ${drin.map(e => aufgabeZeichnen(e, gruppe.schluessel)).join("")}
          </div>
        </section>`);
    }
  }

  /* Erledigtes ist zugeklappt.

     Es soll nicht weg sein - man will nachsehen können, was man schon
     abgehakt hat. Aber es soll auch nicht die halbe Seite füllen, während
     oben drei offene Sachen stehen. <details> merkt sich sein Auf und Zu
     nicht über das Neuzeichnen hinweg, deshalb die Variable daneben. */
  if (erledigt.length > 0) {
    stuecke.push(`
      <details class="start-karte gruppen-karte todo-erledigt-fach" ${erledigteOffen ? "open" : ""}>
        <summary class="start-karte-kopf todo-gruppe">
          <span class="gruppen-punkt gruppen-punkt-gruen"></span>
          <div class="start-karte-titel"><h2>Erledigt</h2></div>
          <span class="todo-anzahl">${erledigt.length}</span>
        </summary>
        <div class="start-karte-inhalt">
          ${erledigt.map(e => aufgabeZeichnen(e, "erledigt")).join("")}
        </div>
      </details>`);
  }

  // --- Hinweise aus dem Plan ------------------------------------------
  stuecke.push(bereichKarte({
    titel: "Hinweise aus dem Stundenplan",
    symbol: "hinweis", farbe: "gelb",
    unterzeile: hinweise.length ? hinweise.length + (hinweise.length === 1 ? " Hinweis" : " Hinweise") : "",
    inhalt: hinweise.length === 0
      ? `<p class="start-leer">Für die kommenden Wochen ist nichts vermerkt.</p>`
      : hinweise.map(hinweisZeichnen).join(""),
    klasse: "gruppen-karte",
  }));

  document.getElementById("todoInhalt").innerHTML = stuecke.join("");

  const fach = document.querySelector(".todo-erledigt-fach");
  if (fach) fach.addEventListener("toggle", () => { erledigteOffen = fach.open; });
}

/* Eine Zeile im To-do-Bereich.

   "fach" sagt, in welcher Zeitgruppe der Eintrag gerade steht. Gebraucht
   wird das nur fuer eine Kleinigkeit: unter der roten Ueberschrift
   "Ueberfaellig" muss nicht an jedem einzelnen Eintrag noch einmal "vorbei"
   stehen. Im Fach "Erledigt" dagegen schon - dort stehen auch Sachen, die
   rechtzeitig fertig wurden. */
function aufgabeZeichnen(aufgabe, fach) {
  const termin = aufgabe.termin;

  let wann;
  if (aufgabe.art === "aufgabe") {
    // Freie Aufgabe: nur ein Tag, keine Uhrzeit und kein Fach. Unter der
    // Überschrift "Ohne Datum" wäre "Ohne Datum" an jeder Zeile doppelt.
    wann = aufgabe.datum ? tagLesbar(aufgabe.datum)
                         : (fach === "ohneDatum" ? "" : "Ohne Datum");
  } else if (!termin) {
    wann = "Termin steht nicht mehr im Plan";
  } else {
    wann = zeitpunktLesbar(termin.start) + "–" + uhrzeit(termin.ende)
         + " · " + termin.titel;
  }

  const bezugstag = aufgabe.art === "aufgabe"
    ? aufgabe.datum
    : (termin ? termin.start : "");
  const vorbei = bezugstag && istVorbei(bezugstag) && !aufgabe.erledigt;
  // Unter "Ueberfaellig" waere die Marke eine Doppelung.
  const markeZeigen = vorbei && fach !== "ueberfaellig";

  // Wird der Eintrag gerade bearbeitet, steht hier das Textfeld statt der Zeile.
  // Nur im Reiter To-dos selbst – siehe todosZeichnen().
  if (offeneNotiz === aufgabe.kennung && seite === "todos") {
    return `
      <div class="todo todo-offen-bearbeiten">
        ${wann ? `<div class="todo-wann">${sicher(wann)}</div>` : ""}
        ${notizFeldZeichnen(aufgabe.kennung, aufgabe.text,
                            aufgabe.art === "aufgabe" ? aufgabe.datum : undefined)}
      </div>`;
  }

  const klassen = "todo"
    + (aufgabe.erledigt ? " todo-erledigt" : "")
    + (vorbei ? " todo-vorbei" : "")
    + (aufgabe.wichtig && !aufgabe.erledigt ? " todo-wichtig" : "");

  return `
    <div class="${klassen}">
      <button type="button" class="todo-haken"
              data-todo-haken="${sicher(aufgabe.kennung)}"
              aria-label="${aufgabe.erledigt ? "Wieder öffnen" : "Als erledigt abhaken"}">
        ${aufgabe.erledigt ? "✓" : ""}
      </button>
      <div class="todo-inhalt" data-notiz-oeffnen="${sicher(aufgabe.kennung)}">
        <div class="todo-text">${
          aufgabe.wichtig ? `<span class="todo-stern">★</span>` : ""
        }${sicher(aufgabe.text)}</div>
        ${wann || markeZeigen ? `<div class="todo-wann">
          ${markeZeigen ? `<span class="todo-marke-vorbei">vorbei</span> ` : ""}${sicher(wann)}
        </div>` : ""}
        ${aufgabe.erinnerung && !aufgabe.erledigt ? `
          <div class="todo-erinnerung">🔔 ${sicher(erinnerungLesbar(aufgabe))}</div>`
          : ""}
      </div>
    </div>`;
}

function hinweisZeichnen(hinweis) {
  const wann = zeitpunktLesbar(hinweis.start) + "–" + uhrzeit(hinweis.ende);
  return `
    <div class="todo todo-hinweis">
      <div class="todo-symbol">!</div>
      <div class="todo-inhalt">
        <div class="todo-text">${sicher(hinweis.anmerkung)}</div>
        <div class="todo-wann">
          ${sicher(wann + " · " + hinweis.titel
                   + (hinweis.raum ? " · " + hinweis.raum : ""))}
        </div>
      </div>
    </div>`;
}


/* -------------------------------------------------------------------------
   5. Änderungen

   abgleich.py hält fest, was sich seit dem letzten Abruf geändert hat.
   Hier wird dieser Verlauf angezeigt – und oben ein Hinweis, falls seit
   deinem letzten Besuch etwas dazugekommen ist.
   ------------------------------------------------------------------------- */

/* Änderungen an abgewählten Fächern gehen dich nichts an – die werden
   genauso ausgeblendet wie die Termine selbst. */
function sichtbareBloecke() {
  return (STUNDENPLAN.aenderungen || [])
    .map(block => ({
      erkanntAm: block.erkanntAm,
      eintraege: block.eintraege.filter(
        e => !fremdeGruppe(e.termin) && !abgewaehlteFaecher.has(e.termin.titel)),
    }))
    .filter(block => block.eintraege.length > 0);
}

/* Wie viele Änderungen du noch nicht gesehen hast. Solange es welche
   gibt, steht auf der Übersicht ein großer Hinweis. "Gesehen" dort oder
   ein Blick in die Liste setzt die Zahl zurück. */
function ungeseheneAenderungen() {
  return startAenderungen().length;
}

function aenderungenAlsGesehenMerken() {
  const bloecke = sichtbareBloecke();
  if (bloecke.length === 0) return;
  try {
    localStorage.setItem(SPEICHER_GESEHEN, bloecke[0].erkanntAm);
    // Alles bis hier gilt jetzt als erledigt, einzelne Haken braucht es nicht mehr.
    localStorage.removeItem(SPEICHER_ABGEHAKT);
  } catch (fehler) { /* egal */ }
}

/* Setzt die kleinen Zahlen an den Reitern. Sie sind der Grund, warum man den
   Plan gar nicht erst aufmachen muss, um zu sehen, ob etwas ansteht. */
function reiterZahlenSetzen() {
  const offeneNotizen = Object.keys(notizen)
    .filter(kennung => !notizen[kennung].erledigt).length;
  const offeneFreie = aufgaben.filter(a => !a.erledigt).length;
  zahlSetzen("todoZahl", offeneNotizen + offeneFreie);
  zahlSetzen("zettelZahl", zettel.length);
}

function zahlSetzen(elementKennung, anzahl) {
  const element = document.getElementById(elementKennung);
  if (!element) return;
  element.textContent = String(anzahl);
  element.hidden = anzahl === 0;
}

/* Die ganze Liste als Fenster. Öffnen hakt nichts ab – abgehakt wird
   bewusst, auf der Übersicht. */
function verlaufFensterZeigen() {
  const fenster = document.getElementById("verlaufHintergrund");
  if (!fenster) return;
  verlaufZeichnen();
  fenster.hidden = false;
}

/* Der Abschnitt in den Einstellungen. */
function aenderungenBereichZeichnen() {
  const bereich = document.getElementById("aenderungenBereich");
  if (!bereich) return;
  const anzahl = sichtbareBloecke().reduce((summe, b) => summe + b.eintraege.length, 0);
  bereich.innerHTML = `
    <h3 class="melden-titel">Änderungen am Stundenplan</h3>
    <p class="filter-hinweis">${anzahl === 0
      ? "Seit dem ersten Abruf hat sich nichts geändert."
      : anzahl + (anzahl === 1 ? " Änderung" : " Änderungen") + " seit dem ersten Abruf."}</p>
    ${anzahl ? `<button type="button" class="knopf-schlicht" id="verlaufOeffnen">Änderungen anzeigen</button>` : ""}`;
}

function verlaufZeichnen() {
  const bereich = document.getElementById("verlauf");
  const bloecke = sichtbareBloecke();

  if (bloecke.length === 0) {
    bereich.innerHTML = `<p class="leer-text">
      Seit dem ersten Abruf hat sich nichts geändert.
    </p>`;
    return;
  }

  bereich.innerHTML = bloecke.map(block => `
    <div class="verlauf-block">
      <div class="verlauf-zeitpunkt">
        erkannt am ${sicher(zeitpunktLesbar(block.erkanntAm))}
      </div>
      ${block.eintraege.map(eintragZeichnen).join("")}
    </div>`).join("");
}

function eintragZeichnen(eintrag) {
  const termin = eintrag.termin;
  const beschriftung = { neu: "neu", entfallen: "entfällt", geaendert: "geändert" };

  let detail;
  if (eintrag.typ === "geaendert") {
    detail = eintrag.felder.map(unterschied => {
      const istZeit = unterschied.feld === "Beginn" || unterschied.feld === "Ende";
      const vorher  = unterschied.vorher
        ? (istZeit ? zeitpunktLesbar(unterschied.vorher) : unterschied.vorher)
        : "(leer)";
      const nachher = unterschied.nachher
        ? (istZeit ? zeitpunktLesbar(unterschied.nachher) : unterschied.nachher)
        : "(leer)";
      return sicher(unterschied.feld + ": " + vorher + " → " + nachher);
    }).join("<br>");
  } else {
    detail = sicher([termin.raum, termin.dozent].filter(Boolean).join(" · "));
  }

  return `
    <div class="verlauf-eintrag">
      <span class="marke marke-${eintrag.typ}">${beschriftung[eintrag.typ]}</span>
      <span>
        <strong>${sicher(termin.titel)}</strong>
        – ${sicher(zeitpunktLesbar(termin.start) + "–" + uhrzeit(termin.ende))}
        ${detail ? `<div class="verlauf-detail">${detail}</div>` : ""}
      </span>
    </div>`;
}


/* -------------------------------------------------------------------------
   5a. Training

   Die Daten kommen aus Gymbro, der Trainings-App von Friedrich und seinen
   Freunden. Abgeholt werden sie von der Funktion "training" bei Supabase,
   denn dort liegt der Gymbro-Schlüssel. In die Seite darf er nicht, die
   ist öffentlich.

   Die Funktion antwortet nur Friedrichs Gerätecode. Alle anderen – die
   beiden Studierenden etwa – bekommen "nicht freigegeben", und für sie
   bleibt der Reiter unsichtbar. Sie sollen keinen Bereich sehen, der für
   sie nie etwas enthalten wird.

   Die Felder heißen so, wie Gymbro sie liefert (englisch). Welche Namen
   genau, ist nur für Trainings dokumentiert; für Gewicht, Bestleistungen
   und Pläne probieren die Lesehilfen unten mehrere übliche Namen durch.
   Fehlt ein Feld, bleibt die Stelle leer – sie darf nie "undefined" oder
   "NaN" anzeigen.
   ------------------------------------------------------------------------- */

const SPEICHER_TRAINING = "stundenplan.training";
const SPEICHER_TRAINING_ZUGANG = "stundenplan.trainingZugang";
const TRAINING_URL = "/functions/v1/training";

/* Wie oft von selbst nachgefragt wird. Ein Training dauert eine Stunde,
   öfter als alle zehn Minuten ändert sich dort nichts Sehenswertes. */
const TRAINING_FRISCH_MS = 10 * 60 * 1000;

/* Wer einmal "nicht freigegeben" bekommen hat, fragt erst am nächsten Tag
   wieder. So kostet ein fremdes Dashboard Gymbro keinen Aufruf pro Öffnen. */
const TRAINING_NEIN_MERKEN_MS = 24 * 60 * 60 * 1000;

// { abgerufenAm, daten } – der letzte gute Stand, auch ohne Netz lesbar.
let training = null;
// "", "laedt", "ok", "kein_schluessel", "schluessel_ungueltig", "fehler"
let trainingZustand = "";
let trainingFehlertext = "";
let trainingLaeuft = false;

/* Die Liste aller Trainings ist eine eigene Ansicht im Reiter. Offen
   bleibt sie, bis man zurücktippt – auch über ein Neuzeichnen hinweg. */
let trainingVerlaufOffen = false;
let trainingFilterTyp = "";
let trainingFilterMuskel = "";

/* Welches Jahr der Trainingskalender zeigt und wie viele Monate der
   Rückblick zurückliegt. null heißt: von selbst wählen. Beides gilt nur,
   bis die App neu geladen wird. */
let trainingKalenderJahr = null;
let trainingRueckblickVersatz = null;

function trainingLaden() {
  try {
    const roh = localStorage.getItem(SPEICHER_TRAINING);
    const wert = roh ? JSON.parse(roh) : null;
    return wert && typeof wert === "object" && wert.daten ? wert : null;
  } catch (fehler) {
    return null;
  }
}

/* { antwort: "ja" | "nein", am: Zeitstempel } */
function trainingZugang() {
  try {
    const roh = localStorage.getItem(SPEICHER_TRAINING_ZUGANG);
    const wert = roh ? JSON.parse(roh) : null;
    return wert && typeof wert === "object" ? wert : { antwort: "", am: 0 };
  } catch (fehler) {
    return { antwort: "", am: 0 };
  }
}

function trainingZugangMerken(antwort) {
  try {
    /* Mit dem Code dazu: ein "nein" gilt nur für den Code, mit dem es kam.
       Am 05.10.2026 bekam Friedrichs Gerät nach einem Codewechsel ein
       "nein", merkte es sich 24 Stunden und versteckte den Reiter - auch
       noch, als der neue Code längst freigegeben war. */
    localStorage.setItem(SPEICHER_TRAINING_ZUGANG,
                         JSON.stringify({ antwort: antwort, am: Date.now(),
                                          code: typeof Abgleich !== "undefined" ? Abgleich.code() : "" }));
  } catch (fehler) { /* dann wird eben beim nächsten Öffnen wieder gefragt */ }
}

/* Soll der Reiter zu sehen sein? Nur wenn die Funktion schon einmal "ja"
   gesagt hat. Beim allerersten Öffnen ist er also kurz unsichtbar, bis
   die Antwort da ist – das ist besser als ein Reiter, der bei anderen
   erst auftaucht und dann wieder verschwindet. */
function trainingSichtbar() {
  return trainingZugang().antwort === "ja";
}

/* Fragt bei der Funktion nach. zwingen: auch wenn der Stand frisch ist
   (der ↻-Knopf im Bereich). */
function trainingAbholen(zwingen) {
  if (trainingLaeuft) return;
  if (typeof Abgleich === "undefined" || !Abgleich.code()) return;
  if (typeof ABGLEICH_URL === "undefined" || typeof fetch !== "function") return;

  const zugang = trainingZugang();
  if (!zwingen && zugang.antwort === "nein" && zugang.code === Abgleich.code()
      && Date.now() - zugang.am < TRAINING_NEIN_MERKEN_MS) return;
  if (!zwingen && training && trainingZustand === "ok"
      && Date.now() - Date.parse(training.abgerufenAm) < TRAINING_FRISCH_MS) return;

  trainingLaeuft = true;
  if (trainingZustand !== "ok") trainingZustand = "laedt";
  trainingZeichnen();

  fetch(ABGLEICH_URL + TRAINING_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: Abgleich.code() }),
  })
    .then(a => a.json().then(inhalt => ({ status: a.status, inhalt })))
    .then(({ status, inhalt }) => {
      if (status === 403) {
        trainingZugangMerken("nein");
        trainingZustand = "";
        return;
      }
      trainingZugangMerken("ja");
      trainingZustand = inhalt.zustand === "ok" ? "ok" : (inhalt.zustand || "fehler");
      trainingFehlertext = inhalt.text || (inhalt.status ? "Gymbro antwortet " + inhalt.status : "");
      if (inhalt.zustand === "ok") {
        training = { abgerufenAm: inhalt.abgerufenAm, daten: inhalt.daten || {} };
        try { localStorage.setItem(SPEICHER_TRAINING, JSON.stringify(training)); }
        catch (fehler) { /* dann eben nur bis zum Neuladen */ }
      }
    })
    .catch(fehler => {
      // Kein Netz: der alte Stand bleibt stehen, nur mit Hinweis.
      trainingZustand = "fehler";
      trainingFehlertext = "Keine Verbindung.";
    })
    .then(() => {
      trainingLaeuft = false;
      reiterSichtbarkeitSetzen();
      trainingZeichnen();
      startZeichnen();
    });
}

function reiterSichtbarkeitSetzen() {
  const knopf = document.querySelector('[data-seite="training"]');
  if (knopf) knopf.hidden = !trainingSichtbar();
  // Wer auf dem Reiter stand, als der Zugang entzogen wurde: zurück.
  if (seite === "training" && !trainingSichtbar()) seiteSetzen("start");
}


/* --- Lesehilfen ------------------------------------------------------- */

/* Das erste Feld aus der Liste, das es gibt. */
function gymbroFeld(eintrag, namen) {
  if (!eintrag || typeof eintrag !== "object") return undefined;
  for (const name of namen) {
    if (eintrag[name] !== undefined && eintrag[name] !== null && eintrag[name] !== "") {
      return eintrag[name];
    }
  }
  return undefined;
}

function gymbroZahl(wert) {
  const n = typeof wert === "number" ? wert : parseFloat(String(wert || "").replace(",", "."));
  return isFinite(n) ? n : null;
}

/* Datum aus Gymbro: entweder mit Uhrzeit in UTC ("…T17:30:00.000Z") oder
   nur ein Tag ("2026-08-02"). Ein reiner Tag wird als Mittag gelesen –
   um Mitternacht UTC wäre es in Berlin je nach Jahreszeit schon der
   nächste Tag oder noch der vorige. */
function gymbroDatum(wert) {
  if (!wert) return null;
  const text = String(wert);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(text + "T12:00:00") : new Date(text);
  return isNaN(d.getTime()) ? null : d;
}

/* Die Liste eines Abschnitts, nur mit echten Einträgen. Ein null
   mittendrin – kommt bei JSON aus fremder Hand vor – ließ sonst die ganze
   Auswertung abstürzen, und der Bereich bliebe leer. */
function gymbroListe(daten, name) {
  const roh = daten && Array.isArray(daten[name]) ? daten[name] : [];
  return roh.filter(e => e && typeof e === "object");
}

/* Laufen und Cardio sind bei Friedrich dasselbe: jedes Cardio-Training
   ist Laufen, und in Gymbro trägt er oft beides ein (Art "cardio",
   Muskelgruppen "cardio" und "run"). Ohne das hier stand dasselbe
   Training in der Aufteilung zweimal halb, und der Filter in "Alle
   Trainings" hatte zwei Knöpfe für eine Sache. Alles wird zu "run",
   angezeigt als "Laufen" (17.10.2026). */
const LAUF_ARTEN = ["cardio", "run", "running", "laufen", "lauf"];

function laufVereinheitlichen(wort) {
  return LAUF_ARTEN.indexOf(String(wort || "").toLowerCase().trim()) >= 0 ? "run" : wort;
}

function gymbroEinheiten(daten) {
  /* Gymbro schickt die Gyms als eigene Liste mit Namen; am Training steht
     nur die Kennung ("dns_potsdam"). Hier wird nachgeschlagen, damit
     "DNS Potsdam" dasteht. */
  const gymNamen = {};
  for (const g of gymbroListe(daten, "gyms")) {
    if (g.id) gymNamen[g.id] = g.label || g.id;
  }
  return gymbroListe(daten, "sessions")
    .map(s => ({
      kennung: String(s.id || s.externalId || ""),
      notiz: typeof s.notes === "string" ? s.notes : "",
      partner: Array.isArray(s.partners)
        ? s.partners.map(p => (p && typeof p === "object" ? p.name : p)).filter(Boolean).map(String)
        : [],
      gymName: gymNamen[s.gymId] || s.customGym || "",
      start: gymbroDatum(gymbroFeld(s, ["arrivedAt", "startedAt", "start", "date"])),
      ende: gymbroDatum(gymbroFeld(s, ["leftAt", "endedAt", "end"])),
      typ: laufVereinheitlichen(gymbroFeld(s, ["trainingType", "type"]) || ""),
      // Doppeltes fällt weg: "cardio" und "run" sind nach dem Vereinheitlichen dasselbe.
      muskeln: Array.isArray(s.muscleGroups)
        ? [...new Set(s.muscleGroups.map(String).map(laufVereinheitlichen))] : [],
      bewertung: gymbroZahl(gymbroFeld(s, ["rating"])),
      gym: gymbroFeld(s, ["gymName", "gymId", "gym"]) || "",
    }))
    .filter(s => s.start)
    .sort((a, b) => b.start - a.start);
}

function gymbroGewichte(daten) {
  return gymbroListe(daten, "weights")
    .map(w => ({
      datum: gymbroDatum(gymbroFeld(w, ["date", "measuredAt", "recordedAt", "createdAt"])),
      wert: gymbroZahl(gymbroFeld(w, ["weight", "weightKg", "kg", "value"])),
    }))
    .filter(w => w.datum && w.wert !== null)
    .sort((a, b) => a.datum - b.datum);
}

function gymbroBestleistungen(daten) {
  return gymbroListe(daten, "prs")
    .map(p => ({
      uebung: gymbroFeld(p, ["exercise", "exerciseName", "name", "lift", "title"]) || "",
      wert: gymbroZahl(gymbroFeld(p, ["weight", "weightKg", "kg", "value"])),
      wdh: gymbroZahl(gymbroFeld(p, ["reps", "repetitions"])),
      datum: gymbroDatum(gymbroFeld(p, ["date", "achievedAt", "createdAt"])),
    }))
    .filter(p => p.uebung)
    .sort((a, b) => (b.datum || 0) - (a.datum || 0));
}

function gymbroPlaene(daten) {
  return gymbroListe(daten, "plans")
    .map(p => ({
      name: gymbroFeld(p, ["name", "title"]) || "",
      aktiv: Boolean(gymbroFeld(p, ["active", "isActive", "current"])),
      beschreibung: gymbroFeld(p, ["description", "notes"]) || "",
    }))
    .filter(p => p.name);
}

function gymbroAbsagen(daten) {
  return gymbroListe(daten, "cancellations")
    .map(c => ({
      datum: gymbroDatum(gymbroFeld(c, ["date", "cancelledAt", "createdAt"])),
      ruhetag: Boolean(c.isRestDay),
      grund: gymbroFeld(c, ["reason", "note"]) || "",
    }))
    .filter(c => c.datum)
    .sort((a, b) => b.datum - a.datum);
}

/* Gymbro schreibt englisch, das Dashboard spricht deutsch. Was hier
   fehlt, erscheint so, wie es kommt – nur mit großem Anfangsbuchstaben. */
const TRAINING_WOERTER = {
  push: "Push", pull: "Pull", legs: "Beine", run: "Laufen",
  lower_back: "Unterer Rücken", upper: "Oberkörper",
  lower: "Unterkörper", fullbody: "Ganzkörper", full_body: "Ganzkörper",
  cardio: "Cardio", arms: "Arme",
  chest: "Brust", shoulders: "Schultern", back: "Rücken", biceps: "Bizeps",
  triceps: "Trizeps", quads: "Quadrizeps", quadriceps: "Quadrizeps",
  hamstrings: "Beinbeuger", glutes: "Po", calves: "Waden", abs: "Bauch",
  core: "Rumpf", forearms: "Unterarme", traps: "Nacken", lats: "Latissimus",
  bench_press: "Bankdrücken", squat: "Kniebeuge", deadlift: "Kreuzheben",
  overhead_press: "Schulterdrücken", pull_up: "Klimmzug", pullup: "Klimmzug",
  row: "Rudern", barbell_row: "Langhantelrudern", dip: "Dips", dips: "Dips",
  leg_press: "Beinpresse", hip_thrust: "Hip Thrust", lat_pulldown: "Latziehen",
};

function trainingWort(wort) {
  const text = String(wort || "");
  const schluessel = text.toLowerCase().trim().replace(/[\s-]+/g, "_");
  const uebersetzt = TRAINING_WOERTER[schluessel];
  if (uebersetzt) return uebersetzt;
  // "incline_bench" → "Incline bench"
  const lesbar = text.replace(/_/g, " ");
  return lesbar.charAt(0).toUpperCase() + lesbar.slice(1);
}

/* Ein Datum in die Schreibweise des Stundenplans, "2026-09-24T17:30",
   in Ortszeit. Dann gehen zeitpunktLesbar() und Co. auch für Gymbro. */
function alsZeitangabe(datum) {
  return tagesSchluessel(datum) + "T"
       + String(datum.getHours()).padStart(2, "0") + ":"
       + String(datum.getMinutes()).padStart(2, "0");
}

function kgLesbar(wert) {
  if (wert === null || wert === undefined) return "";
  return String(Math.round(wert * 10) / 10).replace(".", ",") + " kg";
}

/* "vor 3 Tagen", nach Kalendertagen gezählt: ein Training gestern Abend
   ist heute Morgen "gestern", nicht "vor 12 Stunden". */
function tageHer(datum, jetzt) {
  const tage = Math.round((alsDatum(tagesSchluessel(jetzt) + "T12:00")
                          - alsDatum(tagesSchluessel(datum) + "T12:00")) / 86400000);
  if (tage <= 0) return "heute";
  if (tage === 1) return "gestern";
  return "vor " + tage + " Tagen";
}


/* --- Auswerten -------------------------------------------------------- */

/* Trainingsarten, die keine Kraft sind. Sie zählen bei der Dauer nicht mit. */
const AUSDAUER_TYPEN = ["cardio", "run", "running", "laufen", "cycling", "swim"];

const MONATSNAMEN_KURZ = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun",
                          "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

/* Die letzten sechs Monate (aber nicht vor dem ersten Training): wie oft,
   und wie lang ein Krafttraining im Schnitt war. Daran sieht man die
   Entwicklung über das Halbjahr, die acht Wochen reichen dafür nicht. */
function trainingMonate(alle, jetzt, istKraft, dauerVon) {
  if (!alle.length) return [];
  const erstes = alle[alle.length - 1].start;
  const monate = [];
  for (let i = 5; i >= 0; i--) {
    const anfang = new Date(jetzt.getFullYear(), jetzt.getMonth() - i, 1);
    const ende = new Date(anfang.getFullYear(), anfang.getMonth() + 1, 1);
    if (ende <= new Date(erstes.getFullYear(), erstes.getMonth(), 1)) continue;
    const drin = alle.filter(s => s.start >= anfang && s.start < ende);
    const dauern = drin.filter(istKraft).map(dauerVon).filter(m => m !== null);
    monate.push({
      anfang,
      name: MONATSNAMEN_KURZ[anfang.getMonth()],
      anzahl: drin.length,
      dauer: dauern.length ? Math.round(dauern.reduce((a, b) => a + b, 0) / dauern.length) : null,
      laeuft: i === 0,
      // Im ersten Monat ging es erst mittendrin los: weniger Trainings
      // heißt dann nicht weniger Fleiß.
      abTag: erstes >= anfang && erstes < ende && erstes.getDate() > 1 ? erstes : null,
    });
  }
  return monate;
}

/* Wie sich die Trainings auf Push, Pull, Beine usw. verteilen, häufigste
   zuerst. */
function trainingAufteilung(alle) {
  const zaehler = new Map();
  for (const s of alle) {
    const typ = String(s.typ || "").toLowerCase();
    zaehler.set(typ, (zaehler.get(typ) || 0) + 1);
  }
  return [...zaehler.entries()]
    .map(([typ, anzahl]) => ({ typ, anzahl, anteil: anzahl / alle.length }))
    .sort((a, b) => b.anzahl - a.anzahl || a.typ.localeCompare(b.typ));
}

/* An welchen Wochentagen (Montag zuerst) und zu welcher Tageszeit. */
function trainingWochentage(alle) {
  const tage = [0, 0, 0, 0, 0, 0, 0];
  const zeiten = { morgens: 0, mittags: 0, abends: 0 };
  for (const s of alle) {
    tage[(s.start.getDay() + 6) % 7]++;
    const stunde = s.start.getHours();
    zeiten[stunde < 12 ? "morgens" : stunde < 17 ? "mittags" : "abends"]++;
  }
  const meist = Object.keys(zeiten).sort((a, b) => zeiten[b] - zeiten[a])[0];
  return { tage, zeiten, meist: alle.length ? meist : "", meistAnzahl: zeiten[meist] };
}

/* Bestwerte über die ganze Zeit. */
function trainingBestwerte(alle, jetzt, dauerVon) {
  let minuten = 0;
  let laengstes = null;
  for (const s of alle) {
    const d = dauerVon(s);
    if (d === null) continue;
    minuten += d;
    if (!laengstes || d > laengstes.minuten) laengstes = { minuten: Math.round(d), datum: s.start };
  }

  // Trainings je Woche, nach Montag
  const proWoche = new Map();
  for (const s of alle) {
    const schluessel = tagesSchluessel(montagDerWoche(s.start));
    proWoche.set(schluessel, (proWoche.get(schluessel) || 0) + 1);
  }
  let besteWoche = null;
  for (const [schluessel, anzahl] of proWoche) {
    if (!besteWoche || anzahl > besteWoche.anzahl) {
      besteWoche = { anzahl, montag: alsDatum(schluessel + "T12:00") };
    }
  }

  // Längste Serie: Wochen in Folge mit mindestens einem Training
  let laengsteSerie = 0;
  if (alle.length) {
    let lauf = 0;
    const bis = montagDerWoche(jetzt);
    for (let m = montagDerWoche(alle[alle.length - 1].start); m <= bis; m = tageDazu(m, 7)) {
      lauf = proWoche.has(tagesSchluessel(m)) ? lauf + 1 : 0;
      laengsteSerie = Math.max(laengsteSerie, lauf);
    }
  }

  return { stunden: Math.round(minuten / 60), laengstes, besteWoche, laengsteSerie };
}

/* Wie lange ein Training gedauert hat, in Minuten. null, wenn eine Zeit
   fehlt oder es über sechs Stunden wären (Auschecken vergessen). */
function trainingDauer(s) {
  return s.ende && s.ende > s.start && s.ende - s.start < 6 * 3600000
    ? (s.ende - s.start) / 60000 : null;
}

function istKrafttraining(s) {
  return Boolean(s.typ) && AUSDAUER_TYPEN.indexOf(String(s.typ).toLowerCase()) < 0;
}

/* Das Wochenziel: wie weit diese Woche ist und wie oft es in den letzten
   acht abgeschlossenen Wochen geklappt hat. Gemessen wird immer am
   heutigen Ziel, frühere Ziele merkt sich die App nicht. Wochen vor dem
   ersten Training zählen nicht mit. */
function trainingZielstand(alle, jetzt, ziel) {
  const montag = montagDerWoche(jetzt);
  const ersterMontag = alle.length ? montagDerWoche(alle[alle.length - 1].start) : null;
  const wochen = [];
  for (let i = 8; i >= 1; i--) {
    const von = tageDazu(montag, -7 * i);
    if (!ersterMontag || von < ersterMontag) continue;
    const bis = tageDazu(von, 7);
    const anzahl = alle.filter(s => s.start >= von && s.start < bis).length;
    wochen.push({ montag: von, anzahl, erreicht: anzahl >= ziel });
  }
  const anzahl = alle.filter(s => s.start >= montag).length;
  return {
    ziel, anzahl, wochen,
    fehlt: Math.max(0, ziel - anzahl),
    letzterTag: jetzt.getDay() === 0,
    erreicht: wochen.filter(w => w.erreicht).length,
  };
}

/* Was am längsten her ist: die Kraftart (Push, Pull, Beine …) und die
   Muskelgruppen. Nur was in den 60 Tagen vor dem letzten Training
   vorkam: Was er seit Monaten nicht mehr macht, stünde sonst für immer
   oben. Einen Vorschlag gibt es erst ab zwei Arten, bei einer einzigen
   ist nichts zu entscheiden. */
function trainingWasIstDran(alle) {
  const leer = { vorschlag: null, arten: [], muskeln: [] };
  if (!alle.length) return leer;
  const grenze = tageDazu(alle[0].start, -60);
  const arten = new Map();
  const muskeln = new Map();
  for (const s of alle) {              // jüngstes zuerst: der erste Fund zählt
    if (s.start < grenze) break;
    if (istKrafttraining(s) && !arten.has(s.typ)) arten.set(s.typ, s.start);
    for (const m of s.muskeln) if (m !== "run" && !muskeln.has(m)) muskeln.set(m, s.start);
  }
  const sortiert = karte => [...karte.entries()]
    .map(([name, datum]) => ({ name, datum }))
    .sort((x, y) => x.datum - y.datum);
  const liste = sortiert(arten);
  return {
    vorschlag: liste.length > 1 ? liste[0] : null,
    arten: liste,
    muskeln: sortiert(muskeln),
  };
}

/* Ein Jahr als Kästchen, Monat für Monat. Monate vor dem ersten Training
   fallen weg, da gab es noch kein Gymbro. */
function trainingKalender(alle, jetzt, wunschJahr) {
  const erstes = alle.length ? alle[alle.length - 1].start : jetzt;
  const von = Math.min(erstes.getFullYear(), jetzt.getFullYear());
  const bis = jetzt.getFullYear();
  const jahr = Math.min(bis, Math.max(von, wunschJahr === null ? bis : wunschJahr));
  const heute = tagesSchluessel(jetzt);

  const proTag = new Map();
  for (const s of alle) {
    if (s.start.getFullYear() !== jahr) continue;
    const tag = tagesSchluessel(s.start);
    if (!proTag.has(tag)) proTag.set(tag, []);
    proTag.get(tag).unshift(s);        // alle ist neueste zuerst, am Tag früh zuerst
  }

  const monate = [];
  for (let m = jahr === erstes.getFullYear() ? erstes.getMonth() : 0; m < 12; m++) {
    const anfang = new Date(jahr, m, 1);
    const tage = [];
    for (let t = 1; t <= new Date(jahr, m + 1, 0).getDate(); t++) {
      const schluessel = tagesSchluessel(new Date(jahr, m, t));
      tage.push({
        schluessel,
        trainings: proTag.get(schluessel) || [],
        heute: schluessel === heute,
        kommt: schluessel > heute,
      });
    }
    monate.push({
      anfang, tage,
      name: MONATSNAMEN_KURZ[m],
      leer: (anfang.getDay() + 6) % 7,   // Kästchen vor dem Ersten, Montag zuerst
      anzahl: tage.reduce((summe, t) => summe + t.trainings.length, 0),
    });
  }
  const imJahr = [].concat(...proTag.values());
  return {
    jahr, monate,
    zurueck: jahr > von, vor: jahr < bis,
    anzahl: imJahr.length, trainingstage: proTag.size,
    arten: trainingAufteilung(imJahr),
  };
}

/* Ein Monat gegen den davor. Läuft der Monat noch, wird nur bis zum
   gleichen Tag verglichen: Am 10. stünde sonst immer "weniger". In den
   ersten sieben Tagen zeigt der Rückblick von selbst den Vormonat, vom
   neuen gibt es da noch nichts zu erzählen. */
function trainingRueckblick(alle, gewicht, jetzt, versatz) {
  if (!alle.length) return null;
  const erstes = alle[alle.length - 1].start;
  const weiteste = (jetzt.getFullYear() - erstes.getFullYear()) * 12 + jetzt.getMonth() - erstes.getMonth();
  const selbst = jetzt.getDate() <= 7 ? 1 : 0;
  const zurueck = Math.max(0, Math.min(weiteste, versatz === null ? selbst : versatz));

  const anfang = new Date(jetzt.getFullYear(), jetzt.getMonth() - zurueck, 1);
  const ende = new Date(anfang.getFullYear(), anfang.getMonth() + 1, 1);
  const vorAnfang = new Date(anfang.getFullYear(), anfang.getMonth() - 1, 1);
  const laeuft = zurueck === 0;
  const vorTage = new Date(anfang.getFullYear(), anfang.getMonth(), 0).getDate();
  // Am Monatsletzten ist der Monat praktisch voll, dann zählt auch der ganze davor.
  const letzterTag = laeuft && tageDazu(new Date(anfang.getFullYear(), anfang.getMonth(), jetzt.getDate()), 1) >= ende;
  const bisTag = laeuft && !letzterTag ? Math.min(jetzt.getDate(), vorTage) : vorTage;
  const vorEnde = new Date(vorAnfang.getFullYear(), vorAnfang.getMonth(), bisTag + 1);

  const zaehlen = (von, bis) => {
    const drin = alle.filter(s => s.start >= von && s.start < bis);
    const minuten = drin.map(trainingDauer).filter(m => m !== null).reduce((x, y) => x + y, 0);
    return { anzahl: drin.length, stunden: minuten / 60, arten: trainingAufteilung(drin) };
  };
  /* Der Monat davor taugt nur, wenn Gymbro da schon von Anfang an lief.
     Mai ab dem 22. gegen Juni wäre kein Vergleich. */
  const vorherGanz = erstes < tageDazu(vorAnfang, 1);
  const vorherTeil = !vorherGanz && erstes < anfang;

  const letzteWaage = (von, bis) => gewicht.filter(w => w.datum >= von && w.datum < bis).pop() || null;
  return {
    zurueck, laeuft, anfang, vorAnfang,
    kannZurueck: zurueck < weiteste, kannVor: zurueck > 0,
    jetzt: zaehlen(anfang, ende),
    vorher: vorherGanz ? zaehlen(vorAnfang, vorEnde) : null,
    vorherAb: vorherTeil ? erstes : null,
    bisTag: bisTag < vorTage ? bisTag : null,
    gewicht: letzteWaage(anfang, ende),
    gewichtDavor: letzteWaage(new Date(0), anfang),
  };
}

/* Alles, was die Anzeige braucht, an einer Stelle ausgerechnet. Getrennt
   vom Zeichnen, damit die Tests es mit festem Datum prüfen können. */
function trainingAuswerten(daten, jetzt) {
  const alle = gymbroEinheiten(daten);
  const montag = montagDerWoche(jetzt);
  const dieseWoche = alle.filter(s => s.start >= montag).length;
  const monatsanfang = new Date(jetzt.getFullYear(), jetzt.getMonth(), 1);
  const diesenMonat = alle.filter(s => s.start >= monatsanfang).length;

  /* Ab wann es überhaupt Daten gibt: der Montag der Woche des ersten
     Trainings. Wochen davor sind keine Wochen ohne Training, sondern
     Wochen ohne Gymbro – sie dürfen keinen Schnitt nach unten ziehen. */
  const ersterMontag = alle.length ? montagDerWoche(alle[alle.length - 1].start) : null;

  /* Neun Wochen, älteste zuerst, für das Balkenbild: die acht
     abgeschlossenen, die der Trend vergleicht, und die laufende. So
     stimmt, was man sieht, mit dem überein, was darunter ausgerechnet
     wird. */
  const wochen = [];
  for (let i = 8; i >= 0; i--) {
    const von = tageDazu(montag, -7 * i);
    const bis = tageDazu(von, 7);
    wochen.push({
      montag: von,
      anzahl: alle.filter(s => s.start >= von && s.start < bis).length,
      vorBeginn: !ersterMontag || von < ersterMontag,
      teil: i === 0 ? "jetzt" : i <= 4 ? "neu" : "alt",
    });
  }

  /* Serie: Wochen in Folge mit mindestens einem Training. Die laufende
     Woche zählt mit, wenn schon trainiert wurde; wenn nicht, bricht sie
     die Serie noch nicht – sie ist ja nicht vorbei. */
  let serie = 0;
  let pruefMontag = dieseWoche > 0 ? montag : tageDazu(montag, -7);
  for (;;) {
    const bis = tageDazu(pruefMontag, 7);
    if (!alle.some(s => s.start >= pruefMontag && s.start < bis)) break;
    serie++;
    pruefMontag = tageDazu(pruefMontag, -7);
    if (serie > 520) break;
  }

  /* Wann welche Muskelgruppe zuletzt dran war. Am längsten her zuerst –
     das ist die Frage vor dem nächsten Training. */
  const zuletzt = new Map();
  for (const s of alle) {
    for (const m of s.muskeln) {
      if (!zuletzt.has(m)) zuletzt.set(m, s.start);
    }
  }
  const muskeln = [...zuletzt.entries()]
    .map(([name, datum]) => ({ name, datum }))
    .sort((a, b) => a.datum - b.datum);

  /* Dauer: nur, wo beides da ist und es plausibel ist (unter 6 Stunden;
     wer vergisst, sich auszuchecken, soll den Schnitt nicht verderben).
     Cardio und Laufen zählen nicht mit: 25 Minuten auf dem Laufband neben
     80 Minuten Push ergäben einen Schnitt, der zu keinem Training passt. */
  const vor30 = tageDazu(jetzt, -30);
  const dauerVon = trainingDauer;
  const istKraft = s => AUSDAUER_TYPEN.indexOf(String(s.typ).toLowerCase()) < 0;
  const dauern = alle
    .filter(s => s.start >= vor30 && istKraft(s))
    .map(dauerVon)
    .filter(min => min !== null);
  const dauerSchnitt = dauern.length
    ? Math.round(dauern.reduce((a, b) => a + b, 0) / dauern.length) : null;

  /* Der Trend: Trainings pro Woche in den letzten vier abgeschlossenen
     Wochen gegen die vier davor. Die laufende Woche zählt nicht mit – am
     Montag stünde sonst jede Woche "weniger". Wochen vor dem ersten
     Training zählen ebenfalls nicht: wer seit drei Wochen Gymbro nutzt,
     hat davor nicht nichts gemacht, er hat es nur nicht eingetragen.
     Unter einer Viertel-Einheit pro Woche Unterschied heißt es "gleich",
     sonst schwankt die Aussage mit jedem einzelnen Training hin und her. */
  const schnitt = liste => {
    const gezaehlt = liste.filter(w => !w.vorBeginn);
    if (!gezaehlt.length) return null;
    return gezaehlt.reduce((summe, w) => summe + w.anzahl, 0) / gezaehlt.length;
  };
  const trendJetzt = schnitt(wochen.filter(w => w.teil === "neu"));
  const trendVorher = schnitt(wochen.filter(w => w.teil === "alt"));
  const trend = {
    jetzt: trendJetzt,
    vorher: trendVorher,
    wochenJetzt: wochen.filter(w => w.teil === "neu" && !w.vorBeginn).length,
    wochenVorher: wochen.filter(w => w.teil === "alt" && !w.vorBeginn).length,
    richtung: !alle.length || (trendJetzt === 0 && trendVorher === 0) ? "keine"
      : trendJetzt === null || trendVorher === null ? "neu"
      : Math.abs(trendJetzt - trendVorher) < 0.25 ? "gleich"
      : trendJetzt > trendVorher ? "hoch" : "runter",
  };

  const gewicht = gymbroGewichte(daten);
  const aktuell = gewicht.length ? gewicht[gewicht.length - 1] : null;
  // Vergleich mit dem letzten Wert, der mindestens 30 Tage älter ist.
  let vorher = null;
  if (aktuell) {
    const grenze = tageDazu(aktuell.datum, -30);
    for (const w of gewicht) if (w.datum <= grenze) vorher = w;
  }

  return {
    anzahl: alle.length,
    zielstand: trainingZielstand(alle, jetzt, wochenziel.ziel),
    dran: trainingWasIstDran(alle),
    letzte: alle[0] || null,
    erstes: alle[alle.length - 1] || null,
    dieseWoche, diesenMonat, wochen, serie, muskeln, dauerSchnitt, trend,
    gewicht,
    gewichtErstes: gewicht.length > 1 ? gewicht[0] : null,
    gewichtAktuell: aktuell,
    gewichtVorher: vorher,
    monate: trainingMonate(alle, jetzt, istKraft, dauerVon),
    aufteilung: trainingAufteilung(alle),
    wochentage: trainingWochentage(alle),
    bestwerte: trainingBestwerte(alle, jetzt, dauerVon),
    bestleistungen: gymbroBestleistungen(daten).slice(0, 5),
    plaene: gymbroPlaene(daten),
    absagenMonat: gymbroAbsagen(daten).filter(c => c.datum >= monatsanfang),
  };
}


/* --- Zeichnen --------------------------------------------------------- */

/* Eine kleine Linie für den Gewichtsverlauf, ohne Bibliothek: ein SVG mit
   einem einzigen Pfad. Die Höhe spannt sich zwischen kleinstem und
   größtem Wert, sonst sähe ein Kilo Unterschied aus wie gar keiner. */
function gewichtsLinie(punkte) {
  if (punkte.length < 2) return "";
  const breite = 300, hoehe = 60, rand = 4;
  const zeiten = punkte.map(p => p.datum.getTime());
  const werte = punkte.map(p => p.wert);
  const tMin = Math.min(...zeiten), tMax = Math.max(...zeiten);
  const wMin = Math.min(...werte), wMax = Math.max(...werte);
  const x = t => rand + (tMax === tMin ? 0 : (t - tMin) / (tMax - tMin)) * (breite - 2 * rand);
  const y = w => rand + (wMax === wMin ? 0.5 : 1 - (w - wMin) / (wMax - wMin)) * (hoehe - 2 * rand);
  const pfad = punkte.map((p, i) =>
    (i ? "L" : "M") + x(zeiten[i]).toFixed(1) + " " + y(werte[i]).toFixed(1)).join(" ");
  return `
    <svg class="training-linie" viewBox="0 0 ${breite} ${hoehe}" preserveAspectRatio="none"
         role="img" aria-label="Gewichtsverlauf seit der ersten Messung">
      <path d="${pfad}" fill="none" stroke="currentColor" stroke-width="2"
            vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`;
}

function einheitBeschreiben(s) {
  const teile = [];
  if (s.typ) teile.push(trainingWort(s.typ));
  if (s.ende && s.ende > s.start && (s.ende - s.start) < 6 * 3600000) {
    teile.push(Math.round((s.ende - s.start) / 60000) + " Min.");
  }
  if (s.bewertung !== null) teile.push("★ " + s.bewertung + "/10");
  return teile.join(" · ");
}

/* Was statt der Daten dasteht, solange es keine gibt. Die Texte sagen,
   was zu tun ist – ein leerer Bereich sähe aus wie "keine Trainings". */
function trainingHinweis() {
  if (trainingZustand === "kein_schluessel") {
    return `<p class="training-hinweis">
      Der Gymbro-Schlüssel ist noch nicht eingetragen. In Supabase unter
      <strong>Edge Functions → Secrets</strong> ein Secret
      <code>GYMBRO_TOKEN</code> anlegen, als Wert den Schlüssel aus Gymbro.
      Danach hier auf ↻ tippen.</p>`;
  }
  if (trainingZustand === "schluessel_ungueltig") {
    return `<p class="training-hinweis">
      Gymbro lehnt den Schlüssel ab – vermutlich widerrufen. In Gymbro einen
      neuen anlegen und in Supabase das Secret <code>GYMBRO_TOKEN</code>
      ersetzen.</p>`;
  }
  if (trainingZustand === "fehler" || trainingZustand === "gymbro_fehler"
      || trainingZustand === "gymbro_nicht_erreichbar") {
    return `<p class="training-hinweis">
      Gymbro gerade nicht erreichbar${trainingFehlertext ? " (" + sicher(trainingFehlertext) + ")" : ""}.
      ${training ? "Unten steht der letzte Stand." : ""}</p>`;
  }
  if (trainingZustand === "laedt" && !training) {
    return `<p class="leer-text">Wird bei Gymbro abgeholt …</p>`;
  }
  return "";
}

/* Farbe je Trainingsart, als Name einer CSS-Variable. Immer dieselbe,
   egal in welcher Karte und in welcher Reihenfolge. */
const TRAINING_ART_FARBEN = ["push", "pull", "legs", "run"];

function trainingArtFarbe(typ) {
  return TRAINING_ART_FARBEN.indexOf(typ) >= 0 ? "var(--art-" + typ + ")" : "var(--art-sonst)";
}

function trainingArtName(typ) {
  return typ ? trainingWort(typ) : "Training";
}

/* Der Ring zum Wochenziel: so viele Stücke, wie das Ziel Trainings hat. */
function wochenzielRing(z) {
  const luecke = z.ziel > 1 ? 3.5 : 0;
  const stueck = 100 / z.ziel;
  const bogen = [];
  for (let i = 0; i < z.ziel; i++) {
    bogen.push(`<circle cx="50" cy="50" r="42" pathLength="100"
      class="${i < z.anzahl ? "tz-voll" : "tz-leer"}"
      stroke-dasharray="${(stueck - luecke).toFixed(2)} ${(100 - stueck + luecke).toFixed(2)}"
      stroke-dashoffset="${(-(i * stueck + luecke / 2)).toFixed(2)}"/>`);
  }
  return `
    <div class="tz-ring" role="img" aria-label="${z.anzahl} von ${z.ziel} Trainings diese Woche">
      <svg viewBox="0 0 100 100" aria-hidden="true">${bogen.join("")}</svg>
      <span class="tz-mitte" aria-hidden="true"><strong>${z.anzahl}</strong>von ${z.ziel}</span>
    </div>`;
}

function wochenzielKarte(z) {
  const satz = z.fehlt === 0 ? (z.anzahl > z.ziel ? "Ziel übertroffen" : "Ziel geschafft")
    : z.letzterTag ? "Noch " + z.fehlt + ", heute ist der letzte Tag"
    : "Noch " + z.fehlt + " bis Sonntag";
  const punkte = z.wochen.map(w => `
    <span class="tz-woche${w.erreicht ? " tz-woche-ja" : ""}"
          title="KW ${kalenderwoche(w.montag)}: ${w.anzahl} von ${z.ziel}">${w.erreicht ? "✓" : w.anzahl}</span>`).join("");
  return trainingKarte("Wochenziel", `
    <div class="tz-oben">
      ${wochenzielRing(z)}
      <div class="tz-text">
        <div class="training-gross">${sicher(satz)}</div>
        ${z.wochen.length ? `
          <div class="tz-wochen" role="img"
               aria-label="Trainings pro Woche, älteste zuerst: ${z.wochen.map(w => w.anzahl).join(", ")}">${punkte}</div>
          <div class="training-leise">${z.wochen.length === 1
            ? (z.erreicht ? "Letzte Woche geschafft" : "Letzte Woche nicht geschafft")
            : z.erreicht + " der letzten " + z.wochen.length + " Wochen geschafft"}</div>` : ""}
      </div>
    </div>`, {
    rechts: `<div class="tz-stellen" role="group" aria-label="Wochenziel ändern">
      <button type="button" class="knopf-schlicht start-klein" data-training-ziel="-1"
              aria-label="Ziel um eins senken"${z.ziel <= WOCHENZIEL_MIN ? " disabled" : ""}>−</button>
      <button type="button" class="knopf-schlicht start-klein" data-training-ziel="1"
              aria-label="Ziel um eins erhöhen"${z.ziel >= WOCHENZIEL_MAX ? " disabled" : ""}>+</button>
    </div>`,
  });
}

function wasIstDranKarte(d, jetzt) {
  if (!d.arten.length && !d.muskeln.length) return "";
  const weitere = d.vorschlag ? d.arten.slice(1) : d.arten;
  return trainingKarte("Was ist dran?", `
    ${d.vorschlag ? `<div class="training-gross">${sicher(trainingWort(d.vorschlag.name))}
      <span class="training-leise">zuletzt ${sicher(tageHer(d.vorschlag.datum, jetzt))}</span></div>` : ""}
    ${weitere.map(e => `
      <div class="training-reihe">
        <span class="td-art"><i style="background:${trainingArtFarbe(e.name)}"></i>${sicher(trainingWort(e.name))}</span>
        <span class="training-leise">${sicher(tageHer(e.datum, jetzt))}</span>
      </div>`).join("")}
    ${d.muskeln.length ? `
      <div class="training-leise td-muskeln">Muskelgruppen, die am längsten Pause hatten</div>
      <div class="training-chips">${d.muskeln.slice(0, 4).map(m => `
        <span class="training-chip">${sicher(trainingWort(m.name))}
          <span class="training-leise">${sicher(tageHer(m.datum, jetzt))}</span></span>`).join("")}</div>` : ""}`);
}

/* Was an einem Tag war, für die Zeile unter dem Kalender. */
function trainingTagText(trainings) {
  if (!trainings.length) return "";
  return WOCHENTAGE[trainings[0].start.getDay()].slice(0, 2) + " " + datumKurz(trainings[0].start) + ": "
    + trainings.map(s => {
      const dauer = trainingDauer(s);
      return trainingArtName(s.typ) + (dauer === null ? "" : ", " + Math.round(dauer) + " Min.");
    }).join(" und ");
}

function trainingKalenderKarte(k) {
  const kaestchen = t => {
    const arten = [...new Set(t.trainings.map(s => s.typ))];
    if (!arten.length) {
      return `<span class="tk-tag${t.heute ? " tk-heute" : ""}${t.kommt ? " tk-kommt" : ""}"><i></i></span>`;
    }
    // Zwei Arten an einem Tag teilen sich das Kästchen schräg.
    const text = trainingTagText(t.trainings);
    return `<span class="tk-tag tk-voll${t.heute ? " tk-heute" : ""}${
      arten.length === 1 && arten[0] === "run" ? " tk-rund" : ""}"
      style="--a:${trainingArtFarbe(arten[0])};--b:${trainingArtFarbe(arten[1] === undefined ? arten[0] : arten[1])}"
      data-training-tag="${sicher(text)}" title="${sicher(text)}"><i></i></span>`;
  };
  const blaettern = (richtung, geht, wort) => `
    <button type="button" class="knopf-schlicht start-klein" data-training-jahr="${k.jahr + richtung}"
            aria-label="${wort}"${geht ? "" : " disabled"}>${richtung < 0 ? "‹" : "›"}</button>`;
  return trainingKarte("Trainingskalender", `
    <div class="tk-monate">${k.monate.map(m => `
      <div class="tk-monat">
        <div class="tk-kopf"><span>${sicher(m.name)}</span><span class="training-leise">${m.anzahl || ""}</span></div>
        <div class="tk-tage" role="img" aria-label="${sicher(m.name)}: ${m.anzahl} ${m.anzahl === 1 ? "Training" : "Trainings"}">
          ${m.leer ? `<span style="grid-column:span ${m.leer}"></span>` : ""}${m.tage.map(kaestchen).join("")}
        </div>
      </div>`).join("")}</div>
    <div class="tk-legende">${k.arten.map(t => `
      <span class="td-art"><i class="${t.typ === "run" ? "tk-rund" : ""}" style="background:${trainingArtFarbe(t.typ)}"></i>${
        sicher(t.typ ? trainingWort(t.typ) : "Ohne Art")} <strong>${t.anzahl}</strong></span>`).join("")}</div>
    <div class="training-leise tk-info" id="trainingTagInfo" aria-live="polite"></div>`, {
    klasse: "start-karte-breit",
    unterzeile: k.anzahl + (k.anzahl === 1 ? " Training" : " Trainings") + " an "
      + k.trainingstage + (k.trainingstage === 1 ? " Tag" : " Tagen"),
    rechts: `<div class="tz-stellen">${k.zurueck || k.vor ? blaettern(-1, k.zurueck, "Jahr davor") : ""}
      <strong class="tk-jahr">${k.jahr}</strong>
      ${k.zurueck || k.vor ? blaettern(1, k.vor, "Jahr danach") : ""}</div>`,
  });
}

function trainingRueckblickKarte(r) {
  if (!r) return "";
  const monat = d => d.toLocaleDateString("de-DE", { month: "long" });
  const unterschied = (jetzt, davor, einheit) => {
    const diff = Math.round((jetzt - davor) * 10) / 10;
    if (diff === 0) return "gleich viel";
    return (diff > 0 ? "+" : "−") + zahlLesbar(Math.abs(diff)) + einheit;
  };
  const kachel = (wert, name, vergleich, klasse) => `
    <div class="tr-kachel">
      <span class="tr-wert">${sicher(wert)}</span>
      <span class="training-leise">${sicher(name)}</span>
      ${vergleich ? `<span class="tr-vergleich${klasse ? " " + klasse : ""}">${sicher(vergleich)}</span>` : ""}
    </div>`;
  const richtung = (x, y) => Math.round((x - y) * 10) > 0 ? "tr-mehr" : "";

  const kacheln = [
    kachel(String(r.jetzt.anzahl), r.jetzt.anzahl === 1 ? "Training" : "Trainings",
           r.vorher ? unterschied(r.jetzt.anzahl, r.vorher.anzahl, "") : "",
           r.vorher ? richtung(r.jetzt.anzahl, r.vorher.anzahl) : ""),
    kachel(zahlLesbar(r.jetzt.stunden), "Stunden",
           r.vorher ? unterschied(r.jetzt.stunden, r.vorher.stunden, " Std.") : "",
           r.vorher ? richtung(r.jetzt.stunden, r.vorher.stunden) : ""),
  ];
  /* Beim Gewicht keine Farbe: ob weniger gut ist, weiß die App nicht. */
  if (r.gewicht) {
    const diff = r.gewichtDavor ? Math.round((r.gewicht.wert - r.gewichtDavor.wert) * 10) / 10 : 0;
    kacheln.push(kachel(zahlLesbar(r.gewicht.wert), "kg am " + datumKurz(r.gewicht.datum),
      r.gewichtDavor ? (diff === 0 ? "gleich" : (diff > 0 ? "+" : "−") + kgLesbar(Math.abs(diff)))
        + " seit " + datumKurz(r.gewichtDavor.datum) : ""));
  } else {
    kacheln.push(kachel("–", "kg, nicht gewogen", ""));
  }

  const womit = r.vorher
    ? "Verglichen mit " + (r.bisTag ? "1. bis " + r.bisTag + ". " : "") + monat(r.vorAnfang)
    : r.vorherAb ? monat(r.vorAnfang) + " erst ab " + datumKurz(r.vorherAb) + ", daher ohne Vergleich"
    : "Der erste Monat mit Gymbro";
  const knopf = (ziel, geht, zeichen, wort) => `
    <button type="button" class="knopf-schlicht start-klein" data-training-monat="${ziel}"
            aria-label="${wort}"${geht ? "" : " disabled"}>${zeichen}</button>`;
  return trainingKarte("Monatsrückblick", `
    <div class="tr-kacheln">${kacheln.join("")}</div>
    ${r.jetzt.arten.length ? `<div class="tk-legende">${r.jetzt.arten.map(t => `
      <span class="td-art"><i class="${t.typ === "run" ? "tk-rund" : ""}" style="background:${trainingArtFarbe(t.typ)}"></i>${
        sicher(t.typ ? trainingWort(t.typ) : "Ohne Art")} <strong>${t.anzahl}</strong></span>`).join("")}</div>` : ""}
    <div class="training-leise tk-info">${sicher(womit)}</div>`, {
    unterzeile: monat(r.anfang) + " " + r.anfang.getFullYear() + (r.laeuft ? ", bis heute" : ""),
    rechts: `<div class="tz-stellen">${knopf(r.zurueck + 1, r.kannZurueck, "‹", "Monat davor")}${
      knopf(r.zurueck - 1, r.kannVor, "›", "Monat danach")}</div>`,
  });
}

function trainingZeichnen() {
  const bereich = document.getElementById("trainingInhalt");
  if (!bereich) return;
  const jetzt = new Date();
  const stuecke = [];

  const abgerufen = training ? gymbroDatum(training.abgerufenAm) : null;
  const stand = abgerufen ? "Stand " + zeitpunktLesbar(alsZeitangabe(abgerufen)) : "";
  stuecke.push(bereichKarte({
    titel: "Training",
    symbol: "training", farbe: "lila",
    unterzeile: stand + (trainingLaeuft ? " · wird aktualisiert …" : ""),
    rechts: `<button type="button" class="knopf-schlicht start-klein" data-training-neu
                     ${trainingLaeuft ? "disabled" : ""}>↻ Aktualisieren</button>`,
    klasse: "bereich-kopf",
  }));
  stuecke.push(trainingHinweis());

  if (!training) {
    bereich.innerHTML = stuecke.join("");
    return;
  }

  if (trainingVerlaufOffen) {
    bereich.innerHTML = trainingVerlaufZeichnen(training.daten, jetzt);
    return;
  }

  const a = trainingAuswerten(training.daten, jetzt);

  if (a.anzahl > 0) {
    const erstes = a.erstes.start;
    stuecke.push(`<button type="button" class="training-alle" data-training-verlauf>
      <span><strong>Alle Trainings</strong>
        <span class="training-leise training-block">${a.anzahl} seit ${
          sicher(datumKurz(erstes) + erstes.getFullYear())}</span></span>
      <span class="training-alle-pfeil">›</span>
    </button>`);
  }

  if (a.anzahl === 0) {
    stuecke.push(`<p class="leer-text">In Gymbro ist noch kein Training eingetragen.</p>`);
  }

  // --- Zahlen ---------------------------------------------------------
  stuecke.push(`<div class="start-zahlen">
    <div class="start-zahl"><span class="start-zahl-wert">${a.dieseWoche}</span>
      <span class="start-zahl-name">diese Woche</span></div>
    <div class="start-zahl"><span class="start-zahl-wert">${a.diesenMonat}</span>
      <span class="start-zahl-name">diesen Monat</span></div>
    <div class="start-zahl"><span class="start-zahl-wert">${a.serie}</span>
      <span class="start-zahl-name">${a.serie === 1 ? "Woche" : "Wochen"} in Folge</span></div>
    <div class="start-zahl"><span class="start-zahl-wert">${
      a.dauerSchnitt === null ? "–" : a.dauerSchnitt}</span>
      <span class="start-zahl-name">Min. pro Krafttraining (30 Tage)</span></div>
  </div>`);

  const karten = [];
  const einheiten = gymbroEinheiten(training.daten);

  // --- Wochenziel und was als Nächstes dran ist ------------------------
  if (a.anzahl > 0) {
    karten.push(wochenzielKarte(a.zielstand));
    karten.push(wasIstDranKarte(a.dran, jetzt));
    karten.push(trainingKalenderKarte(trainingKalender(einheiten, jetzt, trainingKalenderJahr)));
    karten.push(trainingRueckblickKarte(
      trainingRueckblick(einheiten, a.gewicht, jetzt, trainingRueckblickVersatz)));
  }

  // --- Letztes Training -----------------------------------------------
  if (a.letzte) {
    const s = a.letzte;
    karten.push(trainingKarte("Letztes Training", `
      <div class="training-gross">${sicher(tageHer(s.start, jetzt))}
        <span class="training-leise">${sicher(zeitpunktLesbar(alsZeitangabe(s.start)))}</span></div>
      <div class="training-zeile">${sicher(einheitBeschreiben(s))}</div>
      ${s.gymName ? `<div class="training-leise">${sicher(s.gymName)}</div>` : ""}
      ${s.muskeln.length ? `<div class="training-chips">${
        s.muskeln.map(m => `<span class="training-chip">${sicher(trainingWort(m))}</span>`).join("")
      }</div>` : ""}`));
  }

  // --- Neun Wochen als Balken, darunter der Schnitt ----------------------
  const hoechste = Math.max(1, ...a.wochen.map(w => w.anzahl));
  const schnitt = trendSchnittText(a.trend);
  karten.push(trainingKarte("Pro Woche", `
    <div class="training-balken">${a.wochen.map(w => `
      <div class="training-balken-spalte training-balken-${w.teil}${w.vorBeginn ? " training-balken-leer" : ""}"
           title="KW ${kalenderwoche(w.montag)}: ${w.vorBeginn ? "noch keine Daten" : w.anzahl}">
        <span class="training-balken-zahl">${w.anzahl || ""}</span>
        <span class="training-balken-saeule" style="height:${Math.round(w.anzahl / hoechste * 100)}%"></span>
        <span class="training-balken-name">${kalenderwoche(w.montag)}</span>
      </div>`).join("")}
    </div>
    <div class="training-balken-legende">
      <span>4 Wochen davor</span><span>letzte 4 Wochen</span><span>jetzt</span>
    </div>
    ${schnitt ? `<div class="training-zeile training-balken-fuss">${sicher(schnitt)}</div>` : ""}`));

  // --- Die letzten Trainings: nur die Art, dazu der Tag -----------------
  const letzte = einheiten.slice(0, 6);
  if (letzte.length) {
    karten.push(trainingKarte("Letzte Trainings", letzte.map(e => `
      <div class="training-reihe">
        <span>${sicher(e.typ ? trainingWort(e.typ) : "Training")}</span>
        <span class="training-leise">${sicher(tageHer(e.start, jetzt))}</span>
      </div>`).join("")));
  }

  // --- Entwicklung über die Monate --------------------------------------
  if (a.monate.length > 1) {
    const meiste = Math.max(1, ...a.monate.map(m => m.anzahl));
    karten.push(trainingKarte("Entwicklung", `
      <div class="training-balken training-monate">${a.monate.map(m => `
        <div class="training-balken-spalte${m.laeuft ? " training-balken-jetzt" : ""}"
             title="${sicher(m.name)}: ${m.anzahl} ${m.anzahl === 1 ? "Training" : "Trainings"}${m.dauer ? ", Ø " + m.dauer + " Min." : ""}">
          <span class="training-balken-zahl">${m.anzahl || ""}</span>
          <span class="training-balken-saeule" style="height:${Math.round(m.anzahl / meiste * 100)}%"></span>
          <span class="training-balken-name">${sicher(m.name)}</span>
          <span class="training-balken-name training-monat-dauer">${m.dauer ? m.dauer + "′" : "–"}</span>
        </div>`).join("")}
      </div>
      <div class="training-leise training-balken-fuss">Trainings pro Monat, darunter Ø Minuten pro Krafttraining${
        a.monate[0].abTag ? ". " + sicher(a.monate[0].name) + " erst ab " + sicher(datumKurz(a.monate[0].abTag)) : ""}${
        a.monate[a.monate.length - 1].laeuft ? ", " + sicher(a.monate[a.monate.length - 1].name) + " läuft noch" : ""}</div>`));
  }

  // --- Aufteilung nach Art ---------------------------------------------
  if (a.aufteilung.length) {
    const groesste = a.aufteilung[0].anzahl;
    karten.push(trainingKarte("Aufteilung", a.aufteilung.map(t => `
      <div class="training-anteil">
        <span class="training-anteil-name">${sicher(t.typ ? trainingWort(t.typ) : "Ohne Art")}</span>
        <span class="training-anteil-spur"><span class="training-anteil-balken training-art-${
          sicher(t.typ || "ohne")}" style="width:${Math.round(t.anzahl / groesste * 100)}%"></span></span>
        <span class="training-anteil-zahl">${t.anzahl}<span class="training-leise"> · ${
          Math.round(t.anteil * 100)} %</span></span>
      </div>`).join("")));
  }

  // --- Wann ------------------------------------------------------------
  if (a.anzahl >= 3) {
    const w = a.wochentage;
    const meisteTag = Math.max(1, ...w.tage);
    karten.push(trainingKarte("Wann du trainierst", `
      <div class="training-balken training-wochentage">${w.tage.map((n, i) => `
        <div class="training-balken-spalte${n === meisteTag && w.tage.filter(x => x === meisteTag).length < 3 ? " training-balken-jetzt" : ""}">
          <span class="training-balken-zahl">${n || ""}</span>
          <span class="training-balken-saeule" style="height:${Math.round(n / meisteTag * 100)}%"></span>
          <span class="training-balken-name">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i]}</span>
        </div>`).join("")}
      </div>
      <div class="training-zeile training-balken-fuss">Meist ${sicher(w.meist)}
        <span class="training-leise">(${w.meistAnzahl} von ${a.anzahl}${
          w.meist === "abends" ? ", ab 17 Uhr" : w.meist === "morgens" ? ", vor 12 Uhr" : ", 12 bis 17 Uhr"})</span></div>`));
  }

  // --- Gewicht ---------------------------------------------------------
  if (a.gewichtAktuell) {
    const veraenderung = (von, bis) => {
      const diff = bis.wert - von.wert;
      return (diff > 0 ? "+" : diff < 0 ? "−" : "±") + kgLesbar(Math.abs(diff)) + " seit " + datumKurz(von.datum);
    };
    const zeilen = [];
    if (a.gewichtVorher) zeilen.push(veraenderung(a.gewichtVorher, a.gewichtAktuell));
    if (a.gewichtErstes && a.gewichtErstes !== a.gewichtVorher) {
      zeilen.push(veraenderung(a.gewichtErstes, a.gewichtAktuell) + " (Beginn)");
    }
    karten.push(trainingKarte("Gewicht", `
      <div class="training-gross">${sicher(kgLesbar(a.gewichtAktuell.wert))}
        <span class="training-leise">${sicher(tageHer(a.gewichtAktuell.datum, jetzt))}</span></div>
      ${zeilen.map(z => `<div class="training-zeile">${sicher(z)}</div>`).join("")}
      ${gewichtsLinie(a.gewicht)}
      ${a.gewicht.length > 1 ? `<div class="training-leise">${a.gewicht.length} Messungen seit ${
        sicher(datumKurz(a.gewicht[0].datum))}</div>` : ""}`));
  }

  // --- Bestwerte -------------------------------------------------------
  const b = a.bestwerte;
  if (a.anzahl > 0) {
    const reihe = (name, wert, zusatz) => `
      <div class="training-reihe">
        <span>${sicher(name)}</span>
        <span><strong>${sicher(wert)}</strong>${zusatz ? ` <span class="training-leise">${sicher(zusatz)}</span>` : ""}</span>
      </div>`;
    karten.push(trainingKarte("Bestwerte", [
      reihe("Trainings insgesamt", String(a.anzahl), b.stunden ? "· " + b.stunden + " Std." : ""),
      b.besteWoche ? reihe("Meiste in einer Woche", String(b.besteWoche.anzahl), "KW " + kalenderwoche(b.besteWoche.montag)) : "",
      reihe("Längste Serie", b.laengsteSerie + (b.laengsteSerie === 1 ? " Woche" : " Wochen"), ""),
      b.laengstes ? reihe("Längstes Training", b.laengstes.minuten + " Min.", datumKurz(b.laengstes.datum)) : "",
    ].join("")));
  }

  // --- Bestleistungen --------------------------------------------------
  if (a.bestleistungen.length) {
    karten.push(trainingKarte("Neueste Bestleistungen", a.bestleistungen.map(p => `
      <div class="training-reihe">
        <span>${sicher(trainingWort(p.uebung))}</span>
        <span><strong>${sicher([kgLesbar(p.wert), p.wdh ? p.wdh + " Wdh." : ""]
                                .filter(Boolean).join(" × "))}</strong>
          ${p.datum ? `<span class="training-leise">${sicher(datumKurz(p.datum))}</span>` : ""}</span>
      </div>`).join("")));
  }

  // --- Pläne und Absagen -----------------------------------------------
  if (a.plaene.length) {
    const sortiert = a.plaene.slice().sort((x, y) => Number(y.aktiv) - Number(x.aktiv));
    karten.push(trainingKarte(sortiert.length === 1 ? "Plan" : "Pläne", sortiert.map(p => `
      <div class="training-reihe training-reihe-oben">
        <span><strong>${sicher(p.name)}</strong>${p.aktiv ? ` <span class="training-chip">aktiv</span>` : ""}
          ${p.beschreibung ? `<span class="training-leise training-block">${sicher(p.beschreibung)}</span>` : ""}</span>
      </div>`).join("")));
  }
  if (a.absagenMonat.length) {
    const ruhe = a.absagenMonat.filter(c => c.ruhetag).length;
    const abgesagt = a.absagenMonat.length - ruhe;
    karten.push(trainingKarte("Pausen diesen Monat", `
      <div class="training-zeile">${[
        ruhe ? ruhe + (ruhe === 1 ? " Ruhetag" : " Ruhetage") : "",
        abgesagt ? abgesagt + (abgesagt === 1 ? " Absage" : " Absagen") : "",
      ].filter(Boolean).join(" · ")}</div>`));
  }

  stuecke.push(`<div class="start-raster">${karten.join("")}</div>`);
  bereich.innerHTML = stuecke.join("");
}

/* Alle Trainings, die Gymbro kennt, nach Monaten. Oben zwei Filter: die
   Art (Push, Beine …) als Knöpfe, weil es davon wenige gibt, und die
   Muskelgruppe als Auswahl, weil es davon viele gibt. */
function trainingVerlaufZeichnen(daten, jetzt) {
  const alle = gymbroEinheiten(daten);
  const typen = [...new Set(alle.map(s => s.typ).filter(Boolean))].sort();
  const muskeln = [...new Set([].concat(...alle.map(s => s.muskeln)))]
    .sort((x, y) => trainingWort(x).localeCompare(trainingWort(y), "de"));

  const gefiltert = alle.filter(s =>
    (!trainingFilterTyp || s.typ === trainingFilterTyp)
    && (!trainingFilterMuskel || s.muskeln.indexOf(trainingFilterMuskel) >= 0));

  const monate = [];
  for (const s of gefiltert) {
    const name = s.start.toLocaleDateString("de-DE", { month: "long", year: "numeric" });
    if (!monate.length || monate[monate.length - 1].name !== name) monate.push({ name, liste: [] });
    monate[monate.length - 1].liste.push(s);
  }

  const knopf = (wert, text) => `
    <button type="button" class="training-filter${trainingFilterTyp === wert ? " training-filter-aktiv" : ""}"
            data-training-typ="${sicher(wert)}">${sicher(text)}</button>`;

  return bereichKarte({
    titel: "Alle Trainings",
    symbol: "training", farbe: "lila",
    unterzeile: gefiltert.length + " von " + alle.length + " Trainings",
    rechts: `<button type="button" class="knopf-schlicht start-klein" data-training-verlauf>‹ Zurück</button>`,
    klasse: "bereich-kopf",
  }) + `
    <div class="training-filterleiste">
      ${knopf("", "Alle")}
      ${typen.map(t => knopf(t, trainingWort(t))).join("")}
      <select id="trainingMuskel" class="training-muskelwahl" aria-label="Muskelgruppe">
        <option value="">Alle Muskelgruppen</option>
        ${muskeln.map(m => `<option value="${sicher(m)}"${
          m === trainingFilterMuskel ? " selected" : ""}>${sicher(trainingWort(m))}</option>`).join("")}
      </select>
    </div>
    ${gefiltert.length === 0 ? `<p class="leer-text">Kein Training passt zu diesem Filter.</p>` : ""}
    ${monate.map(m => `
      <section class="start-karte training-monat">
        <div class="start-karte-kopf"><div class="start-karte-titel"><h2>${sicher(m.name)}</h2></div>
          <span class="training-leise">${m.liste.length} ${m.liste.length === 1 ? "Training" : "Trainings"}</span></div>
        <div class="start-karte-inhalt">
        ${m.liste.map(s => `
          <div class="training-eintrag">
            <div class="training-eintrag-tag">
              <strong>${sicher(WOCHENTAGE[s.start.getDay()].slice(0, 2) + " " + datumKurz(s.start))}</strong>
              <span class="training-leise">${sicher(tageHer(s.start, jetzt))}</span>
            </div>
            <div class="training-eintrag-text">
              <div><strong>${sicher(s.typ ? trainingWort(s.typ) : "Training")}</strong>${
                einheitBeschreiben(Object.assign({}, s, { typ: "" }))
                  ? " · " + sicher(einheitBeschreiben(Object.assign({}, s, { typ: "" }))) : ""}${
                s.gymName ? `<span class="training-leise"> · ${sicher(s.gymName)}</span>` : ""}</div>
              ${s.muskeln.length ? `<div class="training-leise">${
                sicher(s.muskeln.map(trainingWort).join(", "))}</div>` : ""}
              ${s.partner.length ? `<div class="training-leise">mit ${sicher(s.partner.join(", "))}</div>` : ""}
              ${s.notiz ? `<div class="training-notiz">${sicher(s.notiz)}</div>` : ""}
            </div>
          </div>`).join("")}
        </div>
      </section>`).join("")}`;
}

/* Welches Symbol und welche Farbe eine Karte im Reiter Training trägt.
   Nach dem Titel, damit die Aufrufe oben kurz bleiben. */
const TRAINING_KARTEN_SYMBOL = {
  "Wochenziel": ["ziel", "blau"],
  "Was ist dran?": ["muskel", "lila"],
  "Trainingskalender": ["heute", "gruen"],
  "Monatsrückblick": ["verlauf", "gelb"],
  "Letztes Training": ["training", "lila"],
  "Pro Woche": ["balken", "blau"],
  "Letzte Trainings": ["training", "gruen"],
  "Entwicklung": ["verlauf", "gruen"],
  "Aufteilung": ["aufteilung", "lila"],
  "Wann du trainierst": ["uhr", "blau"],
  "Gewicht": ["gewicht", "gelb"],
  "Bestwerte": ["pokal", "gelb"],
  "Neueste Bestleistungen": ["pokal", "gelb"],
  "Pausen diesen Monat": ["pause", "grau"],
};

function trainingKarte(titel, inhalt, mehr) {
  const [name, farbe] = TRAINING_KARTEN_SYMBOL[titel] || ["training", "lila"];
  return bereichKarte(Object.assign({ titel, symbol: name, farbe, inhalt }, mehr));
}

/* Die Karte auf der Übersicht: wie viele Trainings diese Woche, und wohin
   der Trend geht. Mehr nicht – der Rest steht im Reiter. Leer, solange es
   nichts zu zeigen gibt, auf fremden Dashboards also immer. */
const TREND_TEXT = {
  hoch: ["↗", "Mehr als in den 4 Wochen davor"],
  gleich: ["→", "So oft wie in den 4 Wochen davor"],
  runter: ["↘", "Weniger als in den 4 Wochen davor"],
  neu: ["", "Für einen Vergleich noch zu kurz dabei"],
  keine: ["", "In den letzten acht Wochen kein Training"],
};

function zahlLesbar(wert) {
  return String(Math.round(wert * 10) / 10).replace(".", ",");
}

/* Die Zeile unter dem Trend: der Schnitt, und womit verglichen wird. Sind
   weniger als vier Wochen mit Daten im Fenster, steht dabei, über wie
   viele gerechnet wurde. */
function trendSchnittText(t) {
  if (t.richtung === "keine" || t.jetzt === null) return "";
  const ueber = n => n < 4 ? ` (${n} ${n === 1 ? "Woche" : "Wochen"})` : "";
  const jetztText = "Ø " + zahlLesbar(t.jetzt) + " pro Woche" + ueber(t.wochenJetzt);
  if (t.vorher === null) return jetztText;
  if (t.richtung === "gleich" && zahlLesbar(t.jetzt) === zahlLesbar(t.vorher)) return jetztText + ", davor genauso";
  return jetztText + ", davor " + zahlLesbar(t.vorher) + ueber(t.wochenVorher);
}

/* Die neun Wochensäulen: links die vier Vergleichswochen, dann die vier
   jüngsten, ganz rechts die laufende. Wochen vor dem ersten Training
   bleiben als blasser Strich stehen, damit die Lage der Säulen gleich
   bleibt. */
function wochenSaeulen(wochen, klasse) {
  const hoechste = Math.max(1, ...wochen.map(w => w.anzahl));
  return wochen.map(w => `
    <span class="${klasse} ${klasse}-${w.teil}${w.vorBeginn ? ` ${klasse}-leer` : ""}"
          style="height:${Math.max(6, Math.round(w.anzahl / hoechste * 100))}%"
          title="KW ${kalenderwoche(w.montag)}: ${w.vorBeginn ? "noch keine Daten" : w.anzahl}"></span>`).join("");
}

function trainingStartKarte(jetzt) {
  if (!trainingSichtbar() || !training) return "";
  const a = trainingAuswerten(training.daten, jetzt);
  const [pfeil, satz] = TREND_TEXT[a.trend.richtung];
  const schnitt = trendSchnittText(a.trend);
  const inhalt = `
    <div class="tw-oben">
      <div class="tw-zahl">${a.dieseWoche}</div>
      <div class="tw-zahl-text">${a.dieseWoche === 1 ? "Training" : "Trainings"}<br>diese Woche</div>
      <div class="tw-balken" role="img"
           aria-label="Trainings pro Woche, älteste zuerst, zuletzt diese Woche: ${a.wochen.map(w => w.anzahl).join(", ")}">
        ${wochenSaeulen(a.wochen, "tw-saeule")}
      </div>
    </div>
    <div class="tw-trend tw-trend-${a.trend.richtung}">
      ${pfeil ? `<span class="tw-pfeil">${pfeil}</span>` : ""}
      <span>${sicher(satz)}${schnitt ? `<span class="tw-schnitt">${sicher(schnitt)}</span>` : ""}</span>
    </div>`;
  return startKarte("Training", "training", "Mehr", inhalt,
                    { symbol: "training", farbe: "lila", klasse: "start-karte-training" });
}


/* -------------------------------------------------------------------------
   5b2. Post: Mails aus allen Postfächern (seit 14.10.2026, IMAP seit 26.12.2026)

   Die Supabase-Funktion "post-abholen" holt alle fünf Minuten neue Mails
   aus Gmail, dem HWR-Postfach und dem Family-Postfach (IMAP, nur lesend).
   Claude sortiert sie in Gruppen und schreibt zu jeder einen Satz.
   Gespeichert werden nur Kopfdaten und dieser Satz, 30 Tage - kein Text.
   Die ganze Mail wird erst beim Antippen aus dem Postfach geholt.
   Noten, Fristen und persönlich Wichtiges kommen zusätzlich als
   Benachrichtigung aufs Handy.

   Die App holt die Liste hier mit dem Gerätecode ab (Funktion "post").
   Freigegeben ist nur Friedrichs Raum (sync.post_zugang) - für alle
   anderen bleibt die Karte weg, genau wie das Training.
   ------------------------------------------------------------------------- */

const POST_URL = "/functions/v1/post";
const SPEICHER_POST = "stundenplan.post";
const SPEICHER_POST_ZUGANG = "stundenplan.postZugang";
const SPEICHER_POST_GESEHEN = "stundenplan.postGesehen";
const POST_FRISCH_MS = 2 * 60 * 1000;
const POST_NEIN_MERKEN_MS = 24 * 60 * 60 * 1000;

const POST_GRUPPEN = {
  noten:     { name: "Noten",      einzeln: "Note",       symbol: "note" },
  fristen:   { name: "Fristen",    einzeln: "Frist",      symbol: "frist" },
  privat:    { name: "Persönlich", einzeln: "Persönlich", symbol: "person" },
  uni:       { name: "Studium",    einzeln: "Studium",    symbol: "buch" },
  unwichtig: { name: "Sonstiges",  einzeln: "Sonstiges",  symbol: "schild" },
};
// Was als "wichtig" gilt und auf der Übersicht vorn steht.
const POST_WICHTIG = ["noten", "fristen", "privat"];

/* Wie die Postfächer in der App heißen und aussehen. Der Schlüssel ist der
   Name vom Server. Ein neues Postfach erscheint auch ohne Eintrag hier,
   dann mit seinem Servernamen und dem Briefsymbol. */
const POST_KONTEN = {
  Gmail:  { name: "Gmail",  symbol: "gmail",   farbe: "rot",   platz: 1 },
  HWR:    { name: "Uni",    symbol: "phasen",  farbe: "blau",  platz: 2 },
  Family: { name: "Family", symbol: "familie", farbe: "gruen", platz: 3 },
};
function postKonto(fach) {
  return POST_KONTEN[fach] || { name: fach || "Post", symbol: "post", farbe: "grau", platz: 9 };
}

let post = null;         // { abgerufenAm, mails: [...], postfaecher: [...] }
let postLaeuft = false;
let postFilter = "";     // im Fenster: "" = alle, "wichtig" oder eine Gruppe
let postFach = "";       // im Fenster: "" = alle Postfächer, sonst ein Name
let postOffen = "";      // Kennung der Mail, die gerade ganz angezeigt wird
let postVorher = null;   // was vor "Alle gelesen" schon geöffnet war, für "Rückgängig"
let postRollstand = 0;   // wo die Liste stand, bevor eine Mail aufging
/* Ganze Mails, die schon geholt wurden. Absichtlich nur im Arbeitsspeicher:
   der Mailtext soll auch auf dem Gerät nicht dauerhaft liegen. */
const postInhalte = new Map();

function postLaden() {
  try {
    const wert = JSON.parse(localStorage.getItem(SPEICHER_POST) || "null");
    return wert && Array.isArray(wert.mails) ? wert : null;
  } catch (fehler) {
    return null;
  }
}

function postZugang() {
  try {
    const wert = JSON.parse(localStorage.getItem(SPEICHER_POST_ZUGANG) || "null");
    return wert && typeof wert === "object" ? wert : { antwort: "", am: 0, code: "" };
  } catch (fehler) {
    return { antwort: "", am: 0, code: "" };
  }
}

function postZugangMerken(antwort) {
  try {
    localStorage.setItem(SPEICHER_POST_ZUGANG, JSON.stringify(
      { antwort: antwort, am: Date.now(), code: typeof Abgleich !== "undefined" ? Abgleich.code() : "" }));
  } catch (fehler) { /* dann wird eben wieder gefragt */ }
}

function postSichtbar() {
  return postZugang().antwort === "ja";
}

/* Welche Mails schon angetippt wurden. Nur auf diesem Gerät - ein
   "gelesen" im Postfach bekommt die App nicht mit (sie liest nur). */
function postGesehen() {
  try { return new Set(JSON.parse(localStorage.getItem(SPEICHER_POST_GESEHEN) || "[]")); }
  catch (fehler) { return new Set(); }
}

function postAlsGesehen(kennung) {
  const gesehen = postGesehen();
  gesehen.add(kennung);
  // Nur behalten, was noch in der Liste steht - der Rest ist nach 30 Tagen weg.
  const vorhanden = new Set(((post && post.mails) || []).map(m => m.kennung));
  const rest = [...gesehen].filter(k => vorhanden.has(k) || k === kennung);
  try { localStorage.setItem(SPEICHER_POST_GESEHEN, JSON.stringify(rest)); }
  catch (fehler) { /* dann bleibt sie eben fett */ }
}

/* Zählt eine Mail als neu? Nicht geöffnet, nicht Sonstiges und höchstens
   sieben Tage alt. Danach richten sich Punkt, Fettschrift und alle Zahlen. */
function postIstNeu(mail, gesehen, jetzt) {
  return mail.gruppe !== "unwichtig" && !gesehen.has(mail.kennung)
    && new Date(mail.eingegangen) >= tageDazu(jetzt, -7);
}

/* "Alle gelesen": gilt für das gewählte Postfach, bei "Alle" für alle.
   Was noch unter Sonstiges liegt, bleibt außen vor. Stuft Claude so eine
   Mail beim nächsten Durchgang als wichtig ein, zählt sie dann als neu. */
function postAlleGelesen() {
  const gesehen = postGesehen();
  postVorher = [...gesehen];
  for (const mail of (post && post.mails) || []) {
    if (mail.gruppe !== "unwichtig" && (!postFach || mail.postfach === postFach)) gesehen.add(mail.kennung);
  }
  postGesehenSpeichern(gesehen);
}

function postGesehenSpeichern(kennungen) {
  try { localStorage.setItem(SPEICHER_POST_GESEHEN, JSON.stringify([...kennungen])); }
  catch (fehler) { /* dann bleiben sie eben fett */ }
}

/* Die Zeile unter den Postfächern: wie viele neu sind und der Knopf, der
   sie auf null setzt. Direkt danach steht dort "Rückgängig". */
function postLeseZeile(mails, gesehen, jetzt) {
  const zahl = mails.filter(m => (!postFach || m.postfach === postFach) && postIstNeu(m, gesehen, jetzt)).length;
  const knopf = zahl
    ? `<button type="button" class="post-gelesen" data-post-gelesen="alle">${symbol("haken")}Alle gelesen</button>`
    : postVorher ? `<button type="button" class="post-gelesen" data-post-gelesen="zurueck">Rückgängig</button>` : "";
  return `<div class="post-lesen"><span role="status">${zahl ? `<strong>${zahl}</strong> ungelesen` : "Alles gelesen"}</span>${knopf}</div>`;
}

function postAbholen(zwingen) {
  if (postLaeuft) return;
  if (typeof Abgleich === "undefined" || !Abgleich.code()) return;
  if (typeof ABGLEICH_URL === "undefined" || typeof fetch !== "function") return;

  const zugang = postZugang();
  // Ein "nein" gilt nur für den Code, mit dem es kam (siehe Training).
  if (!zwingen && zugang.antwort === "nein" && zugang.code === Abgleich.code()
      && Date.now() - zugang.am < POST_NEIN_MERKEN_MS) return;
  if (!zwingen && post && Date.now() - Date.parse(post.abgerufenAm) < POST_FRISCH_MS) return;

  postLaeuft = true;
  fetch(ABGLEICH_URL + POST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aktion: "lesen", code: Abgleich.code() }),
  })
    .then(a => a.json().then(inhalt => ({ status: a.status, inhalt })))
    .then(({ status, inhalt }) => {
      if (status === 403) { postZugangMerken("nein"); return; }
      if (inhalt && inhalt.zustand === "ok") {
        postZugangMerken("ja");
        post = {
          abgerufenAm: inhalt.abgerufenAm,
          mails: Array.isArray(inhalt.mails) ? inhalt.mails : [],
          postfaecher: Array.isArray(inhalt.postfaecher) ? inhalt.postfaecher : [],
        };
        try { localStorage.setItem(SPEICHER_POST, JSON.stringify(post)); }
        catch (fehler) { /* dann nur bis zum Neuladen */ }
      }
    })
    .catch(() => { /* kein Netz: der alte Stand bleibt */ })
    .then(() => {
      postLaeuft = false;
      if (seite === "start") startZeichnen();
      // Eine offene Mail nicht unter den Augen neu aufbauen.
      if (!postOffen) postFensterZeichnen();
    });
}

/* "vor 5 Min.", "vor 3 Std.", "gestern", "Mo 12.10." */
function postWann(iso, jetzt) {
  const zeit = new Date(iso);
  if (isNaN(zeit.getTime())) return "";
  const minuten = Math.round((jetzt - zeit) / 60000);
  if (minuten < 1) return "gerade";
  if (minuten < 60) return "vor " + minuten + " Min.";
  if (tagesSchluessel(zeit) === tagesSchluessel(jetzt)) return "vor " + Math.round(minuten / 60) + " Std.";
  if (tagesSchluessel(zeit) === tagesSchluessel(tageDazu(jetzt, -1))) return "gestern";
  return WOCHENTAGE[zeit.getDay()].slice(0, 2) + " " + datumKurz(zeit);
}

/* Kleines Schild mit Symbol: aus welchem Postfach die Mail kommt. */
function postKontoSchild(fach) {
  const konto = postKonto(fach);
  return `<span class="post-konto post-konto-${konto.farbe}">${symbol(konto.symbol)}${sicher(konto.name)}</span>`;
}

/* Kommt die Mail erst beim nächsten Durchgang (9, 14, 19 Uhr) dran? Dann
   steht sie nur nach Stichworten sortiert da und hat noch keinen Satz. */
function postUnsortiert(mail) {
  return mail.gruppe === "unwichtig" && !mail.zusammenfassung;
}

/* Eine Zeile: links das Zeichen der Gruppe, daneben Absender und Zeit,
   darunter Claudes Satz. Der Betreff steht nur da, solange es noch keinen
   Satz gibt, sonst stünde dasselbe zweimal da. Aus welchem Postfach die
   Mail kommt, zeigt ein kleines Symbol, aber nur unter "Alle". */
function postZeile(mail, jetzt, gesehen) {
  const gruppe = POST_GRUPPEN[mail.gruppe] || POST_GRUPPEN.unwichtig;
  const konto = postKonto(mail.postfach);
  const klasse = "post-zeile" + (postIstNeu(mail, gesehen, jetzt) ? " post-neu" : "")
    + (mail.gruppe === "unwichtig" ? " post-leise" : "");
  return `<button type="button" class="${klasse}" data-post-oeffnen="${sicher(mail.kennung)}">
      <span class="post-zeichen post-zeichen-${sicher(mail.gruppe)}" role="img" aria-label="${gruppe.einzeln}">${symbol(gruppe.symbol)}</span>
      <span class="post-text">
        <span class="post-oben">
          <span class="post-absender">${sicher(mail.absender || "Unbekannt")}</span>
          <span class="post-zeit">${sicher(postWann(mail.eingegangen, jetzt))}</span>
          ${postFach ? "" : `<span class="post-herkunft post-fach-${konto.farbe}" role="img" aria-label="${sicher(konto.name)}">${symbol(konto.symbol)}</span>`}
        </span>
        <span class="post-satz">${sicher(mail.zusammenfassung || mail.betreff || "(ohne Betreff)")}</span>
      </span>
    </button>`;
}

/* Die Leiste mit den Postfächern: Alle, Gmail, Uni, Family. Die Zahl sagt,
   wie viele ungeöffnete Mails dort liegen (Sonstiges zählt nicht mit). */
function postKontenLeiste(mails, gesehen, jetzt) {
  const faecher = [...new Set(mails.map(m => m.postfach)
    .concat(((post && post.postfaecher) || []).map(p => p && p.name)).filter(Boolean))]
    .sort((a, b) => postKonto(a).platz - postKonto(b).platz || a.localeCompare(b));
  if (faecher.length < 2) return "";
  const neue = fach => mails.filter(m => (!fach || m.postfach === fach)
    && postIstNeu(m, gesehen, jetzt)).length;
  const knopf = (fach, name, zeichen, farbe) => {
    const zahl = neue(fach);
    return `<button type="button" class="post-fach post-fach-${farbe}" aria-pressed="${postFach === fach}" data-post-fach="${sicher(fach)}">
        ${symbol(zeichen)}<span>${sicher(name)}</span>${zahl ? `<span class="post-fach-zahl" aria-label="${zahl} neu">${zahl}</span>` : ""}
      </button>`;
  };
  return `<div class="post-faecher" role="group" aria-label="Postfach">
      ${knopf("", "Alle", "alle", "grau")}
      ${faecher.map(f => { const k = postKonto(f); return knopf(f, k.name, k.symbol, k.farbe); }).join("")}
    </div>`;
}

/* Die Karte auf der Übersicht: die Postfächer, wie viele neu sind, und die
   neuesten Mails der letzten sieben Tage ohne Sonstiges. Ungelesenes
   Wichtiges steht vorn. */
function postStartKarte(jetzt) {
  if (!postSichtbar() || !post) return "";
  const gesehen = postGesehen();
  const woche = tageDazu(jetzt, -7);
  const letzte = post.mails.filter(m => new Date(m.eingegangen) >= woche);
  const wichtig = letzte.filter(m => m.gruppe !== "unwichtig");
  const neueste = wichtig.filter(m => !postFach || m.postfach === postFach);

  // Nur frisches, ungelesenes Wichtiges nach vorn - eine Woche alte Mails
  // drängen sonst neue aus der Karte.
  const vorn = m => (!gesehen.has(m.kennung) && POST_WICHTIG.includes(m.gruppe)) ? 0 : 1;
  const liste = neueste.slice()
    .sort((a, b) => vorn(a) - vorn(b) || Date.parse(b.eingegangen) - Date.parse(a.eingegangen))
    .slice(0, 4);

  const ungesehenGesamt = wichtig.filter(m => postIstNeu(m, gesehen, jetzt)).length;
  const stoerung = postStoerungen();
  const inhalt = `
    ${stoerung.length ? `<p class="post-stoerung">⚠️ ${stoerung.map(s => sicher(postKonto(s.name).name)).join(", ")}: Abholen klemmt – Details unter „Alle“</p>` : ""}
    ${postKontenLeiste(letzte, gesehen, jetzt)}
    ${postLeseZeile(letzte, gesehen, jetzt)}
    ${liste.length ? `<div class="post-liste">${liste.map(m => postZeile(m, jetzt, gesehen)).join("")}</div>`
      : `<p class="start-leer">In den letzten sieben Tagen nichts Wichtiges${postFach ? " in diesem Postfach" : ""}.</p>`}`;
  return startKarte("Post", "post", "Alle", inhalt, {
    symbol: "post", farbe: "blau", breit: true, klasse: "start-karte-post",
    unterzeile: ungesehenGesamt ? ungesehenGesamt + " neu" : "",
  });
}

/* Postfächer, bei denen das Abholen gerade nicht klappt. */
function postStoerungen() {
  return ((post && post.postfaecher) || []).filter(p => p && p.fehler);
}

function postFensterZeigen(filter) {
  postFilter = filter || "";
  postOffen = "";
  postVorher = null;
  postFensterZeichnen();
  const fenster = document.getElementById("postHintergrund");
  if (fenster) fenster.hidden = false;
  postAbholen(true);
}

function postFensterSchliessen() {
  const fenster = document.getElementById("postHintergrund");
  if (fenster) fenster.hidden = true;
  postOffen = "";
  postVorher = null;
  if (seite === "start") startZeichnen();
}

function postPasst(mail) {
  if (postFilter === "wichtig" ? !POST_WICHTIG.includes(mail.gruppe)
      : (postFilter && mail.gruppe !== postFilter)) return false;
  return !postFach || mail.postfach === postFach;
}

/* Alle Mails der letzten 30 Tage, nach Tagen. Oben die Postfächer, darunter
   die Gruppen. Ohne Gruppenfilter liegt Sonstiges je Tag eingeklappt unter
   den übrigen Mails. Unten steht, wann zuletzt abgeholt wurde. */
function postFensterZeichnen() {
  const bereich = document.getElementById("postInhalt");
  if (!bereich) return;
  if (postOffen) { postMailZeichnen(bereich); return; }
  const jetzt = new Date();
  const gesehen = postGesehen();
  const alle = (post && post.mails) || [];
  const imFach = alle.filter(m => !postFach || m.postfach === postFach);
  const gefiltert = alle.filter(postPasst);

  const knopf = (wert, name, zeichen, zahl) => `
      <button type="button" class="post-gruppe" aria-pressed="${postFilter === wert}" data-post-filter="${sicher(wert)}">
        ${zeichen ? symbol(zeichen) : ""}<span>${name}</span>${zahl ? `<span class="post-gruppe-zahl">${zahl}</span>` : ""}
      </button>`;
  // Leere Gruppen lenken nur ab - außer der, die gerade gewählt ist.
  const gruppen = Object.keys(POST_GRUPPEN).map(g => {
    const zahl = imFach.filter(m => m.gruppe === g).length;
    return zahl || postFilter === g ? knopf(g, POST_GRUPPEN[g].name, POST_GRUPPEN[g].symbol, zahl) : "";
  }).join("");

  const tage = [];
  for (const mail of gefiltert) {
    const tag = tagesSchluessel(new Date(mail.eingegangen));
    if (!tage.length || tage[tage.length - 1].tag !== tag) tage.push({ tag, liste: [], rest: [] });
    const heute = tage[tage.length - 1];
    (!postFilter && mail.gruppe === "unwichtig" && !postUnsortiert(mail) ? heute.rest : heute.liste).push(mail);
  }
  const zeilen = liste => `<div class="post-liste">${liste.map(m => postZeile(m, jetzt, gesehen)).join("")}</div>`;
  // Aufgeklapptes bleibt offen, wenn im Hintergrund neue Mails kommen.
  const offen = new Set([...bereich.querySelectorAll("details[open]")].map(d => d.getAttribute("data-tag")));

  // Klappt alles, reicht eine Zeile. Nur was klemmt, steht einzeln da.
  const faecher = (post && post.postfaecher) || [];
  const zuletzt = faecher.filter(p => p.abgeholt_am && !p.fehler).map(p => p.abgeholt_am).sort()[0];
  const stand = postStoerungen().map(p =>
      `<li class="post-stand-fehler">⚠️ <strong>${sicher(postKonto(p.name).name)}</strong>: ${sicher(postFehlerText(p.fehler))}</li>`).join("")
    + (zuletzt ? `<li>Zuletzt abgeholt: ${sicher(postWann(zuletzt, jetzt))}</li>` : "");
  const wartend = gefiltert.filter(postUnsortiert).length;

  bereich.innerHTML = `
    ${postKontenLeiste(alle, gesehen, jetzt)}
    <div class="post-gruppen" role="group" aria-label="Art der Mail">
      ${knopf("", "Alles", "", 0)}
      ${knopf("wichtig", "Wichtig", "stern", imFach.filter(m => POST_WICHTIG.includes(m.gruppe)).length)}
      ${gruppen}
    </div>
    ${alle.length ? postLeseZeile(alle, gesehen, jetzt) : ""}
    ${wartend ? `<p class="post-wartend">${symbol("funken")}<span>${wartend === 1 ? "1 Zusammenfassung folgt" : wartend + " Zusammenfassungen folgen"} um 9, 14 oder 19 Uhr.</span></p>` : ""}
    ${gefiltert.length ? tage.map(t => `
      <h3 class="post-tag">${sicher(tagLesbar(t.tag))}</h3>
      <div class="post-tagkarte">
      ${t.liste.length ? zeilen(t.liste) : ""}
      ${t.rest.length ? `<details class="post-rest" data-tag="${t.tag}"${offen.has(t.tag) ? " open" : ""}>
        <summary>${symbol("schild")}<span>${t.rest.length} × Sonstiges</span></summary>
        ${zeilen(t.rest)}
      </details>` : ""}
      </div>`).join("")
      : `<p class="leer-text">${alle.length ? "Nichts für diesen Filter." : "Noch keine Mails."}</p>`}
    ${stand ? `<ul class="post-stand">${stand}</ul>` : ""}`;
}

/* --- Eine Mail ganz ansehen (seit 29.12.2026) ----------------------------

   In der Datenbank liegt kein Mailtext. Beim Antippen holt die Funktion
   "post" die eine Mail frisch aus dem Postfach, nur lesend: dort bleibt sie
   ungelesen. Was sie liefert, ist fremdes HTML und wird entsprechend
   behandelt (siehe postHtmlEntschaerfen).
   ---------------------------------------------------------------------- */

function postMailZeigen(kennung) {
  const fenster = document.getElementById("postHintergrund");
  const kasten = fenster && fenster.querySelector(".filter-fenster");
  postRollstand = fenster && !fenster.hidden && kasten ? kasten.scrollTop : 0;
  postAlsGesehen(kennung);
  postVorher = null;
  postOffen = kennung;
  if (fenster) fenster.hidden = false;
  postFensterZeichnen();
  if (kasten) kasten.scrollTop = 0;
  if (seite === "start") startZeichnen();
  const da = postInhalte.get(kennung);
  if (!da || da.zustand !== "ok") postMailHolen(kennung);
}

function postMailZurueck() {
  postOffen = "";
  postFensterZeichnen();
  const kasten = document.querySelector("#postHintergrund .filter-fenster");
  if (kasten) kasten.scrollTop = postRollstand;
}

function postMailHolen(kennung) {
  postInhalte.set(kennung, { zustand: "laedt" });
  if (postOffen === kennung) postFensterZeichnen();
  fetch(ABGLEICH_URL + POST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aktion: "mail", code: Abgleich.code(), kennung }),
  })
    .then(a => a.json())
    .then(inhalt => {
      postInhalte.set(kennung, inhalt && inhalt.zustand === "ok" && inhalt.mail
        ? { zustand: "ok", mail: inhalt.mail, alsText: !inhalt.mail.html, bilder: false }
        : { zustand: (inhalt && inhalt.zustand) || "nicht_erreichbar" });
    })
    .catch(() => { postInhalte.set(kennung, { zustand: "kein_netz" }); })
    .then(() => { if (postOffen === kennung) postFensterZeichnen(); });
}

const POST_MAIL_FEHLER = {
  nicht_da: "Diese Mail liegt nicht mehr im Posteingang. Wahrscheinlich wurde sie gelöscht, archiviert oder verschoben.",
  anmeldung: "Das Postfach lehnt die Anmeldung gerade ab. Prüf das Passwort im Supabase-Secret.",
  kein_netz: "Keine Verbindung. Prüf dein Internet und versuch es noch einmal.",
  nicht_erreichbar: "Der Mailserver antwortet gerade nicht. Versuch es gleich noch einmal.",
};

function postMailZeichnen(bereich) {
  const mail = ((post && post.mails) || []).find(m => m.kennung === postOffen);
  if (!mail) { postOffen = ""; postFensterZeichnen(); return; }
  const stand = postInhalte.get(mail.kennung) || { zustand: "laedt" };
  const ganz = stand.zustand === "ok" ? stand.mail : null;
  const gruppe = POST_GRUPPEN[mail.gruppe] || POST_GRUPPEN.unwichtig;
  const zeit = new Date(mail.eingegangen);
  const link = /^https:\/\//.test(mail.link || "") ? mail.link : "";
  const fremdeBilder = Boolean(ganz && ganz.html && !stand.alsText && !stand.bilder
    && /(src|background)\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?https?:/i.test(ganz.html));

  let inhalt;
  if (stand.zustand === "laedt") {
    inhalt = `<div class="post-laedt" role="status"><span></span><span></span><span></span><em>Mail wird geholt …</em></div>`;
  } else if (!ganz) {
    inhalt = `<div class="post-mail-fehler" role="status"><p>${POST_MAIL_FEHLER[stand.zustand] || POST_MAIL_FEHLER.nicht_erreichbar}</p>
      ${stand.zustand === "nicht_da" ? "" : `<button type="button" class="knopf-schlicht" data-post-mail="nochmal">Noch einmal</button>`}</div>`;
  } else if (stand.alsText) {
    inhalt = `<div class="post-mail-text">${ganz.text ? postTextZeigen(ganz.text) : "<em>Diese Mail enthält keinen Text.</em>"}</div>`;
  } else {
    inhalt = `<iframe class="post-mail-html" title="Inhalt der Mail" referrerpolicy="no-referrer"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe>`;
  }

  bereich.innerHTML = `
    <div class="post-mail-leiste">
      <button type="button" class="knopf-schlicht" data-post-mail="zurueck">‹ Alle Mails</button>
      ${link ? `<a class="knopf-schlicht" href="${sicher(link)}" target="_blank" rel="noopener">Im Postfach öffnen ↗</a>` : ""}
    </div>
    <article class="post-mail">
      <h3>${sicher(mail.betreff || "(ohne Betreff)")}</h3>
      <div class="post-mail-kopf">
        <span class="post-zeichen post-zeichen-${sicher(mail.gruppe)}">${symbol(gruppe.symbol)}</span>
        <div>
          <strong>${sicher(mail.absender)}</strong>
          ${ganz && ganz.adresse && ganz.adresse !== mail.absender ? `<span>${sicher(ganz.adresse)}</span>` : ""}
          ${ganz && ganz.an ? `<span>an ${sicher(ganz.an)}</span>` : ""}
          <span>${sicher(tagLesbar(tagesSchluessel(zeit)))}, ${zeit.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr</span>
        </div>
      </div>
      <div class="post-mail-schilder">${postKontoSchild(mail.postfach)}
        <span class="post-konto post-art-${sicher(mail.gruppe)}">${symbol(gruppe.symbol)}${gruppe.einzeln}</span></div>
      ${mail.zusammenfassung ? `<p class="post-kurz">${symbol("funken")}<span>${sicher(mail.zusammenfassung)}</span></p>` : ""}
      ${ganz && ganz.html ? `<div class="post-mail-werkzeug">
        ${fremdeBilder ? `<button type="button" class="knopf-schlicht" data-post-mail="bilder">Bilder laden</button>` : ""}
        <button type="button" class="knopf-schlicht" data-post-mail="ansicht">${stand.alsText ? "Mit Gestaltung" : "Nur Text"}</button>
      </div>` : ""}
      ${inhalt}
      ${ganz && ganz.gekuerzt ? `<p class="post-mail-hinweis">Sehr große Mail: Hier steht nur der Anfang.</p>` : ""}
      ${ganz && ganz.anhaenge && ganz.anhaenge.length ? `<div class="post-anhaenge">
        ${ganz.anhaenge.map(a => `<span>${symbol("klammer")}${sicher(a)}</span>`).join("")}
        <p class="post-mail-hinweis">Anhänge öffnest du in deinem Mailprogramm.</p></div>` : ""}
    </article>`;

  const rahmen = bereich.querySelector(".post-mail-html");
  if (rahmen) postRahmenFuellen(rahmen, ganz.html, stand.bilder);
}

/* Klartext mit anklickbaren Adressen. Alles geht durch sicher(). */
function postTextZeigen(text) {
  return String(text).split(/(https?:\/\/[^\s<>"']+)/).map((stueck, i) => {
    if (i % 2 === 0) return sicher(stueck);
    const ende = (stueck.match(/[.,;:!?)\]]+$/) || [""])[0];
    const adresse = stueck.slice(0, stueck.length - ende.length);
    const kurz = adresse.length > 60 ? adresse.slice(0, 57) + "…" : adresse;
    return `<a href="${sicher(adresse)}" target="_blank" rel="noopener noreferrer">${sicher(kurz)}</a>${sicher(ende)}`;
  }).join("");
}

/* Fremdes HTML unschädlich machen. Drei Riegel hintereinander:
   1. hier: alles raus, was handelt, nachlädt oder weiterleitet,
   2. im Rahmen: sandbox ohne allow-scripts, es läuft also kein Skript,
   3. eine Content-Security-Policy, die Nachladen verbietet. Bilder aus dem
      Netz gibt sie erst frei, wenn Friedrich "Bilder laden" antippt - an
      ihnen erkennen Absender sonst, dass und wann er die Mail geöffnet hat. */
function postHtmlEntschaerfen(html, bilder) {
  const seiteFremd = new DOMParser().parseFromString(html, "text/html");
  seiteFremd.querySelectorAll("script,noscript,iframe,frame,frameset,object,embed,applet,form,input,button,select,"
    + "textarea,meta,base,link,svg,math,audio,video,template,title").forEach(e => {
    // Aus Formularen den Inhalt behalten, sonst fehlt manchmal die halbe Mail.
    if (e.tagName === "FORM") e.replaceWith(...e.childNodes); else e.remove();
  });
  seiteFremd.querySelectorAll("*").forEach(e => {
    for (const { name } of [...e.attributes]) {
      if (/^on/i.test(name) || /^(srcdoc|formaction|ping|target)$/i.test(name)) e.removeAttribute(name);
    }
    if (e.hasAttribute("href")) {
      if (/^\s*(https?:|mailto:|tel:)/i.test(e.getAttribute("href"))) {
        e.setAttribute("target", "_blank");
        e.setAttribute("rel", "noopener noreferrer");
      } else e.removeAttribute("href");
    }
  });
  // Gesperrte Bilder ganz ohne Adresse, sonst steht da ein kaputtes Symbol.
  if (!bilder) seiteFremd.querySelectorAll("img").forEach(e => {
    e.removeAttribute("srcset");
    if (!/^\s*data:/i.test(e.getAttribute("src") || "")) e.removeAttribute("src");
  });
  const stile = [...seiteFremd.querySelectorAll("style")].map(e => { e.remove(); return e.textContent; }).join("\n");
  const koerper = seiteFremd.body;
  const hinten = koerper.getAttribute("style") || "";
  const farbe = koerper.getAttribute("bgcolor") || "";
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${bilder ? " https: http:" : ""}; form-action 'none'; base-uri 'none'">
    <meta name="referrer" content="no-referrer">
    <style>${stile.replace(/<\/style/gi, "")}</style>
    <style>:root{color-scheme:light}html,body{height:auto!important;min-height:0!important}
      body{margin:0!important;padding:14px!important;box-sizing:border-box;font-family:-apple-system,system-ui,sans-serif;font-size:15px;line-height:1.45;color:#1c1f23;overflow-wrap:anywhere}
      img{max-width:100%!important;height:auto}pre{white-space:pre-wrap}</style></head>
    <body style="${sicher(hinten)}"${farbe ? ` bgcolor="${sicher(farbe)}"` : ""}>${koerper.innerHTML}</body></html>`;
}

/* Der Rahmen wird so hoch wie die Mail, damit nur das Fenster rollt. Ist
   sie breiter als der Platz (Newsletter sind oft fest 600 Pixel breit),
   wird sie im Ganzen verkleinert. */
function postRahmenFuellen(rahmen, html, bilder) {
  rahmen.addEventListener("load", () => {
    const innen = rahmen.contentDocument;
    if (!innen || !innen.body) return;
    const messen = () => {
      const platz = rahmen.clientWidth;
      if (!platz) return;
      innen.body.style.zoom = "";
      const breite = Math.max(innen.body.scrollWidth, innen.documentElement.scrollWidth) + (innen.body.scrollWidth > platz ? 14 : 0);
      const faktor = breite > platz + 1 ? Math.max(0.45, platz / breite) : 1;
      if (faktor < 1) innen.body.style.zoom = String(faktor);
      rahmen.style.height = Math.ceil(innen.body.getBoundingClientRect().height * (faktor < 1 && innen.body.currentCSSZoom === undefined ? faktor : 1)) + 2 + "px";
    };
    messen();
    // Nachgeladene Bilder ändern die Höhe.
    innen.querySelectorAll("img").forEach(b => { b.addEventListener("load", messen); b.addEventListener("error", messen); });
    if (typeof ResizeObserver === "function") {
      let breite = rahmen.clientWidth;
      new ResizeObserver(() => { if (rahmen.clientWidth !== breite) { breite = rahmen.clientWidth; messen(); } }).observe(rahmen);
    }
  });
  rahmen.srcdoc = postHtmlEntschaerfen(html, bilder);
}

/* Die Knöpfe in der Mail-Ansicht. */
function postMailKnopf(was) {
  if (was === "zurueck") { postMailZurueck(); return; }
  if (was === "nochmal") { postMailHolen(postOffen); return; }
  const stand = postInhalte.get(postOffen);
  if (!stand || stand.zustand !== "ok") return;
  if (was === "bilder") stand.bilder = true;
  if (was === "ansicht") stand.alsText = !stand.alsText;
  postFensterZeichnen();
}

/* Fehler aus der Abholfunktion in einen Satz für Friedrich übersetzen. */
function postFehlerText(fehler) {
  if (/^Anmeldung/.test(fehler)) return "Anmeldung abgelehnt. Passwort im Supabase-Secret prüfen – neuer Versuch, sobald es geändert ist (sonst in 6 Stunden).";
  if (/SERVER fehlt|BENUTZER fehlt/.test(fehler)) return "Einrichtung unvollständig: " + fehler + ".";
  if (/Zeitüberschreitung|nicht erreichbar|Verbindung/.test(fehler)) return "Server gerade nicht erreichbar, es wird weiter versucht.";
  return fehler;
}


/* -------------------------------------------------------------------------
   5c. Uni-Plan: Theorie- und Praxisphasen, Arbeitszeit, Urlaub

   Friedrich studiert dual: alle paar Monate wechselt er zwischen Hochschule
   und Betrieb. Wann was ist, steht im Zeitplan des Fachbereichs Duales
   Studium für den Studienjahrgang 2024 (PDF, Stand 09.02.2023). Die Daten
   daraus stehen hier fest im Code – sie gelten für den ganzen Jahrgang,
   geheim ist daran nichts.

   Daraus entstehen drei Dinge:
   - In den Praxisphasen steht montags bis freitags "Arbeit" im Plan. Diese
     Einträge werden jedes Mal ausgerechnet, nicht gespeichert: ändert sich
     die Arbeitszeit, sind sofort alle richtig, und gelöscht werden muss
     auch nie etwas.
   - Urlaub ist ein eigener ganztägiger Termin mit dem Feld urlaub. An
     Urlaubstagen und Feiertagen fällt die Arbeit weg.
   - Die Übersicht zeigt, was an Phasen und Fristen noch kommt.
   ------------------------------------------------------------------------- */

const UNI_PLAN = {
  titel: "Zeitplan für den Studienjahrgang 2024",
  herkunft: "HWR Berlin, Fachbereich Duales Studium Wirtschaft • Technik",
  stand: "09.02.2023",
  phasen: [
    { halbjahr: 1, art: "praxis",  von: "2024-10-01", bis: "2024-10-20", wochen: 3 },
    { halbjahr: 1, art: "theorie", von: "2024-10-21", bis: "2024-12-22", wochen: 9 },
    { halbjahr: 1, art: "praxis",  von: "2024-12-23", bis: "2025-01-05", wochen: 2 },
    { halbjahr: 1, art: "theorie", von: "2025-01-06", bis: "2025-01-26", wochen: 3 },
    { halbjahr: 1, art: "praxis",  von: "2025-01-27", bis: "2025-04-13", wochen: 11 },
    { halbjahr: 2, art: "theorie", von: "2025-04-14", bis: "2025-07-06", wochen: 12 },
    { halbjahr: 2, art: "praxis",  von: "2025-07-07", bis: "2025-09-28", wochen: 12 },
    { halbjahr: 3, art: "theorie", von: "2025-09-29", bis: "2025-12-21", wochen: 12 },
    { halbjahr: 3, art: "praxis",  von: "2025-12-22", bis: "2026-02-22", wochen: 9 },
    { halbjahr: 4, art: "theorie", von: "2026-02-23", bis: "2026-05-17", wochen: 12 },
    { halbjahr: 4, art: "praxis",  von: "2026-05-18", bis: "2026-08-09", wochen: 12 },
    { halbjahr: 5, art: "theorie", von: "2026-08-10", bis: "2026-11-01", wochen: 12 },
    { halbjahr: 5, art: "praxis",  von: "2026-11-02", bis: "2027-01-31", wochen: 13 },
    { halbjahr: 6, art: "theorie", von: "2027-02-01", bis: "2027-04-25", wochen: 12 },
    { halbjahr: 6, art: "praxis",  von: "2027-04-26", bis: "2027-09-26", wochen: 22 },
  ],
  fristen: [
    { halbjahr: 2, titel: "Abgabe 1. Praxistransferbericht", von: "2025-04-14" },
    { halbjahr: 3, titel: "Abgabe 2. Praxistransferbericht", von: "2025-09-29" },
    { halbjahr: 4, titel: "Abgabe 3. Praxistransferbericht", von: "2026-02-23" },
    { halbjahr: 4, titel: "Vergabe des Themas der Studienarbeit", von: "2026-06-22" },
    { halbjahr: 4, titel: "Abgabe der Studienarbeit", von: "2026-08-17" },
    /* Im PDF steht "11.01.2027 – 31.02.2027". Einen 31. Februar gibt es
       nicht; die Praxisphase, in der die Prüfung liegt, endet am 31.01.
       Gemeint ist also sehr wahrscheinlich der 31.01.2027. */
    { halbjahr: 5, titel: "Mündliche Transferprüfung", von: "2027-01-11", bis: "2027-01-31",
      hinweis: "Im PDF steht als Ende der 31.02.2027 – gemeint ist vermutlich der 31.01." },
    { halbjahr: 6, titel: "Vergabe des Themas der Bachelorarbeit", von: "2027-04-22" },
    { halbjahr: 6, titel: "Abgabe der Bachelorarbeit", von: "2027-07-05" },
    { halbjahr: 6, titel: "Mündliche Bachelorprüfung", von: "2027-09-13", bis: "2027-09-30" },
  ],
  hinweise: [
    "Wiederholungs- bzw. Nachklausuren finden in der Regel in der 2. bis 4. "
      + "Vorlesungswoche der Folgesemester statt.",
    "Änderungen bleiben der Fachleiterin/dem Fachleiter vorbehalten.",
  ],
};

/* Die Einstellungen zur Arbeitszeit. Sie werden zwischen den Geräten
   abgeglichen, als ein Eintrag mit fester Kennung – sonst müsste man sie
   auf dem Handy und am Laptop je einmal einstellen. */
const SPEICHER_UNIPLAN = "stundenplan.uniplan";
const UNIPLAN_KENNUNG = "einstellung-uniplan";
/* Feiertage nach Mecklenburg-Vorpommern: dort liegt der Betrieb, und für
   die Arbeit zählt, wo gearbeitet wird, nicht wo man studiert. */
const UNIPLAN_VORGABE = { arbeit: true, von: "08:00", bis: "16:30", land: "MV", geaendert: 0 };
const FEIERTAG_LAENDER = {
  MV: "Mecklenburg-Vorpommern (mit Frauentag und Reformationstag)",
  BE: "Berlin (mit Frauentag)",
  BB: "Brandenburg (mit Reformationstag)",
};

let uniplan = Object.assign({}, UNIPLAN_VORGABE);

function uniplanGeraderuecken(roh) {
  const e = roh && typeof roh === "object" ? roh : {};
  const uhr = w => (typeof w === "string" && /^\d{2}:\d{2}$/.test(w) ? w : null);
  return {
    // Als Text "ja"/"nein" gespeichert, siehe abgleichSammeln(); alte
    // Stände oder der erste Start liefern true/false oder gar nichts.
    arbeit: e.arbeit === undefined ? UNIPLAN_VORGABE.arbeit : e.arbeit === true || e.arbeit === "ja",
    von: uhr(e.von) || UNIPLAN_VORGABE.von,
    bis: uhr(e.bis) || UNIPLAN_VORGABE.bis,
    land: FEIERTAG_LAENDER[e.land] ? e.land : UNIPLAN_VORGABE.land,
    geaendert: Number(e.geaendert) || 0,
  };
}

function uniplanLaden() {
  try {
    return uniplanGeraderuecken(JSON.parse(localStorage.getItem(SPEICHER_UNIPLAN) || "null"));
  } catch (fehler) {
    return uniplanGeraderuecken(null);
  }
}

/* Die Abendübersicht um 20 Uhr: an oder aus. Wie der Uni-Plan ein
   abgeglichener Eintrag mit fester Kennung, denn verschickt wird sie vom
   Server, und der liest den Raum, nicht ein einzelnes Gerät. Steht nichts
   im Raum, gilt "an" - Friedrich wollte sie ausdrücklich automatisch. */
const ABEND_KENNUNG = "einstellung-abend";
const SPEICHER_ABEND = "stundenplan.abend";
let abend = { an: true, geaendert: 0 };

function abendGeraderuecken(roh) {
  const e = roh && typeof roh === "object" ? roh : {};
  return {
    an: e.an === undefined ? true : e.an === true || e.an === "ja",
    geaendert: Number(e.geaendert) || 0,
  };
}

function abendLaden() {
  try { return abendGeraderuecken(JSON.parse(localStorage.getItem(SPEICHER_ABEND) || "null")); }
  catch (fehler) { return abendGeraderuecken(null); }
}

function abendSetzen(an) {
  abend = { an: Boolean(an), geaendert: Abgleich.jetzt() };
  try { localStorage.setItem(SPEICHER_ABEND, JSON.stringify(abend)); }
  catch (fehler) { /* dann gilt es bis zum Neuladen */ }
  Abgleich.anstossen();
}

/* Das Wochenziel fürs Training. Ebenfalls abgeglichen, damit Handy und
   Rechner dasselbe Ziel zeigen. Vier, weil er im Schnitt so oft geht. */
const WOCHENZIEL_KENNUNG = "einstellung-wochenziel";
const SPEICHER_WOCHENZIEL = "stundenplan.wochenziel";
const WOCHENZIEL_MIN = 1;
const WOCHENZIEL_MAX = 7;
let wochenziel = { ziel: 4, geaendert: 0 };

function wochenzielGeraderuecken(roh) {
  const e = roh && typeof roh === "object" ? roh : {};
  const zahl = Math.round(Number(e.ziel));
  return {
    ziel: zahl >= WOCHENZIEL_MIN && zahl <= WOCHENZIEL_MAX ? zahl : 4,
    geaendert: Number(e.geaendert) || 0,
  };
}

function wochenzielLaden() {
  try { return wochenzielGeraderuecken(JSON.parse(localStorage.getItem(SPEICHER_WOCHENZIEL) || "null")); }
  catch (fehler) { return wochenzielGeraderuecken(null); }
}

function wochenzielSpeichern() {
  try { localStorage.setItem(SPEICHER_WOCHENZIEL, JSON.stringify(wochenziel)); }
  catch (fehler) { /* dann gilt es bis zum Neuladen */ }
}

function wochenzielSetzen(ziel) {
  if (ziel < WOCHENZIEL_MIN || ziel > WOCHENZIEL_MAX) return;
  wochenziel = { ziel, geaendert: Abgleich.jetzt() };
  wochenzielSpeichern();
  Abgleich.anstossen();
}

function uniplanSetzen(felder) {
  uniplan = uniplanGeraderuecken(Object.assign({}, uniplan, felder, { geaendert: Abgleich.jetzt() }));
  // Ende vor Anfang ergäbe Kästchen mit negativer Höhe. Dann lieber die Vorgabe.
  if (uniplan.bis <= uniplan.von) { uniplan.von = UNIPLAN_VORGABE.von; uniplan.bis = UNIPLAN_VORGABE.bis; }
  try { localStorage.setItem(SPEICHER_UNIPLAN, JSON.stringify(uniplan)); }
  catch (fehler) { /* dann gilt es bis zum Neuladen */ }
  Abgleich.anstossen();
}


/* --- Kalenderrechnen -------------------------------------------------- */

/* Tage als Text "2026-11-02" – gerechnet über 12 Uhr mittags, damit die
   Zeitumstellung keinen Tag verschluckt oder doppelt zählt. */
function tagPlus(tag, anzahl) {
  const d = new Date(tag + "T12:00:00");
  d.setDate(d.getDate() + anzahl);
  return tagesSchluessel(d);
}

function tageBis(von, bis) {
  return Math.round((new Date(bis + "T12:00:00") - new Date(von + "T12:00:00")) / 86400000);
}

/* Ostersonntag nach der gregorianischen Osterformel (Meeus/Jones/Butcher).
   Daran hängen Karfreitag, Ostermontag, Himmelfahrt und Pfingstmontag. */
function ostersonntag(jahr) {
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31);
  const tag = ((h + l - 7 * m + 114) % 31) + 1;
  return jahr + "-" + String(monat).padStart(2, "0") + "-" + String(tag).padStart(2, "0");
}

/* Die gesetzlichen Feiertage eines Jahres, die auf einen Werktag fallen
   können: bundesweit, dazu je nach Land der Frauentag (Berlin, und seit
   2023 Mecklenburg-Vorpommern) und der Reformationstag (Brandenburg,
   Mecklenburg-Vorpommern). { "2026-12-25": "1. Weihnachtstag", … } */
const feiertagsSpeicher = {};
function feiertage(jahr, land) {
  const schluessel = jahr + land;
  if (feiertagsSpeicher[schluessel]) return feiertagsSpeicher[schluessel];
  const ostern = ostersonntag(jahr);
  const liste = {
    [jahr + "-01-01"]: "Neujahr",
    [tagPlus(ostern, -2)]: "Karfreitag",
    [tagPlus(ostern, 1)]: "Ostermontag",
    [jahr + "-05-01"]: "Tag der Arbeit",
    [tagPlus(ostern, 39)]: "Christi Himmelfahrt",
    [tagPlus(ostern, 50)]: "Pfingstmontag",
    [jahr + "-10-03"]: "Tag der Deutschen Einheit",
    [jahr + "-12-25"]: "1. Weihnachtstag",
    [jahr + "-12-26"]: "2. Weihnachtstag",
  };
  if (land === "BE" || (land === "MV" && jahr >= 2023)) liste[jahr + "-03-08"] = "Frauentag";
  if (land === "BB" || land === "MV") liste[jahr + "-10-31"] = "Reformationstag";
  feiertagsSpeicher[schluessel] = liste;
  return liste;
}

function feiertagAm(tag, land) {
  return feiertage(Number(tag.slice(0, 4)), land)[tag] || "";
}

function urlaube() {
  return eigeneTermine.filter(t => t.urlaub)
    .map(t => ({ id: t.id, von: t.start.slice(0, 10), bis: (t.ende || t.start).slice(0, 10), titel: t.titel }))
    .sort((a, b) => a.von.localeCompare(b.von));
}

function imUrlaub(tag, liste) {
  return liste.some(u => u.von <= tag && u.bis >= tag);
}

/* Die Phase, in der ein Tag liegt, oder null (vor dem Studium, danach). */
function phaseAm(tag) {
  return UNI_PLAN.phasen.filter(p => p.von <= tag && p.bis >= tag)[0] || null;
}

/* Alle Arbeitstage als Termine in der Form des Stundenplans. Das sind über
   das ganze Studium gut vierhundert – zu viele, um sie bei jedem Zeichnen
   neu zu bauen. Deshalb werden sie aufgehoben, solange sich nichts
   ändert, wovon sie abhängen: Einstellung und Urlaub. */
let arbeitsSpeicher = { schluessel: "", termine: [] };

function arbeitsTermine() {
  if (!uniplan.arbeit) return [];
  const liste = urlaube();
  const schluessel = JSON.stringify([uniplan.von, uniplan.bis, uniplan.land, liste]);
  if (arbeitsSpeicher.schluessel === schluessel) return arbeitsSpeicher.termine;

  const termine = [];
  for (const phase of UNI_PLAN.phasen) {
    if (phase.art !== "praxis") continue;
    for (let tag = phase.von; tag <= phase.bis; tag = tagPlus(tag, 1)) {
      const wochentag = new Date(tag + "T12:00:00").getDay();
      if (wochentag === 0 || wochentag === 6) continue;
      if (feiertagAm(tag, uniplan.land) || imUrlaub(tag, liste)) continue;
      termine.push({
        id: "arbeit-" + tag,
        start: tag + "T" + uniplan.von,
        ende: tag + "T" + uniplan.bis,
        titel: "Arbeit",
        raum: "", dozent: "", anmerkung: "", art: "", gruppe: "",
        arbeit: true,
      });
    }
  }
  arbeitsSpeicher = { schluessel, termine };
  return termine;
}


/* --- Was noch kommt ------------------------------------------------------ */

const PHASEN_NAME = { theorie: "Theorie", praxis: "Praxis" };

/* Alles ab heute in zeitlicher Folge: die laufende Phase, die kommenden,
   die Fristen und dein Urlaub. Vergangenes fällt weg. */
function uniplanAusblick(heute) {
  const aktuell = phaseAm(heute);
  const eintraege = [];
  for (const p of UNI_PLAN.phasen) {
    if (p.von > heute) {
      eintraege.push({ art: p.art, von: p.von, bis: p.bis, titel: PHASEN_NAME[p.art] + "phase",
                       halbjahr: p.halbjahr, wochen: p.wochen });
    }
  }
  for (const f of UNI_PLAN.fristen) {
    if ((f.bis || f.von) >= heute) {
      eintraege.push({ art: "frist", von: f.von, bis: f.bis || "", titel: f.titel, hinweis: f.hinweis || "" });
    }
  }
  for (const u of urlaube()) {
    if (u.bis >= heute) eintraege.push({ art: "urlaub", von: u.von, bis: u.bis, titel: u.titel || "Urlaub", id: u.id });
  }
  eintraege.sort((a, b) => a.von.localeCompare(b.von) || (a.art === "frist" ? 1 : -1));

  let fortschritt = null;
  if (aktuell) {
    const gesamt = tageBis(aktuell.von, aktuell.bis) + 1;
    const vergangen = tageBis(aktuell.von, heute);
    fortschritt = {
      art: aktuell.art,
      halbjahr: aktuell.halbjahr,
      woche: Math.min(aktuell.wochen, Math.floor(vergangen / 7) + 1),
      wochen: aktuell.wochen,
      nochTage: tageBis(heute, aktuell.bis),
      bis: aktuell.bis,
      anteil: Math.max(0, Math.min(1, vergangen / gesamt)),
    };
  }
  return { aktuell: fortschritt, eintraege };
}

function datumMitJahr(tag) {
  const d = new Date(tag + "T12:00:00");
  return datumKurz(d) + d.getFullYear();
}

function inTagen(heute, tag) {
  const n = tageBis(heute, tag);
  if (n <= 0) return "heute";
  if (n === 1) return "morgen";
  if (n < 14) return "in " + n + " Tagen";
  if (n < 70) return "in " + Math.round(n / 7) + " Wochen";
  return "in " + Math.round(n / 30.4) + " Monaten";
}

/* Die Studienphasen in den Einstellungen: oben die laufende Phase mit
   Fortschritt, darunter die nächsten Stationen. Nach dem Studium leer. */
function uniplanAusblickHtml(jetzt) {
  const heute = tagesSchluessel(jetzt);
  const ende = UNI_PLAN.phasen[UNI_PLAN.phasen.length - 1].bis;
  if (heute > ende) return "";
  const a = uniplanAusblick(heute);

  const oben = a.aktuell ? `
    <div class="up-jetzt">
      <span class="up-marke up-marke-${a.aktuell.art}">${PHASEN_NAME[a.aktuell.art]}</span>
      <span class="up-jetzt-text"><strong>Woche ${a.aktuell.woche} von ${a.aktuell.wochen}</strong>
        · ${a.aktuell.halbjahr}. Studienhalbjahr</span>
      <span class="up-jetzt-rest">noch ${a.aktuell.nochTage} ${a.aktuell.nochTage === 1 ? "Tag" : "Tage"}</span>
    </div>
    <div class="up-fortschritt up-fortschritt-${a.aktuell.art}">
      <span style="width:${Math.round(a.aktuell.anteil * 100)}%"></span>
    </div>` : `<p class="start-leer">Das Studium beginnt am ${datumMitJahr(UNI_PLAN.phasen[0].von)}.</p>`;

  const liste = a.eintraege.slice(0, 4).map(e => `
    <div class="up-eintrag up-eintrag-${e.art}">
      <span class="up-punkt"></span>
      <span class="up-eintrag-text">
        <strong>${sicher(e.titel)}</strong>
        <span class="up-leise">${sicher(datumMitJahr(e.von) + (e.bis ? " – " + datumMitJahr(e.bis) : ""))}${
          e.wochen ? " · " + e.wochen + " Wochen" : ""}</span>
      </span>
      <span class="up-wann">${sicher(inTagen(heute, e.von))}</span>
    </div>`).join("");

  return `<div class="up-kasten">${oben}${liste ? `<div class="up-liste">${liste}</div>` : ""}</div>`;
}


/* --- Das Fenster "Uni-Plan" ------------------------------------------- */

function uniplanFensterZeigen() {
  uniplanFensterZeichnen();
  const fenster = document.getElementById("uniplanHintergrund");
  if (fenster) fenster.hidden = false;
}

function uniplanFensterZeichnen(meldung) {
  const bereich = document.getElementById("uniplanInhalt");
  if (!bereich) return;
  const heute = tagesSchluessel(new Date());
  const liste = urlaube();
  const kommend = liste.filter(u => u.bis >= heute);
  const vorbei = liste.length - kommend.length;

  /* Halbjahre, die ganz vorbei sind, stehen eingeklappt unten. Oben soll
     stehen, was gilt und was kommt. */
  const zeilen = [];
  const frueher = [];
  for (let hj = 1; hj <= 6; hj++) {
    const letzterTag = UNI_PLAN.phasen.filter(p => p.halbjahr === hj).slice(-1)[0].bis;
    const ziel = letzterTag < heute ? frueher : zeilen;
    const eintraege = UNI_PLAN.phasen.filter(p => p.halbjahr === hj)
      .map(p => ({ sort: p.von, html: `
        <tr class="${p.bis < heute ? "up-vorbei" : ""}${p.von <= heute && p.bis >= heute ? " up-jetzt-zeile" : ""}">
          <td>${datumMitJahr(p.von)} – ${datumMitJahr(p.bis)}</td>
          <td><span class="up-marke up-marke-${p.art}">${PHASEN_NAME[p.art]}</span>${
            p.von <= heute && p.bis >= heute ? ` <span class="heute-marke">jetzt</span>` : ""}</td>
          <td class="up-zahl">${p.wochen} Wo.</td>
        </tr>` }))
      .concat(UNI_PLAN.fristen.filter(f => f.halbjahr === hj).map(f => ({ sort: f.von, html: `
        <tr class="up-frist-zeile${(f.bis || f.von) < heute ? " up-vorbei" : ""}">
          <td>${datumMitJahr(f.von)}${f.bis ? " – " + datumMitJahr(f.bis) : ""}</td>
          <td colspan="2"><em>${sicher(f.titel)}</em>${f.hinweis
            ? `<span class="up-leise up-block">${sicher(f.hinweis)}</span>` : ""}</td>
        </tr>` })))
      .sort((a, b) => a.sort.localeCompare(b.sort));
    ziel.push(`<tr class="up-halbjahr"><th colspan="3">${hj}. Studienhalbjahr</th></tr>`
              + eintraege.map(e => e.html).join(""));
  }

  bereich.innerHTML = `
    <p class="filter-hinweis">${sicher(UNI_PLAN.titel)}<br>${sicher(UNI_PLAN.herkunft)} · Stand ${sicher(UNI_PLAN.stand)}</p>
    ${meldung ? `<p class="geraete-meldung">${sicher(meldung)}</p>` : ""}

    <h3 class="melden-titel">Arbeit in den Praxisphasen</h3>
    <label class="form-haken">
      <input type="checkbox" id="uniplanArbeit" ${uniplan.arbeit ? "checked" : ""}>
      <span>Im Kalender eintragen, Montag bis Freitag</span>
    </label>
    <div class="form-zeiten">
      <label class="form-feld"><span>Von</span>
        <input type="time" id="uniplanVon" value="${sicher(uniplan.von)}" step="300"></label>
      <label class="form-feld"><span>Bis</span>
        <input type="time" id="uniplanBis" value="${sicher(uniplan.bis)}" step="300"></label>
    </div>
    <label class="form-feld"><span>Feiertage nach</span>
      <select id="uniplanLand">
        ${Object.keys(FEIERTAG_LAENDER).map(k => `<option value="${k}"${
          uniplan.land === k ? " selected" : ""}>${sicher(FEIERTAG_LAENDER[k])}</option>`).join("")}
      </select></label>

    <h3 class="melden-titel up-abstand">Urlaub</h3>
    ${kommend.length ? kommend.map(u => `
      <div class="up-urlaub">
        <span><strong>${sicher(u.titel || "Urlaub")}</strong>
          <span class="up-leise up-block">${datumMitJahr(u.von)}${u.bis !== u.von ? " – " + datumMitJahr(u.bis) : ""}
            · ${urlaubsTage(u)} ${urlaubsTage(u) === 1 ? "Arbeitstag" : "Arbeitstage"}</span></span>
        <button type="button" class="knopf-schlicht start-klein knopf-gefahr" data-urlaub-weg="${sicher(u.id)}">Löschen</button>
      </div>`).join("") : `<p class="filter-hinweis">Kein Urlaub eingetragen.</p>`}
    ${vorbei ? `<p class="filter-hinweis">${vorbei} vergangene${vorbei === 1 ? "r" : ""} Urlaub${vorbei === 1 ? "" : "e"} ausgeblendet.</p>` : ""}
    <div class="up-urlaub-neu">
      <label class="form-feld"><span>Von</span><input type="date" id="urlaubVon"></label>
      <label class="form-feld"><span>Bis</span><input type="date" id="urlaubBis"></label>
      <button type="button" class="knopf-schlicht knopf-betont" id="urlaubNeu">+ Urlaub eintragen</button>
    </div>

    <h3 class="melden-titel up-abstand">Zeitplan</h3>
    <table class="up-tabelle">${zeilen.join("")}</table>
    ${frueher.length ? `<details class="up-frueher"><summary>Vergangene Halbjahre (${frueher.length})</summary>
      <table class="up-tabelle">${frueher.join("")}</table></details>` : ""}
    ${UNI_PLAN.hinweise.map(t => `<p class="filter-hinweis">${sicher(t)}</p>`).join("")}`;
}

/* Wie viele Arbeitstage ein Urlaub kostet: Werktage in Praxisphasen, ohne
   Feiertage. Ein Urlaub in der Theoriephase kostet keinen. */
function urlaubsTage(u) {
  let anzahl = 0;
  for (let tag = u.von; tag <= u.bis; tag = tagPlus(tag, 1)) {
    const phase = phaseAm(tag);
    const wt = new Date(tag + "T12:00:00").getDay();
    if (phase && phase.art === "praxis" && wt !== 0 && wt !== 6 && !feiertagAm(tag, uniplan.land)) anzahl++;
  }
  return anzahl;
}

function urlaubEintragen(von, bis) {
  if (!von) return "Bitte einen ersten Urlaubstag wählen.";
  const ende = bis && bis >= von ? bis : von;
  terminSetzen(neueTerminKennung(), {
    titel: "Urlaub",
    start: von + "T00:00",
    ende: ende + "T23:59",
    ganztags: true,
    urlaub: true,
  });
  return "";
}

function uniplanVerbinden() {
  const fenster = document.getElementById("uniplanHintergrund");
  const inhalt = document.getElementById("uniplanInhalt");
  if (!fenster || !inhalt) return;

  document.getElementById("uniplanSchliessen").addEventListener("click", () => {
    fenster.hidden = true;
    uniplanBereichZeichnen();
  });
  fenster.addEventListener("click", ereignis => {
    if (ereignis.target === fenster) { fenster.hidden = true; uniplanBereichZeichnen(); }
  });

  inhalt.addEventListener("change", ereignis => {
    const id = ereignis.target && ereignis.target.id;
    if (id === "uniplanArbeit") uniplanSetzen({ arbeit: ereignis.target.checked });
    else if (id === "uniplanVon") uniplanSetzen({ von: ereignis.target.value });
    else if (id === "uniplanBis") uniplanSetzen({ bis: ereignis.target.value });
    else if (id === "uniplanLand") uniplanSetzen({ land: ereignis.target.value });
    else return;
    allesZeichnen();
  });

  inhalt.addEventListener("click", ereignis => {
    const ziel = ereignis.target;
    if (!ziel) return;
    if (ziel.id === "urlaubNeu") {
      const fehler = urlaubEintragen(document.getElementById("urlaubVon").value,
                                     document.getElementById("urlaubBis").value);
      allesZeichnen();
      uniplanFensterZeichnen(fehler || "Urlaub eingetragen.");
      return;
    }
    const weg = ziel.getAttribute && ziel.getAttribute("data-urlaub-weg");
    if (weg) {
      terminSetzen(weg, { titel: "" });
      allesZeichnen();
      uniplanFensterZeichnen("Urlaub gelöscht.");
    }
  });

  document.getElementById("uniplanBereich").addEventListener("click", ereignis => {
    if (ereignis.target && ereignis.target.id === "uniplanOeffnen") uniplanFensterZeigen();
  });
}

/* Der Abschnitt in den Einstellungen. */
function uniplanBereichZeichnen() {
  const bereich = document.getElementById("uniplanBereich");
  if (!bereich) return;
  const ausblick = uniplanAusblickHtml(new Date());
  bereich.innerHTML = `
    <h3 class="melden-titel">Studienphasen</h3>
    ${ausblick || `<p class="filter-hinweis">Das Studium ist abgeschlossen.</p>`}
    <p class="filter-hinweis">Arbeit im Kalender: ${uniplan.arbeit ? uniplan.von + "–" + uniplan.bis + " Uhr, Mo–Fr in den Praxisphasen" : "aus"}.</p>
    <button type="button" class="knopf-schlicht" id="uniplanOeffnen">Zeitplan, Arbeitszeit und Urlaub</button>`;
}


/* -------------------------------------------------------------------------
   5b. Der Bereich "Notizen"

   Das Notizbuch. Eine Liste von Notizen, ein Fenster zum Schreiben, ein
   Fenster zum Verknüpfen – mehr ist es nicht.

   Die Verknüpfungen sind der eigentliche Grund für diesen Bereich. Eine
   Notiz für sich ist ein Zettel in einer Schublade; eine Notiz, die weiß,
   zu welchem Modul sie gehört, steht später von selbst dort, wo man sie
   sucht: im Fenster des Termins.
   ------------------------------------------------------------------------- */

/* Ob der Bereich "ausgeblendet" gerade offen ist. Absichtlich nicht
   gespeichert: nach dem Neuladen ist er wieder zu. */
let zettelVersteckteZeigen = false;

const AUGE_ZU_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.5 10.5 0 0 1 12 5c5.5 0
  9 5.5 9.5 7a13 13 0 0 1-2.6 3.6M6.3 6.4C3.9 8 2.7 10.6 2.5 12c.5 1.5 4 7 9.5 7a9.6 9.6 0 0 0 4.6-1.2"/><path
  d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`;
const AUGE_AUF_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12c.5-1.5 4-7 9.5-7s9 5.5 9.5 7c-.5 1.5-4 7-9.5 7s-9-5.5-9.5-7z"/><circle
  cx="12" cy="12" r="3"/></svg>`;

/* Die Stecknadel für "angeheftet", einmal als Text, damit Karte und Knopf
   dasselbe Zeichen benutzen. */
const NADEL_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.6"
  stroke-linejoin="round" stroke-linecap="round"><path d="M9 3.5h6l-1 6.5 3.2 3v1.3H6.8V13L10 10z"/><path
  d="M12 14.3v6.2" fill="none"/></svg>`;

function zettelZeichnen() {
  const bereich = document.getElementById("zettelListe");
  if (!bereich) return;

  // Der Einkaufszettel steht oben im selben Bereich.
  einkaufZeichnen();
  const einkaufKarte = document.getElementById("einkaufKarte");
  if (einkaufKarte) einkaufKarte.hidden = Boolean(zettelFilter);

  /* Während eine Notiz gezogen wird, nicht neu zeichnen. Käme mittendrin
     ein Abgleich, ersetzte er die Karte unter dem Finger durch eine neue,
     und das Ziehen liefe ins Leere. Nach dem Loslassen wird ohnehin neu
     gezeichnet. */
  if (zettelZieht) return;

  const unterzeile = document.getElementById("zettelUnterzeile");
  if (unterzeile) {
    const sichtbar = zettel.filter(z => !z.ausgeblendet);
    const angeheftet = sichtbar.filter(z => z.angeheftet).length;
    unterzeile.textContent = sichtbar.length + (sichtbar.length === 1 ? " Notiz" : " Notizen")
      + (angeheftet ? " · " + angeheftet + " angeheftet" : "");
  }

  let gefunden = zettelGefunden(zettelSuche);
  if (zettelFilter) {
    gefunden = gefunden.filter(z => z.verweise.indexOf(zettelFilter) >= 0);
  }
  let liste = gefunden.filter(z => !z.ausgeblendet);
  const versteckt = gefunden.filter(z => z.ausgeblendet);

  /* Ganz unten, klein: die ausgeblendeten. Zugeklappt, bis man sie
     ausdrücklich aufklappt - und nach jedem Neuladen wieder zu. */
  const verstecktBereich = !versteckt.length ? "" : `
    <button type="button" class="zettel-versteckt-knopf" id="zettelVersteckteUmschalten"
            aria-expanded="${zettelVersteckteZeigen ? "true" : "false"}">
      ${AUGE_ZU_SVG} ${versteckt.length} ausgeblendet · ${zettelVersteckteZeigen ? "verbergen" : "zeigen"}
    </button>`;

  /* Der Filterbalken erscheint nur, wenn gefiltert wird – sonst nähme er
     Platz weg und sagte nichts. Der Knopf daneben hebt ihn wieder auf; ohne
     ihn käme man aus einer Modulansicht nicht mehr heraus, ohne den Reiter
     neu anzutippen. */
  const filterBalken = !zettelFilter ? "" : (function () {
    const beschreibung = verweisBeschreiben(zettelFilter);
    return `
      <div class="zettel-filter">
        <span>${beschreibung.symbol} Notizen zu
              <strong>${sicher(beschreibung.titel)}</strong></span>
        <button type="button" class="knopf-schlicht" id="zettelFilterWeg">
          Alle Notizen
        </button>
      </div>`;
  })();

  if (liste.length === 0 && !versteckt.length) {
    bereich.innerHTML = filterBalken + `<p class="leer-text">${
      zettelSuche || zettelFilter
        ? "Dazu gibt es noch keine Notiz."
        : "Keine Notizen."
    }</p>`;
    return;
  }

  /* Verschieben geht nur in der ganzen Liste. Beim Suchen oder Filtern
     fehlen Notizen dazwischen – wohin eine gezogene Notiz dann gehörte,
     wäre Raten. */
  const ziehbar = !String(zettelSuche || "").trim() && !zettelFilter;

  const karte = z => {
    const vorschau = zettelVorschau(z);
    const marken = z.verweise.map(verweisBeschreiben);
    return `
      <div class="zettel-karte${z.wichtig ? " zettel-karte-wichtig" : ""}${
             z.angeheftet && !z.ausgeblendet ? " zettel-karte-angeheftet" : ""}${
             z.ausgeblendet ? " zettel-karte-versteckt" : ""}"
           data-zettel-oeffnen="${sicher(z.id)}"${ziehbar && !z.ausgeblendet ? ` data-ziehbar="1"` : ""}
           role="button" tabindex="0">
        <div class="zettel-karte-kopf">
          <span class="zettel-karte-titel">${
            z.wichtig ? "★ " : ""}${sicher(zettelTitel(z))}</span>
          <span class="zettel-karte-zeit">${sicher(zettelDatum(z))}</span>
          <button type="button" class="zettel-nadel zettel-auge"
                  data-zettel-ausblenden="${sicher(z.id)}"
                  aria-label="${z.ausgeblendet ? "Wieder einblenden" : "Ausblenden"}"
                  title="${z.ausgeblendet ? "Wieder einblenden" : "Ausblenden"}">${
                    z.ausgeblendet ? AUGE_AUF_SVG : AUGE_ZU_SVG}</button>
          ${z.ausgeblendet ? "" : `<button type="button" class="zettel-nadel${z.angeheftet ? " zettel-nadel-an" : ""}"
                  data-zettel-anheften="${sicher(z.id)}"
                  aria-pressed="${z.angeheftet ? "true" : "false"}"
                  aria-label="${z.angeheftet ? "Nicht mehr anheften" : "Anheften"}"
                  title="${z.angeheftet ? "Nicht mehr anheften" : "Anheften"}">${NADEL_SVG}</button>`}
        </div>
        ${vorschau
          ? `<div class="zettel-karte-vorschau">${sicher(vorschau)}</div>`
          : ""}
        ${marken.length === 0 ? "" : `
          <div class="zettel-karte-marken">
            ${marken.map(m => `<span class="zettel-marke${
              m.fehlt ? " zettel-marke-fehlt" : ""}">${m.symbol} ${
              sicher(m.titel)}</span>`).join("")}
          </div>`}
      </div>`;
  };

  const oben = liste.filter(z => z.angeheftet);
  const rest = liste.filter(z => !z.angeheftet);
  bereich.innerHTML = filterBalken
    + (oben.length ? `
        <div class="zettel-abschnitt">${NADEL_SVG} Angeheftet</div>
        <div class="zettel-gruppe" data-zettel-gruppe="oben">${oben.map(karte).join("")}</div>` : "")
    + (rest.length ? `
        ${oben.length ? `<div class="zettel-abschnitt">Notizen</div>` : ""}
        <div class="zettel-gruppe" data-zettel-gruppe="rest">${rest.map(karte).join("")}</div>` : "")
    + (!liste.length ? `<p class="leer-text">${zettelSuche || zettelFilter
        ? "Dazu gibt es keine sichtbare Notiz." : "Alle Notizen sind ausgeblendet."}</p>` : "")
    + verstecktBereich
    + (versteckt.length && zettelVersteckteZeigen
        ? `<div class="zettel-gruppe zettel-gruppe-versteckt">${versteckt.map(karte).join("")}</div>` : "")
    ;
}

/* Eingeklappt oder offen. Gilt nur für dieses Gerät: am Laptop darf der
   Zettel offen stehen, während er auf dem Handy zu ist. */
const SPEICHER_EINKAUF_ZU = "stundenplan.einkaufZu";

function einkaufIstZu() {
  try { return localStorage.getItem(SPEICHER_EINKAUF_ZU) === "ja"; } catch (fehler) { return false; }
}

function einkaufKlappen(zu) {
  const karte = document.getElementById("einkaufKarte");
  const klappe = document.getElementById("einkaufKlappe");
  if (!karte || !klappe) return;
  karte.classList.toggle("einkauf-zu", zu);
  klappe.setAttribute("aria-expanded", zu ? "false" : "true");
  klappe.setAttribute("aria-label", zu ? "Einkaufszettel aufklappen" : "Einkaufszettel einklappen");
  try { localStorage.setItem(SPEICHER_EINKAUF_ZU, zu ? "ja" : "nein"); } catch (fehler) { /* dann bis zum Neuladen */ }
}

/* Der Einkaufszettel. Gezeichnet wird nur die Liste darunter, nie das
   Eingabefeld – siehe index.html. */
function einkaufZeichnen() {
  const liste = document.getElementById("einkaufListe");
  if (!liste) return;
  const { offen, gekauft } = einkaufSortiert();

  const unterzeile = document.getElementById("einkaufUnterzeile");
  if (unterzeile) {
    unterzeile.textContent = offen.length + " offen"
      + (gekauft.length ? " · " + gekauft.length + " gekauft" : "");
  }

  const zeile = p => `
    <div class="einkauf-posten${p.erledigt ? " einkauf-gekauft" : ""}">
      <button type="button" class="todo-haken" data-einkauf-haken="${sicher(p.id)}"
              aria-label="${p.erledigt ? "Wieder auf die Liste" : "Gekauft"}">${p.erledigt ? "✓" : ""}</button>
      <span class="einkauf-text">${sicher(p.text)}</span>
      <button type="button" class="einkauf-weg" data-einkauf-weg="${sicher(p.id)}"
              aria-label="Entfernen" title="Entfernen">×</button>
    </div>`;

  liste.innerHTML =
    (offen.length ? offen.map(zeile).join("")
      : `<p class="start-leer">${gekauft.length ? "Alles gekauft." : "Noch nichts auf der Liste."}</p>`)
    + (gekauft.length ? `
        <div class="einkauf-gekauft-kopf">
          <span>Gekauft (${gekauft.length})</span>
          <button type="button" class="knopf-schlicht start-klein" id="einkaufGekaufteWeg">Gekaufte entfernen</button>
        </div>
        ${gekauft.map(zeile).join("")}` : "");
}

/* Die Erinnerungen im To-do-Reiter. Gezeichnet wird nur die Liste und die
   Unterzeile, nie das Formular - siehe index.html. */
function erinnerungenZeichnen() {
  const liste = document.getElementById("erinnerungListe");
  if (!liste || typeof ErinnerungVorkommen === "undefined") return;
  const jetzt = new Date();
  const { kommend, vorbei } = erinnerungenSortiert(jetzt);

  const unterzeile = document.getElementById("erinnerungUnterzeile");
  if (unterzeile) {
    unterzeile.textContent = kommend.length
      ? "nächste " + erinnerungWannText(kommend[0].naechstes, jetzt) : "";
  }

  const zeile = (e, naechstes) => `
    <div class="erinnerung-posten${naechstes ? "" : " erinnerung-vorbei"}">
      <span class="erinnerung-glocke" aria-hidden="true">${e.wiederholung ? "↻" : "🔔"}</span>
      <span class="erinnerung-text">
        <span>${sicher(e.text)}</span>
        <span class="erinnerung-wann">${naechstes
          ? sicher(erinnerungWannText(naechstes, jetzt))
            + (e.wiederholung ? " · " + sicher(ErinnerungVorkommen.regelText(e.wiederholung)) : "")
          : "war " + sicher(zeitpunktLesbar(e.anker))}</span>
      </span>
      <button type="button" class="einkauf-weg" data-erinnerung-weg="${sicher(e.id)}"
              aria-label="Erinnerung löschen" title="Löschen">×</button>
    </div>`;

  liste.innerHTML =
    (kommend.length ? kommend.map(k => zeile(k.erinnerung, k.naechstes)).join("")
      : `<p class="start-leer">Keine Erinnerungen geplant.</p>`)
    + (vorbei.length ? `
        <div class="einkauf-gekauft-kopf">
          <span>Vorbei (${vorbei.length})</span>
          <button type="button" class="knopf-schlicht start-klein" id="erinnerungVorbeiWeg">Vorbei entfernen</button>
        </div>
        ${vorbei.slice(0, 5).map(e => zeile(e, "")).join("")}` : "");
}

/* Formular auf- oder zuklappen. Beim Aufklappen steht schon "in 1 Std."
   drin, damit ein kurzer Text und "Erinnern" reichen. */
function erinnerungFormZeigen(an) {
  const form = document.getElementById("erinnerungForm");
  const knopf = document.getElementById("erinnerungNeu");
  if (!form || !knopf) return;
  form.hidden = !an;
  knopf.setAttribute("aria-expanded", an ? "true" : "false");
  knopf.textContent = an ? "Schließen" : "+ Erinnerung";
  document.getElementById("erinnerungMeldung").textContent = "";
  if (an) {
    document.getElementById("erinnerungZeit").value = erinnerungSchnellZeit("1std");
    document.getElementById("erinnerungWiederholung").value = "";
    erinnerungSchnellMarkieren();
    document.getElementById("erinnerungText").focus();
  }
}

/* Die Schnellwahl-Kapsel, deren Zeit gerade im Feld steht, leuchtet. */
function erinnerungSchnellMarkieren() {
  const wert = document.getElementById("erinnerungZeit").value;
  document.querySelectorAll("#erinnerungSchnell [data-schnell]").forEach(knopf => {
    knopf.classList.toggle("ist-gewaehlt", erinnerungSchnellZeit(knopf.getAttribute("data-schnell")) === wert);
  });
}

function erinnerungenVerbinden() {
  const form = document.getElementById("erinnerungForm");
  if (!form || typeof ErinnerungVorkommen === "undefined") return;

  document.getElementById("erinnerungSchnell").innerHTML = ERINNERUNG_SCHNELL.map(([art, name]) =>
    `<button type="button" class="erinnerung-kapsel" data-schnell="${art}">${sicher(name)}</button>`).join("");
  document.getElementById("erinnerungWiederholung").innerHTML = ErinnerungVorkommen.WIEDERHOLUNGEN
    .map(([wert, name]) => `<option value="${wert}">${sicher(name)}</option>`).join("");

  document.getElementById("erinnerungNeu").addEventListener("click", () => erinnerungFormZeigen(form.hidden));
  document.getElementById("erinnerungAbbrechen").addEventListener("click", () => erinnerungFormZeigen(false));

  document.getElementById("erinnerungSchnell").addEventListener("click", ereignis => {
    const knopf = ereignis.target.closest ? ereignis.target.closest("[data-schnell]") : null;
    if (!knopf) return;
    document.getElementById("erinnerungZeit").value = erinnerungSchnellZeit(knopf.getAttribute("data-schnell"));
    erinnerungSchnellMarkieren();
  });
  document.getElementById("erinnerungZeit").addEventListener("input", erinnerungSchnellMarkieren);

  form.addEventListener("submit", ereignis => {
    ereignis.preventDefault();
    const feld = document.getElementById("erinnerungText");
    const fehler = erinnerungHinzufuegen(feld.value, document.getElementById("erinnerungZeit").value,
                                         document.getElementById("erinnerungWiederholung").value);
    if (fehler) { document.getElementById("erinnerungMeldung").textContent = fehler; return; }
    feld.value = "";
    erinnerungFormZeigen(false);
    erinnerungenZeichnen();
    einblenden(document.getElementById("erinnerungListe"));
  });

  document.getElementById("erinnerungListe").addEventListener("click", ereignis => {
    const ziel = ereignis.target.closest ? ereignis.target.closest("[data-erinnerung-weg],#erinnerungVorbeiWeg") : null;
    if (!ziel) return;
    const weg = ziel.getAttribute("data-erinnerung-weg");
    if (weg) erinnerungEntfernen([weg]);
    else erinnerungEntfernen(erinnerungenSortiert().vorbei.map(e => e.id));
    erinnerungenZeichnen();
  });

  /* Eine Erinnerung kann während der offenen Seite vorbei sein. Einmal pro
     Minute nachzeichnen, damit "heute 18:00" nicht um 19 Uhr noch dasteht. */
  setInterval(() => { if (seite === "todos" && form.hidden) erinnerungenZeichnen(); }, 60000);
}

/* --- Notizen verschieben: gedrückt halten, dann ziehen ------------------

   Wie auf dem iPhone: kurz auf der Notiz liegen bleiben, bis sie sich
   hebt, dann nach oben oder unten ziehen. Bewegt sich der Finger vorher,
   ist es kein Halten, sondern Scrollen – dann passiert nichts.

   Die Karte springt beim Ziehen von Platz zu Platz, sobald der Finger die
   Mitte der Nachbarkarte überquert. Losgelassen, wird die neue Folge
   gespeichert und abgeglichen. */
const ZIEHEN_NACH_MS = 450;
let zettelZieht = false;
let zettelKlickSperre = false;

function zettelZiehenVerbinden(liste) {
  let halten = null;
  let karte = null;
  let start = null;

  function haltenAbbrechen() {
    if (halten) { clearTimeout(halten); halten = null; }
  }

  liste.addEventListener("pointerdown", ereignis => {
    if (ereignis.pointerType === "mouse" && ereignis.button !== 0) return;
    const ziel = ereignis.target && ereignis.target.closest
      ? ereignis.target.closest(".zettel-karte[data-ziehbar]") : null;
    if (!ziel || ereignis.target.closest("button")) return;
    start = { x: ereignis.clientX, y: ereignis.clientY };
    haltenAbbrechen();
    halten = setTimeout(() => {
      halten = null;
      karte = ziel;
      zettelZieht = true;
      karte.classList.add("zettel-zieht");
      liste.classList.add("zettel-liste-zieht");
      if (navigator.vibrate) navigator.vibrate(12);
    }, ZIEHEN_NACH_MS);
  });

  /* Am Dokument und nicht an der Liste: die Karte wandert beim Ziehen im
     Seitenaufbau, und mit ihr ginge eine Zuordnung an ein einzelnes
     Element verloren. Das Dokument bleibt immer dasselbe. */
  document.addEventListener("pointermove", ereignis => {
    if (!karte) {
      if (halten && start
          && Math.hypot(ereignis.clientX - start.x, ereignis.clientY - start.y) > 8) {
        haltenAbbrechen();
      }
      return;
    }
    ereignis.preventDefault();
    const y = ereignis.clientY;
    // Am Rand des Bildschirms mitscrollen, sonst käme man nie weiter als
    // bis zur letzten sichtbaren Notiz.
    if (y < 70) window.scrollBy(0, -12);
    else if (y > window.innerHeight - 70) window.scrollBy(0, 12);

    const gruppe = karte.parentElement;
    let davor = null;
    for (const andere of gruppe.children) {
      if (andere === karte || !andere.classList.contains("zettel-karte")) continue;
      const r = andere.getBoundingClientRect();
      if (y < r.top + r.height / 2) { davor = andere; break; }
    }
    if (davor) {
      if (karte.nextElementSibling !== davor) gruppe.insertBefore(karte, davor);
    } else if (gruppe.lastElementChild !== karte) {
      gruppe.appendChild(karte);
    }
  });

  function beenden() {
    haltenAbbrechen();
    if (!karte) return;
    const gruppe = karte.parentElement;
    karte.classList.remove("zettel-zieht");
    liste.classList.remove("zettel-liste-zieht");
    const kennungen = [...gruppe.querySelectorAll(".zettel-karte")]
      .map(k => k.getAttribute("data-zettel-oeffnen"));
    karte = null;
    zettelZieht = false;
    // Nach dem Loslassen kommt oft noch ein Klick hinterher. Der soll die
    // Notiz nicht öffnen – man wollte sie ja verschieben.
    zettelKlickSperre = true;
    setTimeout(() => { zettelKlickSperre = false; }, 400);
    zettelReihenfolgeSetzen(kennungen);
    zettelZeichnen();
    startZeichnen();
  }
  document.addEventListener("pointerup", beenden);
  document.addEventListener("pointercancel", beenden);

  /* Auf dem iPhone würde die Seite beim Ziehen scrollen und das Ziehen
     abbrechen. Das hier hält sie still, aber nur während gezogen wird –
     sonst scrollt die Liste ganz normal. */
  liste.addEventListener("touchmove", ereignis => {
    if (karte) ereignis.preventDefault();
  }, { passive: false });
  // Langes Drücken öffnet sonst das Menü "Kopieren, Teilen …".
  liste.addEventListener("contextmenu", ereignis => {
    if (ereignis.target.closest && ereignis.target.closest(".zettel-karte[data-ziehbar]")) {
      ereignis.preventDefault();
    }
  });
}

/* Wann zuletzt angefasst, kurz. Heute steht die Uhrzeit, sonst das Datum –
   dieselbe Regel wie in der Nachrichten-App, und sie stimmt mit dem
   überein, wonach man sucht: "das war doch heute Vormittag". */
function zettelDatum(z) {
  const wann = Number(z && z.geaendert) || 0;
  if (!wann) return "";
  const zeitpunkt = new Date(wann);
  if (tagesSchluessel(zeitpunkt) === tagesSchluessel(new Date())) {
    return uhrzeit(zeitpunkt.toISOString().slice(0, 16));
  }
  return String(zeitpunkt.getDate()).padStart(2, "0") + "."
       + String(zeitpunkt.getMonth() + 1).padStart(2, "0") + ".";
}

/* Setzt den Filter und wechselt in den Notizbereich.

   Von hier aus führen alle Wege, die "zeig mir die Notizen dazu" heißen:
   das Terminfenster, eine Modulmarke in einer Notiz, der Fächerfilter. */
function zettelFilterSetzen(verweis) {
  zettelFilter = verweis || "";
  zettelSuche = "";
  const suchfeld = document.getElementById("zettelSuchfeld");
  if (suchfeld) suchfeld.value = "";
  seiteSetzen("zettel");
}


/* --- Das Fenster zum Schreiben ----------------------------------------- */

/* Beim Tippen steht der Text im Textfeld, nicht in einer Variablen. Sobald
   das Fenster aber neu gezeichnet wird – weil eine Verknüpfung dazukommt
   oder wegfällt –, ist das Textfeld weg und mit ihm der Text. Deshalb wird
   er vorher hier hineingerettet. */
let offeneVerweise = [];
let offenerZettelText = "";
let offenerZettelWichtig = false;
let offenerZettelAngeheftet = false;
let offenerZettelAusgeblendet = false;

function zettelWerteLesen() {
  const kopf = document.getElementById("zettelTitel");
  const feld = document.getElementById("zettelFeld");
  const haken = document.getElementById("zettelWichtig");
  // Beide Felder ergeben zusammen wieder einen Text - siehe zettelTeile().
  if (kopf || feld) {
    offenerZettelText = zettelZusammensetzen(
      kopf ? kopf.value : "", feld ? feld.value : "");
  }
  if (haken) offenerZettelWichtig = Boolean(haken.checked);
  const nadel = document.getElementById("zettelAngeheftet");
  if (nadel) offenerZettelAngeheftet = Boolean(nadel.checked);
  const auge = document.getElementById("zettelAusgeblendet");
  if (auge) offenerZettelAusgeblendet = Boolean(auge.checked);
}

/* Öffnet eine Notiz. Ohne Kennung entsteht eine neue; vorgabe ist eine
   Liste von Verweisen, die sie gleich mitbekommt – so kann das
   Terminfenster eine Notiz anlegen, die schon verknüpft ist. */
function zettelFensterZeigen(kennung, vorgabe) {
  const vorhandener = kennung ? zettelZuKennung(kennung) : null;

  offenerZettel = kennung || neueZettelKennung();
  offenerZettelText = vorhandener ? vorhandener.text : "";
  offenerZettelWichtig = vorhandener ? Boolean(vorhandener.wichtig) : false;
  offenerZettelAngeheftet = vorhandener ? Boolean(vorhandener.angeheftet) : false;
  offenerZettelAusgeblendet = vorhandener ? Boolean(vorhandener.ausgeblendet) : false;
  offeneVerweise = verweiseSaeubern(
    vorhandener ? vorhandener.verweise : (vorgabe || []));

  zettelFensterZeichnen();

  const fenster = document.getElementById("zettelHintergrund");
  if (fenster) fenster.hidden = false;

  /* Bei einer neuen Notiz gleich ins Textfeld springen. Bei einer
     vorhandenen nicht: dort will man meistens erst lesen, und die
     Bildschirmtastatur würde die halbe Notiz verdecken. */
  if (!vorhandener) {
    const kopf = document.getElementById("zettelTitel");
    if (kopf && kopf.focus) kopf.focus();
  }
}

function zettelFensterZeichnen() {
  const inhalt = document.getElementById("zettelInhalt");
  if (!inhalt) return;

  const vorhandener = zettelZuKennung(offenerZettel);
  const rueckverweise = zettelRueckverweise(offenerZettel);

  const titel = document.getElementById("zettelFensterTitel");
  if (titel) titel.textContent = vorhandener ? "Notiz" : "Neue Notiz";

  const teile = zettelTeile(offenerZettelText);

  inhalt.innerHTML = `
    <div class="zettel-blatt">
      <input type="text" id="zettelTitel" class="zettel-titel" maxlength="120" autocomplete="off"
             aria-label="Überschrift" value="${sicher(teile.titel)}">
      <textarea id="zettelFeld" class="zettel-feld" rows="9" aria-label="Text"
                >${sicher(teile.rest)}</textarea>
    </div>

    <div class="zettel-haken-reihe">
      <label class="form-haken">
        <input type="checkbox" id="zettelAngeheftet"${offenerZettelAngeheftet ? " checked" : ""}>
        <span>📌 Anheften</span>
      </label>
      <label class="form-haken">
        <input type="checkbox" id="zettelWichtig"${offenerZettelWichtig ? " checked" : ""}>
        <span>★ Wichtig</span>
      </label>
      <label class="form-haken">
        <input type="checkbox" id="zettelAusgeblendet"${offenerZettelAusgeblendet ? " checked" : ""}>
        <span>Ausblenden</span>
      </label>
    </div>

    <div class="zettel-verweise-kopf">Verknüpft mit</div>
    <div class="zettel-marken zettel-marken-gross">
      ${offeneVerweise.map(verweis => {
        const m = verweisBeschreiben(verweis);
        return `
          <span class="zettel-marke${m.fehlt ? " zettel-marke-fehlt" : ""}">
            <button type="button" class="zettel-marke-text"
                    data-verweis-oeffnen="${sicher(verweis)}">
              ${m.symbol} ${sicher(m.titel)}${
                m.zusatz ? ` <small>${sicher(m.zusatz)}</small>` : ""}
            </button>
            <button type="button" class="zettel-marke-weg"
                    data-verweis-weg="${sicher(verweis)}"
                    aria-label="Verknüpfung entfernen">✕</button>
          </span>`;
      }).join("")}
      <button type="button" class="zettel-marke zettel-marke-neu" id="verweisNeu">
        + Verknüpfen
      </button>
    </div>

    ${rueckverweise.length === 0 ? "" : `
      <div class="zettel-verweise-kopf">Verlinkt von</div>
      <div class="zettel-marken">
        ${rueckverweise.map(z => `
          <button type="button" class="zettel-marke zettel-marke-text"
                  data-zettel-oeffnen="${sicher(z.id)}">
            ✎ ${sicher(zettelTitel(z))}
          </button>`).join("")}
      </div>`}

    <!-- Kein Speichern-Knopf: gespeichert wird beim Tippen, siehe
         zettelAutomatischSichern(). "Fertig" oben schließt nur noch.
         Löschen steht immer im Dokument und wird für eine neue Notiz
         nur versteckt - so kann es nach dem ersten automatischen
         Speichern erscheinen, ohne das Fenster neu zu zeichnen und dabei
         den Cursor aus dem Textfeld zu reißen. -->
    <div class="zettel-fuss">
      <span class="zettel-gesichert" id="zettelGesichert"></span>
      <button type="button" class="knopf-schlicht knopf-gefahr" id="zettelLoeschen"
              ${vorhandener ? "" : "hidden"}>
        Löschen
      </button>
    </div>`;
}

/* Schließt das Fenster und schreibt vorher weg.

   Das Speichern beim Schließen ist Absicht und nicht Bequemlichkeit: ein
   getippter Text, der beim Antippen von "Fertig" verschwindet, ist genau
   die Sorte Verlust, die man nicht bemerkt und nicht rückgängig machen
   kann. Die Notizen-App von Apple macht es ebenso. */
function zettelFensterSchliessen() {
  if (zettelSicherungsmarke) {
    clearTimeout(zettelSicherungsmarke);
    zettelSicherungsmarke = null;
  }
  zettelSichern();
  offenerZettel = "";
  const fenster = document.getElementById("zettelHintergrund");
  if (fenster) fenster.hidden = true;
  const auswahl = document.getElementById("verweisHintergrund");
  if (auswahl) auswahl.hidden = true;
  allesZeichnen();
}

/* Speichert, während man tippt – mit kurzer Verzögerung.

   Vorher gab es zwei Knöpfe, "Fertig" und "Speichern", die dasselbe
   taten. Einer genügt, und der braucht dann gar nicht mehr zu speichern:
   die Notizen-App von Apple speichert auch, ohne dass man darum bittet.

   Das ist mehr als Bequemlichkeit. Wischt man die App auf dem iPhone
   weg, während das Fenster offen ist, gibt es kein "Fertig" mehr – bis
   jetzt war dann alles Getippte verloren.

   Die Verzögerung sorgt dafür, dass nicht jeder einzelne Buchstabe einen
   Speichervorgang auslöst. Der Abgleich hat seine eigene Wartezeit
   obendrauf, siehe WARTEN_NACH_EINGABE in sync.js. */
let zettelSicherungsmarke = null;
const ZETTEL_SICHERN_NACH = 700;

function zettelAutomatischSichern() {
  if (zettelSicherungsmarke) clearTimeout(zettelSicherungsmarke);
  zettelSicherungsmarke = setTimeout(() => {
    zettelSicherungsmarke = null;
    zettelSichernUndMelden();
  }, ZETTEL_SICHERN_NACH);
}

function zettelSichernUndMelden() {
  if (!offenerZettel) return;
  zettelSichern();

  // Die Liste dahinter mitziehen, das Fenster selbst NICHT neu zeichnen –
  // sonst spränge der Cursor mitten im Satz aus dem Textfeld.
  zettelZeichnen();
  reiterZahlenSetzen();

  const gibtEs = Boolean(zettelZuKennung(offenerZettel));
  const loeschen = document.getElementById("zettelLoeschen");
  if (loeschen) loeschen.hidden = !gibtEs;
  const titel = document.getElementById("zettelFensterTitel");
  if (titel && gibtEs) titel.textContent = "Notiz";

  const vermerk = document.getElementById("zettelGesichert");
  if (vermerk) vermerk.textContent = gibtEs ? "Gespeichert" : "";
}

function zettelSichern() {
  if (!offenerZettel) return;
  zettelWerteLesen();

  /* Eine neue, völlig leere Notiz wird nicht angelegt.

     zettelSetzen() würde sonst einen Grabstein für eine Kennung setzen,
     die es nie gegeben hat. Das schadet nichts, sammelt aber Müll in der
     Ablage an, der 120 Tage mitgeschleppt wird. */
  const leer = !offenerZettelText.trim() && offeneVerweise.length === 0;
  if (leer && !zettelZuKennung(offenerZettel)) return;

  zettelSetzen(offenerZettel, {
    text: offenerZettelText,
    verweise: offeneVerweise,
    wichtig: offenerZettelWichtig,
    angeheftet: offenerZettelAngeheftet,
    ausgeblendet: offenerZettelAusgeblendet,
  });
}


/* --- Das Fenster zum Verknüpfen ---------------------------------------- */

let verweisSuche = "";

function verweisFensterZeigen() {
  verweisSuche = "";
  const feld = document.getElementById("verweisSuchfeld");
  if (feld) feld.value = "";
  verweisListeZeichnen();
  const fenster = document.getElementById("verweisHintergrund");
  if (fenster) fenster.hidden = false;
}

/* Stellt zusammen, womit sich verknüpfen lässt.

   Drei Gruppen, absichtlich in dieser Reihenfolge: das Modul ist der
   häufigste Fall, weil eine Notiz meistens zum Fach gehört und nicht zu
   einem einzelnen Dienstagstermin. */
function verweisAngebot(suchwort) {
  const wort = String(suchwort || "").trim().toLowerCase();
  const passt = text => !wort || String(text).toLowerCase().indexOf(wort) >= 0;
  const gruppen = [];

  // 1. Module – jeder Fachtitel einmal.
  const gesehen = {};
  const faecher = [];
  for (const termin of (STUNDENPLAN.termine || [])) {
    if (gesehen[termin.titel]) continue;
    gesehen[termin.titel] = true;
    if (passt(termin.titel)) faecher.push(termin.titel);
  }
  faecher.sort();
  if (faecher.length) {
    gruppen.push({
      name: "Module",
      eintraege: faecher.map(name => ({
        verweis: "fach:" + name, symbol: "▦", titel: name,
        zusatz: "alle Termine dieses Moduls",
      })),
    });
  }

  /* 2. Einzelne Termine, von heute an.

     Vergangene bleiben draußen, solange nicht gesucht wird: die Liste wäre
     sonst mit hundert erledigten Vorlesungen gefüllt, bevor der erste
     kommende auftaucht. Wer gezielt sucht, bekommt sie trotzdem. */
  const heute = tagesSchluessel(new Date());
  const termine = alleAngezeigtenTermine().filter(termin =>
    passt(termin.titel + " " + (termin.raum || ""))
    && (wort || termin.start.slice(0, 10) >= heute));
  if (termine.length) {
    gruppen.push({
      name: "Termine",
      eintraege: termine.slice(0, 40).map(termin => ({
        verweis: "termin:" + termin.id, symbol: "◷", titel: termin.titel,
        zusatz: zeitpunktLesbar(termin.start)
                + (termin.raum ? " · " + termin.raum : ""),
      })),
    });
  }

  // 3. Andere Notizen. Die offene selbst darf nicht dabei sein.
  const andere = zettelSortiert().filter(
    z => z.id !== offenerZettel && passt(z.text));
  if (andere.length) {
    gruppen.push({
      name: "Notizen",
      eintraege: andere.slice(0, 40).map(z => ({
        verweis: "zettel:" + z.id, symbol: "✎", titel: zettelTitel(z),
        zusatz: zettelVorschau(z).slice(0, 60),
      })),
    });
  }

  return gruppen;
}

function verweisListeZeichnen() {
  const bereich = document.getElementById("verweisListe");
  if (!bereich) return;

  const gruppen = verweisAngebot(verweisSuche);
  if (gruppen.length === 0) {
    bereich.innerHTML = `<p class="leer-text">Nichts gefunden.</p>`;
    return;
  }

  bereich.innerHTML = gruppen.map(gruppe => `
    <div class="verweis-gruppe">
      <div class="verweis-gruppe-kopf">${sicher(gruppe.name)}</div>
      ${gruppe.eintraege.map(eintrag => {
        const gewaehlt = offeneVerweise.indexOf(eintrag.verweis) >= 0;
        return `
          <button type="button" class="verweis-zeile${
                    gewaehlt ? " verweis-zeile-aktiv" : ""}"
                  data-verweis-waehlen="${sicher(eintrag.verweis)}">
            <span class="verweis-symbol">${eintrag.symbol}</span>
            <span class="verweis-text">
              <strong>${sicher(eintrag.titel)}</strong>
              ${eintrag.zusatz ? `<small>${sicher(eintrag.zusatz)}</small>` : ""}
            </span>
            <span class="verweis-haken">${gewaehlt ? "✓" : "+"}</span>
          </button>`;
      }).join("")}
    </div>`).join("");
}

/* Einen Verweis anhaken oder wieder abwählen. Beides über denselben Knopf –
   so muss man nicht zwischen "hinzufügen" und "entfernen" unterscheiden,
   und ein zweites Antippen macht ein Versehen sofort rückgängig. */
function verweisUmschalten(verweis) {
  zettelWerteLesen();
  const stelle = offeneVerweise.indexOf(verweis);
  if (stelle >= 0) offeneVerweise.splice(stelle, 1);
  else offeneVerweise.push(verweis);
  offeneVerweise = verweiseSaeubern(offeneVerweise);
  verweisListeZeichnen();
  zettelFensterZeichnen();
  // Auch eine Verknüpfung ist eine Änderung, die nicht verlorengehen darf.
  zettelSichernUndMelden();
}

/* Einem Verweis folgen: Modul filtert die Liste, Notiz öffnet die Notiz,
   Termin öffnet das Terminfenster. */
function verweisFolgen(verweis) {
  const trenner = verweis.indexOf(":");
  const art = verweis.slice(0, trenner);
  const wert = verweis.slice(trenner + 1);

  if (art === "fach") {
    zettelFensterSchliessen();
    zettelFilterSetzen(verweis);
    return;
  }

  if (art === "zettel") {
    if (!zettelZuKennung(wert)) return;
    // Erst das Offene sichern, sonst geht der gerade getippte Text verloren.
    zettelSichern();
    zettelFensterZeigen(wert);
    return;
  }

  if (art === "termin") {
    if (!terminZuKennung(wert)) return;
    zettelFensterSchliessen();
    terminFensterZeigen(wert);
  }
}


/* --- Hell oder dunkel --------------------------------------------------- */

function themaLaden() {
  try {
    const gemerkt = localStorage.getItem(SPEICHER_THEMA);
    if (gemerkt === "hell" || gemerkt === "dunkel" || gemerkt === "auto") {
      return gemerkt;
    }
  } catch (fehler) { /* dann eben automatisch */ }
  return "auto";
}

function themaIstDunkel() {
  if (thema === "dunkel") return true;
  if (thema === "hell") return false;
  return Boolean(window.matchMedia
                 && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

/* Trägt die Wahl ins <html>-Element ein – daran hängt im Stilblatt alles.

   Die Farbe der Statusleiste wird nicht noch einmal aufgeschrieben, sondern
   aus der gerade geltenden CSS-Variablen gelesen. Sonst stünden dieselben
   zwei Farbwerte an drei Stellen und liefen beim nächsten Umfärben
   auseinander. */
function themaAnwenden() {
  document.documentElement.setAttribute(
    "data-thema", themaIstDunkel() ? "dunkel" : "hell");

  let farbe = "";
  try {
    farbe = getComputedStyle(document.documentElement)
              .getPropertyValue("--hintergrund").trim();
  } catch (fehler) { /* dann bleibt die Statusleiste, wie sie ist */ }
  if (!farbe) return;

  /* Die beiden Marken im Kopf der Seite tragen ein media="..." und folgen
     damit dem Betriebssystem. Sobald hier eine eigene Wahl gilt, muss das
     weg – sonst zeigte die Statusleiste weiter die Systemfarbe. */
  for (const marke of document.querySelectorAll('meta[name="theme-color"]')) {
    marke.removeAttribute("media");
    marke.setAttribute("content", farbe);
  }
}

function themaSetzen(neues) {
  thema = neues;
  try { localStorage.setItem(SPEICHER_THEMA, thema); }
  catch (fehler) { /* dann gilt die Wahl bis zum Neuladen */ }
  themaAnwenden();
  themaZeichnen();
}

/* Zeigt, ob der Erinnerungsdienst noch laeuft.

   Erinnerungen verschickt nicht die App, sondern ein Zeitplan in der
   Datenbank, der alle fuenf Minuten nachschaut. Faellt der aus, passiert
   etwas Tueckisches: gar nichts. Keine Fehlermeldung, kein roter Kasten -
   es kommt einfach keine Erinnerung mehr, und man denkt, man habe keine
   gestellt.

   Beim Einrichten ist genau das passiert: der Zeitplan rief eine Funktion
   auf, die es nicht gibt, und scheiterte zwei Mal in Folge lautlos.
   Deshalb hinterlaesst jeder Lauf seither eine Spur, und hier steht sie.

   Die Abfrage verraet nichts: nur, wie viele Sekunden der letzte Lauf her
   ist. Keine Notizen, keine Raeume, kein Code. */
function erinnerungsdienstZeichnen() {
  const bereich = document.getElementById("erinnerungsdienst");
  if (!bereich) return;

  bereich.innerHTML = `
    <h3 class="melden-titel">Erinnerungen</h3>
    <p class="filter-hinweis" id="erinnerungsdienstStand">wird geprüft …</p>`;

  const anzeige = document.getElementById("erinnerungsdienstStand");

  /* Die Adresse steht in sync.js. Fehlt die Datei - beim Öffnen per
     Doppelklick aus einem unvollständigen Ordner etwa -, gibt es die
     Konstante nicht, und ein Zugriff darauf wäre ein Absturz mitten im
     Einstellungsfenster. Dieselbe Vorsicht wie bei den Ersatzstücken für
     Abgleich weiter oben. */
  if (typeof ABGLEICH_URL === "undefined") {
    anzeige.textContent = "Ohne sync.js gibt es keine Erinnerungen.";
    anzeige.className = "melden-hindernis";
    return;
  }

  fetch(ABGLEICH_URL + "/rest/v1/rpc/erinnerungen_laufen", {
    method: "POST",
    headers: {
      apikey: ABGLEICH_OEFFENTLICH,
      Authorization: "Bearer " + ABGLEICH_OEFFENTLICH,
      "Content-Type": "application/json",
    },
    body: "{}",
  })
    .then(antwort => antwort.ok ? antwort.json() : null)
    .then(stand => {
      if (!anzeige) return;
      if (!stand) {
        anzeige.textContent = "Der Erinnerungsdienst ließ sich nicht erreichen.";
        anzeige.className = "melden-hindernis";
        return;
      }
      const sekunden = Number(stand.sekunden) || 0;
      /* Der Zeitplan laeuft alle fuenf Minuten. Bis zu einer Viertelstunde
         Rueckstand ist also normal - zwei ausgelassene Laeufe koennen
         vorkommen. Darueber stimmt etwas nicht. */
      if (sekunden <= 900) {
        anzeige.className = "filter-hinweis";
        anzeige.textContent =
          "Läuft. Zuletzt vor " + Math.round(sekunden / 60) + " Min. nachgeschaut.";
      } else {
        anzeige.className = "melden-hindernis";
        anzeige.textContent =
          "Der Erinnerungsdienst hat seit "
          + Math.round(sekunden / 60) + " Minuten nicht nachgeschaut. "
          + "Gestellte Erinnerungen kommen gerade nicht an.";
      }
    })
    .catch(() => {
      if (anzeige) {
        anzeige.textContent = "Der Erinnerungsdienst ließ sich nicht erreichen.";
        anzeige.className = "melden-hindernis";
      }
    });
}

function themaZeichnen() {
  const bereich = document.getElementById("themaBereich");
  if (!bereich) return;

  const wahl = [
    ["auto", "Automatisch"],
    ["hell", "Hell"],
    ["dunkel", "Dunkel"],
  ];

  bereich.innerHTML = `
    <h3 class="melden-titel">Aussehen</h3>
    <div class="schalter" role="group" aria-label="Aussehen">
      ${wahl.map(eintrag => `
        <button type="button" data-thema="${eintrag[0]}"
                class="${thema === eintrag[0] ? "schalter-aktiv" : ""}"
                aria-pressed="${thema === eintrag[0] ? "true" : "false"}">
          ${eintrag[1]}
        </button>`).join("")}
    </div>`;
}


/* -------------------------------------------------------------------------
   6. Geräteabgleich

   Die Mechanik steckt in sync.js – Netz, Zusammenführen, Grabsteine. Hier
   steht nur die Übersetzung in beide Richtungen: aus Notizen, Aufgaben,
   eigenen Terminen und dem Notizbuch eine gemeinsame Sammlung machen, und
   aus einer gemeinsamen Sammlung wieder diese vier.

   Der Zwischenschritt lohnt sich, weil sync.js dadurch nichts über
   Stundenpläne wissen muss. Für sie ist alles nur "Kennung, Zeitstempel,
   ein paar Felder".
   ------------------------------------------------------------------------- */

/* Trägt alles zusammen, was auf diesem Gerät steht.

   Alle vier Sorten landen in einer Sammlung, obwohl sie getrennt
   gespeichert sind. Das geht, weil ihre Kennungen sich nie überschneiden:
   Notizen hängen an Termin-Kennungen der HWR ("sked.de…"), freie Aufgaben
   fangen mit "eigen-" an, eigene Termine mit "termin-", Notizen aus dem
   Notizbuch mit "zettel-". Beim Auspacken unten wird daran wieder
   auseinandersortiert – und zusätzlich am Feld "art", das seit dem
   Notizbuch der verlässlichere Weg ist. */
function abgleichSammeln() {
  const eintraege = {};

  for (const kennung of Object.keys(notizen)) {
    const notiz = notizen[kennung];
    eintraege[kennung] = {
      art: "notiz",
      text: notiz.text,
      erledigt: Boolean(notiz.erledigt),
      wichtig: Boolean(notiz.wichtig),
      geaendert: Number(notiz.geaendert) || 0,
    };
  }

  for (const aufgabe of aufgaben) {
    eintraege[aufgabe.id] = {
      art: "aufgabe",
      text: aufgabe.text,
      datum: aufgabe.datum,
      erledigt: Boolean(aufgabe.erledigt),
      wichtig: Boolean(aufgabe.wichtig),
      /* Beide Erinnerungsfelder gehen mit. "erinnerung" liest der Server,
         "erinnerungVorgabe" das andere Gerät – siehe erinnerungFelder(). */
      erinnerungVorgabe: aufgabe.erinnerungVorgabe || "",
      erinnerung: aufgabe.erinnerung || "",
      geaendert: Number(aufgabe.geaendert) || 0,
    };
  }

  for (const termin of eigeneTermine) {
    eintraege[termin.id] = {
      art: "termin",
      titel: termin.titel,
      start: termin.start,
      ende: termin.ende,
      ganztags: Boolean(termin.ganztags),
      ort: termin.ort || "",
      notiz: termin.notiz || "",
      wichtig: Boolean(termin.wichtig),
      urlaub: Boolean(termin.urlaub),
      erinnerungVorgabe: termin.erinnerungVorgabe || "",
      erinnerung: termin.erinnerung || "",
      geaendert: Number(termin.geaendert) || 0,
    };
  }

  /* Die Notizen aus dem Notizbuch.

     Beachte das Feld "inhalt". Es heißt bewusst NICHT "text", obwohl dort
     ein Text drinsteht – und das ist keine Spielerei, sondern die einzige
     Absicherung gegen ein Gerät, auf dem noch eine ältere Fassung der App
     läuft.

     abgleichUebernehmen() unten sortiert jeden Eintrag, der ein Feld
     "text" hat, in Notizen oder Aufgaben ein. Eine ältere Fassung kennt
     die Art "zettel" nicht, sähe also einen Eintrag mit Text und machte
     daraus eine Notiz an einem Termin, den es gar nicht gibt – die
     Verknüpfungen wären beim nächsten Hochladen weg, auf allen Geräten.

     Ohne "text" greift dort stattdessen die Regel für Unbekanntes: heben
     und unverändert zurückgeben. Ein altes Gerät reicht das Notizbuch
     also durch, ohne es anzufassen. */
  for (const z of zettel) {
    eintraege[z.id] = {
      art: "zettel",
      inhalt: z.text,
      verweise: verweiseSaeubern(z.verweise),
      wichtig: Boolean(z.wichtig),
      angeheftet: Boolean(z.angeheftet),
      ausgeblendet: Boolean(z.ausgeblendet),
      // "" statt null: der Abdruck beim Vergleichen macht aus allem Text.
      position: z.position === null ? "" : z.position,
      geaendert: Number(z.geaendert) || 0,
    };
  }

  for (const e of erinnerungen) {
    eintraege[e.id] = {
      art: "erinnerung",
      inhalt: e.text,
      erinnerung: e.anker,
      wiederholung: e.wiederholung,
      angelegt: Number(e.angelegt) || 0,
      geaendert: Number(e.geaendert) || 0,
    };
  }

  for (const g of gedaechtnis) {
    eintraege[g.id] = {
      art: "gedaechtnis",
      inhalt: g.text,
      angelegt: Number(g.angelegt) || 0,
      geaendert: Number(g.geaendert) || 0,
    };
  }

  for (const notiz of modulnotizen) {
    eintraege[notiz.id] = {
      art: "modulnotiz",
      fach: notiz.fach,
      inhalt: notiz.text,
      angelegt: notiz.angelegt,
      geaendert: Number(notiz.geaendert) || 0,
    };
  }

  for (const posten of einkauf) {
    eintraege[posten.id] = {
      art: "einkauf",
      inhalt: posten.text,
      erledigt: Boolean(posten.erledigt),
      angelegt: posten.angelegt,
      geaendert: Number(posten.geaendert) || 0,
    };
  }

  /* Was diese Fassung nicht versteht, wandert unverändert zurück.

     Ohne das hier wäre folgendes möglich: eine spätere Fassung führt eine
     neue Art von Eintrag ein, ein Gerät mit einer älteren Fassung gleicht
     ab, versteht sie nicht, lässt sie beim Zurückschreiben weg – und
     löscht sie damit auf allen Geräten. Die Stelle ist absichtlich hier,
     vor den Grabsteinen: ein Löschvermerk soll auch einen unbekannten
     Eintrag begraben können. */
  /* Die Uni-Plan-Einstellung – erst, wenn sie einmal geändert wurde. Bis
     dahin gilt auf jedem Gerät die Vorgabe, und es gibt nichts abzugleichen.
     "ja"/"nein" statt true/false, damit der Abdruck beim Vergleichen
     eindeutig bleibt. */
  if (uniplan.geaendert) {
    eintraege[UNIPLAN_KENNUNG] = {
      art: "einstellung",
      arbeit: uniplan.arbeit ? "ja" : "nein",
      von: uniplan.von,
      bis: uniplan.bis,
      land: uniplan.land,
      geaendert: uniplan.geaendert,
    };
  }

  if (gruppenWahl.geaendert) {
    eintraege[Kursgruppen.KENNUNG] = {
      art: "einstellung",
      wahl: Kursgruppen.wahlText(gruppenWahl.wahl),
      geaendert: gruppenWahl.geaendert,
    };
  }

  if (abend.geaendert) {
    eintraege[ABEND_KENNUNG] = {
      art: "einstellung",
      an: abend.an ? "ja" : "nein",
      geaendert: abend.geaendert,
    };
  }

  if (wochenziel.geaendert) {
    eintraege[WOCHENZIEL_KENNUNG] = {
      art: "einstellung",
      ziel: String(wochenziel.ziel),
      geaendert: wochenziel.geaendert,
    };
  }

  for (const kennung of Object.keys(unbekannteEintraege)) {
    if (!eintraege[kennung]) eintraege[kennung] = unbekannteEintraege[kennung];
  }

  for (const kennung of Object.keys(grabsteine)) {
    /* Ein Grabstein zählt nur, wenn an derselben Kennung nichts Neueres
       steht. Normalerweise kann das gar nicht vorkommen – notizSetzen()
       und aufgabeSetzen() räumen den Grabstein weg, sobald wieder etwas
       geschrieben wird. Sollte doch einmal beides dastehen, gewinnt hier
       das Jüngere, statt dass ein alter Grabstein einen frischen Eintrag
       verschluckt. */
    const lebend = eintraege[kennung];
    if (lebend && (Number(lebend.geaendert) || 0) > grabsteine[kennung]) continue;
    eintraege[kennung] = { geloescht: true, geaendert: grabsteine[kennung] };
  }

  return { v: 2, eintraege: eintraege };
}

/* Der Rückweg: den zusammengeführten Stand in die Form bringen, mit der der
   Rest der App arbeitet.

   Alles wird dabei neu aufgebaut statt ergänzt. Das ist Absicht: was in der
   Sammlung nicht mehr vorkommt, ist auch hier weg – sonst überlebten
   gelöschte Einträge das Zusammenführen. */
function abgleichUebernehmen(nutzlast) {
  const eintraege = (nutzlast && nutzlast.eintraege) || {};
  const neueNotizen = {};
  const neueAufgaben = [];
  const neueTermine = [];
  const neueZettel = [];
  const neueGrabsteine = {};
  const neueUnbekannte = {};
  let neueUniplan = null;
  let neuerAbend = null;
  let neuesWochenziel = null;
  let neueGruppen = null;
  const neuerEinkauf = [];
  const neueModulnotizen = [];
  const neuesGedaechtnis = [];
  const neueErinnerungen = [];

  for (const kennung of Object.keys(eintraege)) {
    const eintrag = eintraege[kennung] || {};
    const zeitpunkt = Number(eintrag.geaendert) || 0;

    if (eintrag.geloescht) { neueGrabsteine[kennung] = zeitpunkt; continue; }

    // Eigener Termin: braucht Titel und Anfang, alles andere ist Beiwerk.
    if (eintrag.art === "termin" || kennung.indexOf("termin-") === 0) {
      if (typeof eintrag.titel !== "string" || !eintrag.titel) continue;
      if (typeof eintrag.start !== "string" || eintrag.start.length < 16) continue;
      neueTermine.push({
        id: kennung,
        titel: eintrag.titel,
        start: eintrag.start,
        ende: (typeof eintrag.ende === "string" && eintrag.ende)
                ? eintrag.ende : stundeSpaeter(eintrag.start),
        ganztags: Boolean(eintrag.ganztags),
        ort: typeof eintrag.ort === "string" ? eintrag.ort : "",
        notiz: typeof eintrag.notiz === "string" ? eintrag.notiz : "",
        wichtig: Boolean(eintrag.wichtig),
        urlaub: eintrag.urlaub === true || eintrag.urlaub === "true",
        erinnerungVorgabe: typeof eintrag.erinnerungVorgabe === "string"
                             ? eintrag.erinnerungVorgabe : "",
        erinnerung: typeof eintrag.erinnerung === "string"
                      ? eintrag.erinnerung : "",
        geaendert: zeitpunkt,
      });
      continue;
    }

    /* Die Einstellungen zum Uni-Plan (Arbeitszeit, Feiertage). Ein
       einziger Eintrag mit fester Kennung. */
    if (eintrag.art === "einstellung" && kennung === UNIPLAN_KENNUNG) {
      neueUniplan = uniplanGeraderuecken(eintrag);
      continue;
    }
    if (eintrag.art === "einstellung" && kennung === ABEND_KENNUNG) {
      neuerAbend = abendGeraderuecken(eintrag);
      continue;
    }
    if (eintrag.art === "einstellung" && kennung === WOCHENZIEL_KENNUNG) {
      neuesWochenziel = wochenzielGeraderuecken(eintrag);
      continue;
    }
    if (eintrag.art === "einstellung" && kennung === Kursgruppen.KENNUNG) {
      neueGruppen = { wahl: Kursgruppen.wahlLesen(eintrag), geaendert: zeitpunkt };
      continue;
    }

    /* Eine Notiz aus dem Notizbuch. Steht vor der Text-Prüfung darunter,
       weil ihr Text im Feld "inhalt" liegt und sie dort sonst als
       unbekannt durchfiele – siehe abgleichSammeln(). */
    if (eintrag.art === "zettel") {
      const inhalt = typeof eintrag.inhalt === "string" ? eintrag.inhalt : "";
      const verweise = verweiseSaeubern(eintrag.verweise);
      // Weder Text noch Verknüpfung: da ist nichts mehr, was man zeigen
      // könnte. Dieselbe Grenze zieht zettelSetzen().
      if (!inhalt && verweise.length === 0) continue;
      neueZettel.push(zettelGeraderuecken({
        id: kennung, text: inhalt, verweise: verweise,
        wichtig: eintrag.wichtig, angeheftet: eintrag.angeheftet, ausgeblendet: eintrag.ausgeblendet,
        position: eintrag.position, geaendert: zeitpunkt,
      }));
      continue;
    }

    // Eine eigene Erinnerung (Text, erstes Mal, Wiederholung).
    if (eintrag.art === "erinnerung") {
      const e = erinnerungGeraderuecken({ id: kennung, text: eintrag.inhalt, anker: eintrag.erinnerung,
        wiederholung: eintrag.wiederholung, angelegt: eintrag.angelegt, geaendert: zeitpunkt });
      if (e.text && e.anker) neueErinnerungen.push(e);
      continue;
    }

    // Ein Eintrag im Gedächtnis für Claude.
    if (eintrag.art === "gedaechtnis") {
      const inhalt = typeof eintrag.inhalt === "string" ? eintrag.inhalt : "";
      if (!inhalt) continue;
      neuesGedaechtnis.push({ id: kennung, text: inhalt,
        angelegt: Number(eintrag.angelegt) || zeitpunkt, geaendert: zeitpunkt });
      continue;
    }

    // Eine Modulnotiz: braucht Modul und Text.
    if (eintrag.art === "modulnotiz") {
      const inhalt = typeof eintrag.inhalt === "string" ? eintrag.inhalt : "";
      const fach = typeof eintrag.fach === "string" ? eintrag.fach : "";
      if (!inhalt || !fach) continue;
      neueModulnotizen.push(modulnotizGeraderuecken({
        id: kennung, fach: fach, text: inhalt,
        angelegt: eintrag.angelegt, geaendert: zeitpunkt,
      }));
      continue;
    }

    // Ein Artikel vom Einkaufszettel.
    if (eintrag.art === "einkauf") {
      const inhalt = typeof eintrag.inhalt === "string" ? eintrag.inhalt : "";
      if (!inhalt) continue;
      neuerEinkauf.push(einkaufGeraderuecken({
        id: kennung, text: inhalt, erledigt: eintrag.erledigt,
        angelegt: eintrag.angelegt, geaendert: zeitpunkt,
      }));
      continue;
    }

    /* Kein Text und keine bekannte Art? Dann kommt der Eintrag von einer
       Fassung, die es noch nicht gab. Er wird aufgehoben und beim nächsten
       Hochladen unverändert zurückgegeben, statt weggeworfen zu werden. */
    if (typeof eintrag.text !== "string" || !eintrag.text) {
      if (eintrag.art) neueUnbekannte[kennung] = eintrag;
      continue;
    }

    if (eintrag.art === "aufgabe" || kennung.indexOf("eigen-") === 0) {
      /* Ohne Datum ist seit 16.11.2026 erlaubt. Vorher wurde so ein
         Eintrag hier übersprungen – und ein To-do, das Claude über den
         Connector ohne Datum angelegt hatte, kam in der App nie an. */
      neueAufgaben.push({
        id: kennung,
        text: eintrag.text,
        datum: typeof eintrag.datum === "string" ? eintrag.datum : "",
        erledigt: Boolean(eintrag.erledigt),
        wichtig: Boolean(eintrag.wichtig),
        erinnerungVorgabe: typeof eintrag.erinnerungVorgabe === "string"
                             ? eintrag.erinnerungVorgabe : "",
        erinnerung: typeof eintrag.erinnerung === "string"
                      ? eintrag.erinnerung : "",
        geaendert: zeitpunkt,
      });
    } else {
      neueNotizen[kennung] = {
        text: eintrag.text,
        erledigt: Boolean(eintrag.erledigt),
        wichtig: Boolean(eintrag.wichtig),
        geaendert: zeitpunkt,
      };
    }
  }

  notizen = neueNotizen;
  aufgaben = neueAufgaben;
  eigeneTermine = neueTermine;
  zettel = neueZettel;
  einkauf = neuerEinkauf;
  modulnotizen = neueModulnotizen;
  gedaechtnis = neuesGedaechtnis;
  erinnerungen = neueErinnerungen;
  grabsteine = neueGrabsteine;
  unbekannteEintraege = neueUnbekannte;
  // Steht im Abgleich noch keine Einstellung, bleibt die auf dem Gerät.
  if (neueUniplan) {
    uniplan = neueUniplan;
    try { localStorage.setItem(SPEICHER_UNIPLAN, JSON.stringify(uniplan)); }
    catch (fehler) { /* siehe unten */ }
  }
  if (neuerAbend) {
    abend = neuerAbend;
    try { localStorage.setItem(SPEICHER_ABEND, JSON.stringify(abend)); }
    catch (fehler) { /* siehe unten */ }
  }
  if (neuesWochenziel) {
    wochenziel = neuesWochenziel;
    wochenzielSpeichern();
  }
  if (neueGruppen) {
    gruppenWahl = neueGruppen;
    gruppenSpeichern();
  }

  /* Direkt in den Speicher, nicht über notizenSpeichern() – das würde
     Abgleich.anstossen() aufrufen und damit einen Abgleich anstoßen, der
     gerade selbst läuft. Eine Schleife wäre die Folge. */
  try {
    localStorage.setItem(SPEICHER_NOTIZEN, JSON.stringify(notizen));
    localStorage.setItem(SPEICHER_AUFGABEN, JSON.stringify(aufgaben));
    /* Die eigenen Termine standen hier lange nicht mit – ein Fehler, der
       sich gut versteckt hat: nach einem Abgleich lagen sie nur im
       Arbeitsspeicher, beim nächsten Laden der Seite waren sie weg, und
       der nächste Abgleich holte sie stillschweigend wieder. Man sah es
       also nur, wenn man ohne Netz neu lud. */
    localStorage.setItem(SPEICHER_TERMINE, JSON.stringify(eigeneTermine));
    localStorage.setItem(SPEICHER_ZETTEL, JSON.stringify(zettel));
    localStorage.setItem(SPEICHER_EINKAUF, JSON.stringify(einkauf));
    localStorage.setItem(SPEICHER_MODULNOTIZEN, JSON.stringify(modulnotizen));
    localStorage.setItem(SPEICHER_GEDAECHTNIS, JSON.stringify(gedaechtnis));
    localStorage.setItem(SPEICHER_ERINNERUNGEN, JSON.stringify(erinnerungen));
    localStorage.setItem(SPEICHER_GRABSTEINE, JSON.stringify(grabsteine));
  } catch (fehler) { /* siehe notizenSpeichern() */ }
}

/* In die Zwischenablage legen – mit Rückfallweg.

   navigator.clipboard gibt es nur auf sicheren Verbindungen und nicht in
   jedem Browser. Der alte Weg über ein unsichtbares Textfeld funktioniert
   praktisch überall und macht hier den Unterschied zwischen "Knopf tut
   nichts" und "Knopf tut, was er soll". */
function inZwischenablage(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(() => true, () => altKopieren(text));
  }
  return Promise.resolve(altKopieren(text));
}

function altKopieren(text) {
  try {
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "");
    feld.style.position = "fixed";
    feld.style.opacity = "0";
    document.body.appendChild(feld);
    feld.select();
    const geklappt = document.execCommand("copy");
    document.body.removeChild(feld);
    return geklappt;
  } catch (fehler) {
    return false;
  }
}

/* Die Adresse des Kalender-Abos.

   Der Gerätecode steckt darin. Anders geht es nicht: die Kalender App
   kann sich nicht ausweisen, sie ruft eine Adresse ab und fertig. Wer die
   Adresse hat, sieht die Termine.

   "webcal" statt "https" ist derselbe Abruf, nur mit einem Vorsatz, den
   Apple kennt: ein Tippen darauf öffnet die Kalender App und schlägt das
   Abo vor, statt die Datei im Browser anzuzeigen. */
function kalenderAdresse(vorsatz) {
  const basis = ABGLEICH_URL.replace(/^https:/, vorsatz === "webcal" ? "webcal:" : "https:");
  return basis + "/functions/v1/kalender?code=" + Abgleich.code();
}

// Die Adresse dieser Seite mit angehängtem Code – zum Weiterschicken.
function abgleichLink() {
  return location.origin + location.pathname + "#code=" + Abgleich.code();
}

/* Zeichnet das Geräte-Fenster. Zwei Zustände: eingerichtet oder nicht. */
function geraeteZeichnen(meldung) {
  const bereich = document.getElementById("geraeteInhalt");
  if (!bereich) return;

  const hinweis = meldung
    ? `<p class="geraete-meldung">${sicher(meldung)}</p>` : "";

  if (!Abgleich.code()) {
    bereich.innerHTML = `
      <div class="filter-knoepfe">
        <button type="button" class="knopf-schlicht knopf-betont" id="abgleichEin">
          Abgleich einschalten
        </button>
      </div>
      <div class="code-eingabe">
        <input type="text" id="codeFeld"
               autocapitalize="characters" autocomplete="off" spellcheck="false">
        <button type="button" class="knopf-schlicht" id="codeUebernehmen">Übernehmen</button>
      </div>
      ${hinweis}`;
    return;
  }

  const stand = Abgleich.auskunft();
  bereich.innerHTML = `
    <p class="abgleich-stand abgleich-${stand.stand}">${sicher(stand.text)}</p>

    <div class="code-anzeige">${sicher(Abgleich.codeLesbar(Abgleich.code()))}</div>

    <div class="filter-knoepfe">
      <button type="button" class="knopf-schlicht" id="codeKopieren">Code kopieren</button>
      <button type="button" class="knopf-schlicht" id="linkKopieren">Link kopieren</button>
      <button type="button" class="knopf-schlicht" id="jetztAbgleichen">Jetzt abgleichen</button>
    </div>
    ${hinweis}

    <div class="kalender-abo">
      <h3 class="melden-titel">Apple Kalender</h3>
      <div class="filter-knoepfe">
        <button type="button" class="knopf-schlicht" id="kalenderAbo">
          Abo-Adresse kopieren
        </button>
        <a class="knopf-schlicht knopf-betont" id="kalenderOeffnen"
           href="${sicher(kalenderAdresse("webcal"))}">In Kalender öffnen</a>
      </div>
    </div>

    <div class="filter-knoepfe">
      <button type="button" class="knopf-schlicht knopf-gefahr" id="abgleichAus">
        Abgleich ausschalten
      </button>
    </div>`;
}

/* Zeichnet den Benachrichtigungsteil im Geräte-Fenster.

   Eigene Funktion und eigener Kasten, weil der Zustand erst nach Rückfrage
   beim Browser feststeht: ob eine Anmeldung besteht, muss man erfragen und
   kann es nicht wissen. Deshalb wird hier zuerst etwas Vorläufiges
   hingeschrieben und gleich danach ersetzt. */
function meldenZeichnen(meldung) {
  const bereich = document.getElementById("meldenBereich");
  if (!bereich) return;

  const rahmen = inhalt => `
    <div class="melden-kasten">
      <h3 class="melden-titel">Benachrichtigungen</h3>
      ${inhalt}
      ${meldung ? `<p class="geraete-meldung">${sicher(meldung)}</p>` : ""}
    </div>`;

  const grund = Melden.hindernis();
  if (grund) {
    bereich.innerHTML = rahmen(`
      <p class="melden-hindernis">${sicher(grund)}</p>`);
    return;
  }

  bereich.innerHTML = rahmen(`<p class="filter-hinweis">Wird geprüft …</p>`);

  Melden.angemeldet().then(async an => {
    if (!an) {
      bereich.innerHTML = rahmen(`
        <div class="filter-knoepfe">
          <button type="button" class="knopf-schlicht knopf-betont" id="meldenEin">
            Benachrichtigungen einschalten
          </button>
        </div>`);
      return;
    }

    const anzahl = await Melden.anzahlGeraete();
    bereich.innerHTML = rahmen(`
      <p class="abgleich-stand abgleich-gut">
        Eingeschaltet auf diesem Gerät${anzahl > 1 ? ` · ${anzahl} Geräte insgesamt` : ""}
      </p>
      <label class="schalter-zeile">
        <span>Abendübersicht um 20 Uhr</span>
        <input type="checkbox" id="abendSchalter" role="switch"${abend.an ? " checked" : ""}>
      </label>
      <div class="filter-knoepfe">
        <button type="button" class="knopf-schlicht" id="meldenProbe">Probe schicken</button>
        <button type="button" class="knopf-schlicht knopf-gefahr" id="meldenAus">Ausschalten</button>
      </div>`);
  });
}

/* Schickt eine Probemeldung über den echten Weg.

   Bewusst NICHT über registration.showNotification() aus der Seite heraus:
   das würde zwar eine Mitteilung zeigen, aber nur beweisen, dass das Gerät
   Mitteilungen anzeigen kann. Die Frage ist eine andere – kommt eine
   Meldung an, die von außen losgeschickt wurde? Also geht die Probe
   denselben Weg wie der Ernstfall: über die Absenderfunktion bei Supabase
   und den Push-Dienst von Apple. */
function meldenProbeSchicken() {
  return fetch(ABGLEICH_URL + "/functions/v1/stundenplan-melden", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code: Abgleich.code(),
      titel: "Probe",
      text: "Wenn du das liest, funktionieren die Benachrichtigungen.",
      marke: "probe",
    }),
  }).then(a => a.json());
}

/* --- Das Formular für eigene Termine ------------------------------------

   Ein echtes <form> und keine lose Sammlung von Feldern. Das bringt drei
   Dinge geschenkt, die man sonst von Hand bauen müsste: die Pflichtfeld-
   Prüfung, das Absenden mit der Eingabetaste, und auf dem Handy die
   passende Tastatur samt Datums- und Uhrzeitrad.
   ---------------------------------------------------------------------- */

// Welcher Termin gerade im Formular steht, oder "" für einen neuen.
let formularKennung = "";

function terminFormularZeigen(kennung, vorgabeTag) {
  const fenster = document.getElementById("terminFormHintergrund");
  if (!fenster) return;

  const vorhandener = kennung ? terminZuEigenerKennung(kennung) : null;
  formularKennung = kennung || "";

  document.getElementById("terminFormTitel").textContent =
    vorhandener ? "Termin ändern" : "Neuer Termin";
  document.getElementById("formLoeschen").hidden = !vorhandener;

  const tag = vorhandener ? vorhandener.start.slice(0, 10)
                          : (vorgabeTag || tagesSchluessel(new Date()));

  document.getElementById("formTitel").value = vorhandener ? vorhandener.titel : "";
  document.getElementById("formDatum").value = tag;
  document.getElementById("formGanztags").checked = vorhandener
    ? Boolean(vorhandener.ganztags) : false;
  /* Voreinstellung für einen neuen Termin: die nächste volle Stunde.
     "Jetzt" wäre selten gemeint, Mitternacht nie. */
  const naechsteStunde = String(Math.min(23, new Date().getHours() + 1)).padStart(2, "0");
  document.getElementById("formVon").value = vorhandener
    ? vorhandener.start.slice(11, 16) : naechsteStunde + ":00";
  document.getElementById("formBis").value = vorhandener
    ? vorhandener.ende.slice(11, 16)
    : String(Math.min(23, new Date().getHours() + 2)).padStart(2, "0") + ":00";
  document.getElementById("formOrt").value = vorhandener ? vorhandener.ort : "";
  document.getElementById("formNotiz").value = vorhandener ? vorhandener.notiz : "";
  document.getElementById("formWichtig").checked = vorhandener
    ? Boolean(vorhandener.wichtig) : false;

  erinnerungAuswahlFuellen(vorhandener ? vorhandener.erinnerungVorgabe : "");
  zeitfelderUmschalten();
  fenster.hidden = false;

  // Auf dem Rechner gleich losschreiben können. Auf dem Handy nicht: dort
  // spränge die Tastatur hoch und verdeckte das halbe Formular.
  if (!SCHMALER_BILDSCHIRM.matches) {
    const feld = document.getElementById("formTitel");
    if (feld && feld.focus) feld.focus();
  }
}

function zeitfelderUmschalten() {
  const ganztags = document.getElementById("formGanztags").checked;
  document.getElementById("formZeiten").hidden = ganztags;
  /* Die Erinnerungsliste hängt daran: ohne Uhrzeit gibt es kein "15
     Minuten vorher". Deshalb wird sie hier mit umgestellt und nicht
     einmalig beim Öffnen. */
  erinnerungAuswahlFuellen();
  formErinnerungHinweisSetzen();
}

/* Füllt die Erinnerungsliste des Terminformulars.

   Ohne Argument bleibt die bisherige Auswahl stehen, soweit es sie in der
   neuen Liste noch gibt. Das ist der Fall, den man beim Umschalten auf
   "ganztägig" erlebt: "Am Vortag, 18:00" steht in beiden Listen und soll
   bleiben, "15 Minuten vorher" gibt es nur in einer und fällt weg. */
function erinnerungAuswahlFuellen(vorgabe) {
  const auswahl = document.getElementById("formErinnerung");
  if (!auswahl) return;

  const ganztags = document.getElementById("formGanztags").checked;
  const liste = ganztags ? ERINNERUNG_TAG : ERINNERUNG_UHRZEIT;
  const gewuenscht = vorgabe === undefined ? auswahl.value : (vorgabe || "");

  auswahl.innerHTML = liste.map(eintrag => `
    <option value="${eintrag[0]}"${
      eintrag[0] === gewuenscht ? " selected" : ""}>${eintrag[1]}</option>`).join("");

  // Stand dort etwas, das es jetzt nicht mehr gibt, greift keine Auswahl -
  // dann ausdrücklich auf "keine" stellen statt auf den ersten Eintrag.
  if (auswahl.value !== gewuenscht) auswahl.value = "";
}

/* Wie erinnerungHinweisSetzen() beim To-do, nur für das Terminformular.
   Zwei Funktionen für dasselbe sind unschön, aber die Felder heißen
   anders und der Bezug ist ein anderer: dort ein Tag, hier ein Zeitpunkt. */
function formErinnerungHinweisSetzen() {
  const hinweis = document.getElementById("formErinnerungHinweis");
  if (!hinweis) return;

  const auswahl = document.getElementById("formErinnerung");
  const ganztags = document.getElementById("formGanztags").checked;
  const tag = document.getElementById("formDatum").value;
  const von = document.getElementById("formVon").value;

  const bezug = ganztags ? tag : (tag && von ? tag + "T" + von : "");
  const zeitpunkt = erinnerungZeitpunkt(auswahl ? auswahl.value : "", bezug);
  if (!zeitpunkt) { hinweis.textContent = ""; return; }

  const vergangen = zeitpunkt < new Date().toISOString().slice(0, 16);
  hinweis.textContent = vergangen
    ? "Zeitpunkt schon vorbei."
    : "Meldet sich " + zeitpunktLesbar(zeitpunkt) + ".";
  hinweis.classList.toggle("erinnerung-vorbei", vergangen);
}

function terminFormularSpeichern() {
  const titel = document.getElementById("formTitel").value;
  const tag = document.getElementById("formDatum").value;
  const ganztags = document.getElementById("formGanztags").checked;
  const von = document.getElementById("formVon").value || "09:00";
  const bis = document.getElementById("formBis").value || "10:00";

  if (!titel.trim() || !tag) return false;

  terminSetzen(formularKennung || neueTerminKennung(), {
    titel: titel,
    // Ganztägig heißt hier: von Mitternacht bis kurz vor Mitternacht. So
    // bleibt die Form dieselbe wie bei allen anderen Terminen, und nur
    // das Feld "ganztags" entscheidet über die Darstellung.
    start: tag + "T" + (ganztags ? "00:00" : von),
    ende: tag + "T" + (ganztags ? "23:59" : bis),
    ganztags: ganztags,
    ort: document.getElementById("formOrt").value,
    notiz: document.getElementById("formNotiz").value,
    wichtig: document.getElementById("formWichtig").checked,
    erinnerungVorgabe: document.getElementById("formErinnerung").value,
  });

  document.getElementById("terminFormHintergrund").hidden = true;
  formularKennung = "";
  allesZeichnen();
  return true;
}

function terminFormVerbinden() {
  const fenster = document.getElementById("terminFormHintergrund");
  if (!fenster) return;

  document.getElementById("terminNeu").addEventListener("click", () => {
    /* Als Tag wird der Montag der angezeigten Woche genommen, nicht
       stur heute: blättert man in die nächste Woche und legt dort etwas
       an, ist fast nie der heutige Tag gemeint. Ist die laufende Woche
       zu sehen, bleibt es bei heute. */
    const heute = tagesSchluessel(new Date());
    // Im Monat genauso: der laufende Monat schlägt heute vor, jeder
    // andere seinen Ersten.
    if (ansicht === "monat") {
      const erster = tagesSchluessel(angezeigterMonat);
      terminFormularZeigen("", erster === tagesSchluessel(monatsAnfang(new Date())) ? heute : erster);
      return;
    }
    const montagDerAnsicht = tagesSchluessel(angezeigterMontag);
    const montagHeute = tagesSchluessel(montagDerWoche(new Date()));
    terminFormularZeigen("", montagDerAnsicht === montagHeute ? heute : montagDerAnsicht);
  });

  document.getElementById("terminFormSchliessen").addEventListener("click", () => {
    fenster.hidden = true;
    formularKennung = "";
  });
  fenster.addEventListener("click", ereignis => {
    if (ereignis.target === fenster) { fenster.hidden = true; formularKennung = ""; }
  });

  document.getElementById("formGanztags")
    .addEventListener("change", zeitfelderUmschalten);

  /* Die Hinweiszeile muss auf alles reagieren, was den Zeitpunkt
     verschiebt: Auswahl, Tag und Anfangszeit. */
  for (const feldName of ["formErinnerung", "formDatum", "formVon"]) {
    const feld = document.getElementById(feldName);
    if (feld) feld.addEventListener("change", formErinnerungHinweisSetzen);
  }

  document.getElementById("terminForm").addEventListener("submit", ereignis => {
    // Ohne das lädt der Browser die Seite neu und alles ist weg.
    ereignis.preventDefault();
    terminFormularSpeichern();
  });

  document.getElementById("formLoeschen").addEventListener("click", () => {
    if (!formularKennung) return;
    const vorhandener = terminZuEigenerKennung(formularKennung);
    if (!confirm("Termin „" + (vorhandener ? vorhandener.titel : "") + "“ löschen?")) return;
    // Leerer Titel löscht – dieselbe Regel wie bei Notizen und Aufgaben.
    terminSetzen(formularKennung, { titel: "", start: "" });
    fenster.hidden = true;
    formularKennung = "";
    allesZeichnen();
  });
}


/* Ein Code in der Adresse (…#code=ABCDE…) richtet das Gerät ein.

   Das ist der bequeme Weg vom ersten aufs zweite Gerät: Link kopieren,
   sich selbst schicken, antippen. Danach wird der Anhang aus der Adresse
   entfernt – er soll nicht im Verlauf oder in einem Lesezeichen landen.

   Steht schon ein anderer Code auf dem Gerät, wird gefragt. Ein Link, den
   jemand anders schickt, soll nicht unbemerkt deinen Code ersetzen. */
function codeAusAdresseUebernehmen() {
  const treffer = /[#&]code=([A-Za-z0-9-]+)/.exec(location.hash || "");
  if (!treffer) return false;

  const neuerCode = Abgleich.codeNormalisieren(treffer[1]);
  const alterCode = Abgleich.code();

  // Anhang in jedem Fall wegräumen, auch wenn der Code nicht übernommen wird.
  try { history.replaceState(null, "", location.pathname + location.search); }
  catch (fehler) { /* dann bleibt er eben stehen */ }

  if (!neuerCode || neuerCode === alterCode) return false;
  if (alterCode && !confirm(
        "Dieser Link richtet den Abgleich mit einem anderen Code ein.\n\n"
        + "Deine bisherigen Einträge bleiben erhalten und werden mit dem "
        + "neuen Gerät zusammengeführt. Übernehmen?")) {
    return false;
  }

  return Abgleich.codeSetzen(neuerCode);
}

/* --- Claude in den Einstellungen ------------------------------------------

   Der Planer ist ein Connector für Claude (claude.ai, Mac, iPhone): Claude
   kann darüber Termine, To-dos und Notizen lesen und anlegen. Hier:
   kurzen Verbindungscode erzeugen (für die Anmeldung in Claude), sehen,
   ob verbunden, trennen, und das Gedächtnis ansehen und ausmisten.
   Sichtbar nur für Räume, die der Server freigegeben hat. */
const CLAUDE_CONNECTOR = "https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/planer-mcp";
let claudeVerbindungscode = null;   // { code, bis }

function claudeAnfrage(aktion) {
  return fetch(CLAUDE_CONNECTOR + "/planer/" + aktion, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: Abgleich.code() }),
  }).then(a => a.json().then(inhalt => ({ status: a.status, inhalt })));
}

function claudeBereichZeichnen(meldung) {
  const bereich = document.getElementById("claudeBereich");
  if (!bereich) return;
  if (typeof Abgleich === "undefined" || !Abgleich.code() || typeof fetch !== "function") {
    bereich.innerHTML = "";
    return;
  }
  claudeAnfrage("status").then(({ status, inhalt }) => {
    if (status === 403) { bereich.innerHTML = ""; return; }
    const verbunden = inhalt && inhalt.verbindungen > 0;
    const code = claudeVerbindungscode && claudeVerbindungscode.bis > Date.now() ? claudeVerbindungscode.code : "";
    const liste = gedaechtnis.slice().sort((a, b) => a.angelegt - b.angelegt);
    bereich.innerHTML = `
      <h3 class="melden-titel">Claude</h3>
      <p class="abgleich-stand${verbunden ? " abgleich-gut" : ""}">${verbunden ? "Verbunden" : "Nicht verbunden"}</p>
      ${code ? `<div class="claude-code" aria-label="Verbindungscode">${sicher(code.slice(0, 4) + " " + code.slice(4))}</div>
                <p class="filter-hinweis">10 Minuten gültig</p>` : ""}
      <div class="filter-knoepfe">
        <button type="button" class="knopf-schlicht knopf-betont" id="claudeKopplung">Verbindungscode</button>
        <button type="button" class="knopf-schlicht" id="claudeAdresse">Adresse kopieren</button>
        ${verbunden ? `<button type="button" class="knopf-schlicht knopf-gefahr" id="claudeTrennen">Trennen</button>` : ""}
      </div>
      ${meldung ? `<p class="geraete-meldung">${sicher(meldung)}</p>` : ""}
      <h3 class="melden-titel claude-gedaechtnis-titel">Gedächtnis</h3>
      ${liste.length ? `<div class="claude-gedaechtnis">${liste.map(g => `
        <div class="modulnotiz">
          <span class="modulnotiz-text">${sicher(g.text)}</span>
          <button type="button" class="modulnotiz-weg" data-gedaechtnis-weg="${sicher(g.id)}"
                  aria-label="Vergessen">×</button>
        </div>`).join("")}</div>` : `<p class="filter-hinweis">Leer</p>`}`;
  }).catch(() => { bereich.innerHTML = ""; });
}

/* Der Knopf "Claude" oben im Kopf: sichtbar, sobald der Server sagt, dass
   dieser Raum sich mit Claude verbinden darf. Gemerkt wird das (mit dem
   Code), damit er beim nächsten Start sofort dasteht und nicht erst nach
   der Rückfrage auftaucht. */
const SPEICHER_CLAUDE_KNOPF = "stundenplan.claudeKnopf";

function claudeKnopfZeigen() {
  const knopf = document.getElementById("claudeFragen");
  if (!knopf || typeof Abgleich === "undefined") return;
  const code = Abgleich.code();
  let gemerkt = "";
  try { gemerkt = localStorage.getItem(SPEICHER_CLAUDE_KNOPF) || ""; } catch (fehler) { /* egal */ }
  knopf.hidden = !code || gemerkt !== code;
  if (!code || typeof fetch !== "function") return;
  claudeAnfrage("status").then(({ status }) => {
    const darf = status === 200;
    knopf.hidden = !darf;
    try {
      if (darf) localStorage.setItem(SPEICHER_CLAUDE_KNOPF, code);
      else localStorage.removeItem(SPEICHER_CLAUDE_KNOPF);
    } catch (fehler) { /* egal */ }
  }).catch(() => { /* ohne Netz bleibt es, wie es war */ });
}

function claudeBereichVerbinden() {
  const bereich = document.getElementById("claudeBereich");
  if (!bereich) return;
  bereich.addEventListener("click", async ereignis => {
    const ziel = ereignis.target && ereignis.target.closest
      ? ereignis.target.closest("button") : null;
    if (!ziel) return;
    const vergessen = ziel.getAttribute("data-gedaechtnis-weg");
    if (vergessen) { gedaechtnisEntfernen(vergessen); claudeBereichZeichnen(); return; }
    if (ziel.id === "claudeAdresse") {
      inZwischenablage(CLAUDE_CONNECTOR);
      claudeBereichZeichnen("Adresse kopiert.");
      return;
    }
    if (ziel.id === "claudeKopplung") {
      ziel.disabled = true;
      try {
        const { status, inhalt } = await claudeAnfrage("kopplung");
        if (status === 200 && inhalt.verbindungscode) {
          claudeVerbindungscode = { code: inhalt.verbindungscode, bis: Date.now() + 10 * 60 * 1000 };
          claudeBereichZeichnen();
        } else claudeBereichZeichnen("Ging nicht.");
      } catch (fehler) { claudeBereichZeichnen("Keine Verbindung."); }
      return;
    }
    if (ziel.id === "claudeTrennen") {
      if (!confirm("Claude vom Planer trennen?")) return;
      try { await claudeAnfrage("trennen"); claudeBereichZeichnen("Getrennt."); }
      catch (fehler) { claudeBereichZeichnen("Keine Verbindung."); }
    }
  });
}

function geraeteVerbinden() {
  const fenster = document.getElementById("geraeteHintergrund");
  if (!fenster) return;

  function oeffnen() {
    faecherBereichZeichnen();
    uniplanBereichZeichnen();
    aenderungenBereichZeichnen();
    geraeteZeichnen();
    meldenZeichnen();
    claudeBereichZeichnen();
    erinnerungsdienstZeichnen();
    themaZeichnen();
    fenster.hidden = false;
  }
  claudeBereichVerbinden();

  document.getElementById("geraeteOeffnen").addEventListener("click", oeffnen);
  document.getElementById("geraeteSchliessen").addEventListener("click", () => {
    fenster.hidden = true;
  });
  fenster.addEventListener("click", ereignis => {
    if (ereignis.target === fenster) fenster.hidden = true;
  });

  // Alle Knöpfe im Fenster über einen Zuhörer – der Inhalt wird ja bei
  // jeder Änderung neu gezeichnet, einzeln angehängte Zuhörer wären weg.
  document.getElementById("geraeteInhalt").addEventListener("click", ereignis => {
    const ziel = ereignis.target;
    if (!ziel || !ziel.id) return;

    if (ziel.id === "abgleichEin") {
      Abgleich.codeSetzen(Abgleich.codeErzeugen());
      pushNachziehen();
      geraeteZeichnen("Eingerichtet. Deine Einträge werden gerade hochgeladen.");
      Abgleich.sofort().then(() => { geraeteZeichnen(); allesZeichnen(); });
      meldenZeichnen();
      return;
    }

    if (ziel.id === "codeUebernehmen") {
      const feld = document.getElementById("codeFeld");
      if (!Abgleich.codeSetzen(feld ? feld.value : "")) {
        geraeteZeichnen("Der Code sieht nicht vollständig aus – er hat 25 Zeichen.");
        return;
      }
      geraeteZeichnen("Übernommen. Wird zusammengeführt …");
      pushNachziehen();
      Abgleich.sofort().then(() => { geraeteZeichnen(); allesZeichnen(); });
      meldenZeichnen();
      return;
    }

    if (ziel.id === "codeKopieren") {
      inZwischenablage(Abgleich.codeLesbar(Abgleich.code()))
        .then(geklappt => geraeteZeichnen(geklappt
          ? "Code kopiert." : "Kopieren ging nicht – markier ihn von Hand."));
      return;
    }

    if (ziel.id === "linkKopieren") {
      inZwischenablage(abgleichLink())
        .then(geklappt => geraeteZeichnen(geklappt
          ? "Link kopiert. Schick ihn dir aufs andere Gerät."
          : "Kopieren ging nicht – markier den Code von Hand."));
      return;
    }

    if (ziel.id === "kalenderAbo") {
      inZwischenablage(kalenderAdresse("https"))
        .then(geklappt => geraeteZeichnen(geklappt
          ? "Adresse kopiert. In der Kalender App: Ablage → Neues Kalenderabo."
          : "Kopieren ging nicht."));
      return;
    }

    if (ziel.id === "jetztAbgleichen") {
      geraeteZeichnen("Wird abgeglichen …");
      Abgleich.sofort().then(() => { geraeteZeichnen(); allesZeichnen(); });
      return;
    }

    if (ziel.id === "abgleichAus") {
      if (!confirm("Abgleich ausschalten?\n\n"
                   + "Die Einträge bleiben auf diesem Gerät und auch in der "
                   + "Ablage. Sie werden nur nicht mehr abgeglichen.")) return;
      Abgleich.codeLoeschen();
      geraeteZeichnen();
      meldenZeichnen();
      return;
    }
  });

  /* Die Knöpfe für Benachrichtigungen. Eigener Zuhörer, weil sie in einem
     eigenen Kasten stehen, der unabhängig neu gezeichnet wird. */
  const meldenBereich = document.getElementById("meldenBereich");
  if (meldenBereich) {
    meldenBereich.addEventListener("change", ereignis => {
      if (ereignis.target && ereignis.target.id === "abendSchalter") {
        abendSetzen(ereignis.target.checked);
      }
    });
    meldenBereich.addEventListener("click", async ereignis => {
      const ziel = ereignis.target;
      if (!ziel || !ziel.id) return;

      if (ziel.id === "meldenEin") {
        /* Ohne Umweg: Notification.requestPermission() verlangt eine
           unmittelbare Nutzerhandlung. Ein await davor, und der Browser
           lehnt stillschweigend ab. */
        const ergebnis = await Melden.einschalten();
        meldenZeichnen(ergebnis.meldung);
        return;
      }

      if (ziel.id === "meldenAus") {
        const ergebnis = await Melden.ausschalten();
        meldenZeichnen(ergebnis.meldung);
        return;
      }

      if (ziel.id === "meldenProbe") {
        ziel.disabled = true;
        try {
          const antwort = await meldenProbeSchicken();
          meldenZeichnen(antwort && antwort.zugestellt > 0
            ? "Probe verschickt – sie sollte gleich ankommen."
            : "Verschickt, aber kein Gerät hat sie angenommen: "
              + JSON.stringify(antwort));
        } catch (fehler) {
          meldenZeichnen("Probe ging nicht raus: " + (fehler && fehler.message || fehler));
        }
        return;
      }
    });
  }

  /* Ein Code-Link, der auf eine SCHON OFFENE Seite trifft.

     Beim Ausprobieren aufgefallen: tippt man den Link an, während die Seite
     bereits offen ist, lädt der Browser sie nicht neu – er tauscht nur den
     Anhang hinter dem Rautezeichen aus. starten() läuft dann kein zweites
     Mal, und der Code wird nie übernommen. Der Link wirkt wie kaputt.

     Genau der Fall ist der wahrscheinliche: die App liegt auf dem
     Home-Bildschirm oder in einem offenen Tab, und der Link kommt per
     Nachricht hinterher. */
  window.addEventListener("hashchange", () => {
    if (!codeAusAdresseUebernehmen()) return;
    geraeteZeichnen("Übernommen. Wird zusammengeführt …");
    fenster.hidden = false;
    Abgleich.sofort().then(() => { geraeteZeichnen(); allesZeichnen(); });
  });

}


/* -------------------------------------------------------------------------
   7. Start
   ------------------------------------------------------------------------- */

/* Zeichnet alles neu, was gerade zu sehen sein könnte. Die Reiterzahlen
   immer, denn die stehen über allen Bereichen. */
/* Gezeichnet wird nur der Bereich, der gerade zu sehen ist.

   Vorher baute jede Änderung und jeder Reiterwechsel alle fünf Bereiche
   neu auf, auch den Kalender mit seinem Nachmessen jedes Kästchens -
   obwohl man immer nur einen davon sieht. Jetzt merkt sich die App, welche
   versteckten Bereiche veraltet sind, und zeichnet sie erst, wenn man
   hinwechselt. */
const SEITEN_ZEICHNER = {
  start: () => { naechstenZeichnen(); startZeichnen(); },
  plan: () => wocheZeichnen(),
  training: () => trainingZeichnen(),
  zettel: () => zettelZeichnen(),
  todos: () => { erinnerungenZeichnen(); todosZeichnen(); },
};
// Am Anfang ist noch keiner gezeichnet, also sind alle veraltet.
const veralteteSeiten = new Set(["start", "plan", "training", "zettel", "todos"]);

function allesZeichnen() {
  for (const name of Object.keys(SEITEN_ZEICHNER)) {
    if (name === seite) { SEITEN_ZEICHNER[name](); veralteteSeiten.delete(name); }
    else veralteteSeiten.add(name);
  }
  // Das Tagesfenster kann über jedem Bereich offen sein.
  if (seite !== "plan" && tagesFensterSchluessel) tagesFensterZeichnen();
  verlaufZeichnen();
  reiterZahlenSetzen();
}


/* Wechselt den Bereich. Die drei Abschnitte liegen alle in der Seite und
   werden nur ein- und ausgeblendet – so bleibt der Wechsel sofort da, ohne
   Nachladen. */
/* --- Bewegung ------------------------------------------------------------

   Kleine Animationen, die sagen, was gerade passiert: ein neuer Bereich
   gleitet herein, die nächste Woche kommt von rechts, die vorige von
   links. Bewegt werden nur Deckkraft und Lage (transform), das rechnet
   die Grafikkarte, nicht der Prozessor; auf dem iPhone bleibt es flüssig.

   Ausgelöst wird nur bei einer Handlung: Reiter, Woche, Ansicht. NICHT
   beim Neuzeichnen nach einem Abgleich, der alle 90 Sekunden kommt -
   sonst würde die Liste ständig neu hereinflattern. Deshalb eine Klasse,
   die nach knapp einer Sekunde wieder verschwindet, statt Animationen,
   die jedes neu gezeichnete Element von selbst abspielt.

   Wer in den Bedienungshilfen "Bewegung reduzieren" eingeschaltet hat,
   bekommt nichts davon. */
const BEWEGUNG_REDUZIERT = (typeof window !== "undefined" && window.matchMedia)
  ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: true };

/* sibling-index() zählt die Geschwister selbst (Safari 26.2, Chrome 138).
   Ältere Browser bekommen die Nummer als --i an jedes Kind geschrieben. */
const STAFFEL_NATIV = typeof CSS !== "undefined" && typeof CSS.supports === "function"
  && CSS.supports("animation-delay: calc(sibling-index() * 1ms)");

function einblenden(element, art) {
  if (!element || !element.classList || BEWEGUNG_REDUZIERT.matches) return;
  const klasse = "bewegt-" + (art || "rein");
  element.classList.remove("bewegt-rein", "bewegt-vor", "bewegt-zurueck");
  if (!STAFFEL_NATIV) {
    Array.prototype.forEach.call(element.children || [], (kind, i) => {
      if (kind.style) kind.style.setProperty("--i", i + 1);
    });
  }
  // Einmal messen lassen, damit dieselbe Klasse die Animation neu startet.
  void element.offsetWidth;
  element.classList.add(klasse);
  clearTimeout(element.bewegtUhr);
  element.bewegtUhr = setTimeout(() => element.classList.remove(klasse), 900);
}

const SEITEN_INHALT = {
  start: "startInhalt", plan: "tage", training: "trainingInhalt",
  zettel: "seiteZettel", todos: "todoInhalt",
};

function seiteSetzen(neueSeite) {
  seite = neueSeite;
  try {
    localStorage.setItem(SPEICHER_SEITE, seite);
    localStorage.setItem(SPEICHER_SEITE_ZEIT, String(Date.now()));
  } catch (fehler) { /* dann startet die App eben wieder bei der Übersicht */ }

  const bereiche = {
    start: "seiteStart",
    plan: "seitePlan",
    training: "seiteTraining",
    zettel: "seiteZettel",
    todos: "seiteTodos",
  };
  for (const name of Object.keys(bereiche)) {
    const bereich = document.getElementById(bereiche[name]);
    if (bereich) bereich.hidden = name !== seite;
  }

  for (const knopf of document.querySelectorAll("[data-seite]")) {
    const aktiv = knopf.getAttribute("data-seite") === seite;
    knopf.classList.toggle("reiter-aktiv", aktiv);
    knopf.setAttribute("aria-selected", aktiv ? "true" : "false");
  }

  // Beim Öffnen nachfragen – trainingAbholen() lässt es, wenn der Stand frisch ist.
  if (seite === "training" || seite === "start") trainingAbholen(false);
  if (seite === "start") postAbholen(false);

  /* Nur den Bereich zeichnen, der jetzt erscheint - und auch den nur,
     wenn sich seit dem letzten Mal etwas geändert hat. Die Zeitangaben
     auf der Übersicht ("läuft", "in 20 Min.") veralten von selbst, die
     wird deshalb immer frisch gezeichnet. */
  /* Der Plan wird ebenfalls immer frisch gezeichnet: war er versteckt,
     konnte der Kalender nicht messen, wie viel Platz er hat. */
  if (veralteteSeiten.has(seite) || seite === "start" || seite === "plan") {
    veralteteSeiten.delete(seite);
    if (SEITEN_ZEICHNER[seite]) SEITEN_ZEICHNER[seite]();
  }
  verlaufZeichnen();
  reiterZahlenSetzen();
  einblenden(document.getElementById(SEITEN_INHALT[seite]));
}

/* Schaltet die Notiz-Knöpfe im Plan ein und aus. */
function bearbeitenUmschalten() {
  bearbeitenModus = !bearbeitenModus;
  // Beim Verlassen ein offenes Textfeld schließen, sonst bliebe es hängen.
  if (!bearbeitenModus) {
    offeneNotiz = null;
    if (offeneModulnotiz.indexOf("fenster:") !== 0) offeneModulnotiz = "";
  }

  const knopf = document.getElementById("bearbeitenSchalter");
  if (knopf) {
    knopf.textContent = bearbeitenModus ? "Fertig" : "Bearbeiten";
    knopf.classList.toggle("knopf-aktiv", bearbeitenModus);
  }
  wocheZeichnen();
}

function kopfZeichnen() {


  /* Wie alt der angezeigte Stand ist.

     Das ist mehr als Zierde: die Automatik bei GitHub führt Zeitplan-Termine
     nur "nach Möglichkeit" aus. Bleibt sie länger aus, soll man das sehen und
     nicht einem Plan vertrauen, der womöglich überholt ist. Ab einem halben
     Tag ohne Prüfung wird der Hinweis deutlich. */
  const geprueft = alsDatum(STUNDENPLAN.geprueftAm);
  const stundenHer = (new Date() - geprueft) / 3600000;

  let alter;
  if (stundenHer < 1) alter = "gerade eben geprüft";
  else if (stundenHer < 24) alter = "vor " + Math.round(stundenHer) + " Std. geprüft";
  else alter = "vor " + Math.round(stundenHer / 24) + " Tagen geprüft";

  const anzeige = document.getElementById("planStand");
  anzeige.textContent = alter + " · " + sichtbareTermine().length + " Termine";
  anzeige.classList.toggle("kopf-stand-alt", stundenHer >= 12);
  anzeige.title = "Zuletzt geprüft: " + zeitpunktLesbar(STUNDENPLAN.geprueftAm);
}

/* Schaltet zwischen Liste, Woche und Monat um und hebt den aktiven Knopf
   hervor. */
function ansichtSetzen(neueAnsicht) {
  // Woche und Monat aufeinander abstimmen, siehe monatZurWoche().
  if (neueAnsicht === "monat" && ansicht !== "monat") {
    angezeigterMonat = monatZurWoche(angezeigterMontag, new Date());
  } else if (neueAnsicht !== "monat" && ansicht === "monat") {
    angezeigterMontag = wocheZumMonat(angezeigterMonat, angezeigterMontag, new Date());
  }
  ansicht = neueAnsicht;
  try { localStorage.setItem(SPEICHER_ANSICHT, ansicht); }
  catch (fehler) { /* dann gilt die Wahl nur bis zum Neuladen */ }

  for (const knopf of document.querySelectorAll("[data-ansicht]")) {
    const aktiv = knopf.getAttribute("data-ansicht") === ansicht;
    knopf.classList.toggle("schalter-aktiv", aktiv);
    knopf.setAttribute("aria-pressed", aktiv ? "true" : "false");
  }

  /* Im Monat gibt es nichts zu "bearbeiten": dort öffnet jedes Tippen das
     Tagesfenster, und das hat seine Knöpfe immer. Der Schalter wäre ein
     Knopf, der nichts tut – die Klasse blendet ihn aus. */
  const planSeite = document.getElementById("seitePlan");
  if (planSeite && planSeite.classList) planSeite.classList.toggle("plan-monat", ansicht === "monat");
  const einheit = ansicht === "monat" ? "Monat" : "Woche";
  const zurueck = document.getElementById("wocheZurueck");
  const vor = document.getElementById("wocheVor");
  if (zurueck) zurueck.setAttribute("aria-label", einheit + " zurück");
  if (vor) vor.setAttribute("aria-label", einheit + " vor");

  wocheZeichnen();
  einblenden(document.getElementById("tage"));
}

/* Eine Woche oder einen Monat weiter (+1) oder zurück (-1), je nachdem,
   was gerade zu sehen ist. */
function planBlaettern(richtung) {
  if (ansicht === "monat") {
    angezeigterMonat = new Date(angezeigterMonat.getFullYear(),
                                angezeigterMonat.getMonth() + richtung, 1);
  } else {
    angezeigterMontag = tageDazu(angezeigterMontag, 7 * richtung);
  }
}

/* Hängt alles an, was zum Notizbuch gehört.

   Wie überall in dieser App laufen die Knöpfe über einen einzigen Zuhörer
   je Bereich und nicht über einen je Knopf: der Inhalt wird bei jeder
   Änderung neu gezeichnet, einzeln angehängte Zuhörer wären danach weg. */
function zettelVerbinden() {
  const liste = document.getElementById("zettelListe");
  if (liste) {
    liste.addEventListener("click", ereignis => {
      if (zettelKlickSperre) return;
      const ziel = ereignis.target && ereignis.target.closest
        ? ereignis.target.closest("#zettelFilterWeg,#zettelVersteckteUmschalten,[data-zettel-anheften],"
                                  + "[data-zettel-ausblenden],[data-zettel-oeffnen]") : null;
      if (!ziel) return;
      if (ziel.id === "zettelVersteckteUmschalten") {
        zettelVersteckteZeigen = !zettelVersteckteZeigen;
        zettelZeichnen();
        return;
      }
      const ausblenden = ziel.getAttribute("data-zettel-ausblenden");
      if (ausblenden) {
        zettelAusblendenUmschalten(ausblenden);
        zettelZeichnen();
        startZeichnen();
        return;
      }
      const anheften = ziel.getAttribute("data-zettel-anheften");
      if (anheften) {
        zettelAnheftenUmschalten(anheften);
        zettelZeichnen();
        startZeichnen();
        return;
      }
      if (ziel.id === "zettelFilterWeg") {
        zettelFilter = "";
        zettelZeichnen();
        return;
      }
      zettelFensterZeigen(ziel.getAttribute("data-zettel-oeffnen"));
    });

    /* Die Karten sind Knöpfe (role="button"), also müssen sie sich auch
       mit der Tastatur öffnen lassen – sonst kommt man mit Tab hin, aber
       nicht hinein. Dieselbe Überlegung wie bei den Kalenderkästchen. */
    liste.addEventListener("keydown", ereignis => {
      if (ereignis.key !== "Enter" && ereignis.key !== " ") return;
      const karte = ereignis.target.closest
        ? ereignis.target.closest("[data-zettel-oeffnen]") : null;
      if (!karte) return;
      ereignis.preventDefault();
      zettelFensterZeigen(karte.getAttribute("data-zettel-oeffnen"));
    });
  }

  if (liste) zettelZiehenVerbinden(liste);

  // --- Einkaufszettel ---
  const einkaufForm = document.getElementById("einkaufForm");
  if (einkaufForm) {
    einkaufForm.addEventListener("submit", ereignis => {
      ereignis.preventDefault();
      const feld = document.getElementById("einkaufFeld");
      if (einkaufHinzufuegen(feld.value)) {
        feld.value = "";
        einkaufZeichnen();
      }
      // Die Tastatur bleibt offen: meistens kommt gleich der nächste Artikel.
      feld.focus();
    });
  }
  // Ein Tipp auf den Kopf klappt den Zettel auf oder zu.
  const einkaufKopf = document.querySelector("#einkaufKarte .start-karte-kopf");
  if (einkaufKopf) {
    einkaufKlappen(einkaufIstZu());
    einkaufKopf.addEventListener("click", () => {
      einkaufKlappen(!document.getElementById("einkaufKarte").classList.contains("einkauf-zu"));
    });
  }

  const einkaufListe = document.getElementById("einkaufListe");
  if (einkaufListe) {
    einkaufListe.addEventListener("click", ereignis => {
      const ziel = ereignis.target && ereignis.target.closest
        ? ereignis.target.closest("[data-einkauf-haken],[data-einkauf-weg],#einkaufGekaufteWeg") : null;
      if (!ziel) return;
      const haken = ziel.getAttribute("data-einkauf-haken");
      const weg = ziel.getAttribute("data-einkauf-weg");
      if (haken) einkaufUmschalten(haken);
      else if (weg) einkaufEntfernen([weg]);
      else einkaufEntfernen(einkaufSortiert().gekauft.map(p => p.id));
      einkaufZeichnen();
    });
  }

  const suchfeld = document.getElementById("zettelSuchfeld");
  if (suchfeld) {
    suchfeld.addEventListener("input", () => {
      zettelSuche = suchfeld.value;
      zettelZeichnen();
    });
  }

  const neuKnopf = document.getElementById("zettelNeu");
  if (neuKnopf) {
    neuKnopf.addEventListener("click", () => {
      /* Wird gerade nach einem Modul gefiltert, bekommt die neue Notiz
         dieses Modul gleich mit. Man ist ja offensichtlich dabei, sich
         etwas dazu zu notieren. */
      zettelFensterZeigen("", zettelFilter ? [zettelFilter] : []);
    });
  }

  const fenster = document.getElementById("zettelHintergrund");
  if (fenster) {
    document.getElementById("zettelSchliessen")
      .addEventListener("click", zettelFensterSchliessen);
    fenster.addEventListener("click", ereignis => {
      if (ereignis.target === fenster) zettelFensterSchliessen();
    });

    /* Jede Eingabe in Überschrift oder Text stößt das Speichern an. Der
       Zuhörer hängt am Kasten drumherum, der bleibt – die Felder selbst
       werden beim Verknüpfen neu gezeichnet. */
    document.getElementById("zettelInhalt").addEventListener("input", ereignis => {
      const feld = ereignis.target;
      if (feld && (feld.id === "zettelTitel" || feld.id === "zettelFeld")) {
        const vermerk = document.getElementById("zettelGesichert");
        if (vermerk) vermerk.textContent = "";
        zettelAutomatischSichern();
      }
    });
    document.getElementById("zettelInhalt").addEventListener("change", ereignis => {
      if (ereignis.target && (ereignis.target.id === "zettelWichtig"
                              || ereignis.target.id === "zettelAngeheftet")) {
        zettelSichernUndMelden();
      }
    });

    document.getElementById("zettelInhalt").addEventListener("click", ereignis => {
      const ziel = ereignis.target && ereignis.target.closest
        ? ereignis.target.closest("#verweisNeu,#zettelLoeschen,"
                                  + "[data-verweis-weg],[data-verweis-oeffnen],"
                                  + "[data-zettel-oeffnen]") : null;
      if (!ziel) return;

      if (ziel.id === "verweisNeu") {
        // Vor dem zweiten Fenster retten, was im Textfeld steht.
        zettelWerteLesen();
        verweisFensterZeigen();
        return;
      }

      if (ziel.id === "zettelLoeschen") {
        if (!confirm("Diese Notiz löschen?\n\n"
                     + "Sie verschwindet auch auf deinen anderen Geräten.")) return;
        // Eine noch ausstehende Sicherung würde die Notiz sonst gleich
        // wieder anlegen.
        if (zettelSicherungsmarke) {
          clearTimeout(zettelSicherungsmarke);
          zettelSicherungsmarke = null;
        }
        zettelSetzen(offenerZettel, { text: "", verweise: [] });
        offenerZettel = "";
        fenster.hidden = true;
        allesZeichnen();
        return;
      }

      const wegzunehmen = ziel.getAttribute("data-verweis-weg");
      if (wegzunehmen) { verweisUmschalten(wegzunehmen); return; }

      const zuFolgen = ziel.getAttribute("data-verweis-oeffnen");
      if (zuFolgen) { verweisFolgen(zuFolgen); return; }

      const rueckverweis = ziel.getAttribute("data-zettel-oeffnen");
      if (rueckverweis) {
        zettelSichern();
        zettelFensterZeigen(rueckverweis);
      }
    });
  }

  const auswahl = document.getElementById("verweisHintergrund");
  if (auswahl) {
    document.getElementById("verweisSchliessen").addEventListener("click", () => {
      auswahl.hidden = true;
    });
    auswahl.addEventListener("click", ereignis => {
      if (ereignis.target === auswahl) auswahl.hidden = true;
    });

    const feld = document.getElementById("verweisSuchfeld");
    if (feld) {
      feld.addEventListener("input", () => {
        verweisSuche = feld.value;
        verweisListeZeichnen();
      });
    }

    document.getElementById("verweisListe").addEventListener("click", ereignis => {
      const ziel = ereignis.target && ereignis.target.closest
        ? ereignis.target.closest("[data-verweis-waehlen]") : null;
      if (!ziel) return;
      verweisUmschalten(ziel.getAttribute("data-verweis-waehlen"));
    });
  }

  // Hell und dunkel: die drei Knöpfe im ⚙-Fenster.
  const themaBereich = document.getElementById("themaBereich");
  if (themaBereich) {
    themaBereich.addEventListener("click", ereignis => {
      const ziel = ereignis.target && ereignis.target.closest
        ? ereignis.target.closest("[data-thema]") : null;
      if (!ziel) return;
      themaSetzen(ziel.getAttribute("data-thema"));
    });
  }

  /* Steht die Wahl auf "Automatisch", muss ein Wechsel am Gerät sofort
     ankommen – am iPhone etwa, wenn die Zeitschaltung abends umstellt.
     Ohne das hier bliebe die App hell, bis man sie neu lädt. */
  if (window.matchMedia) {
    const dunkelAbfrage = window.matchMedia("(prefers-color-scheme: dark)");
    const reagieren = () => { if (thema === "auto") themaAnwenden(); };
    if (dunkelAbfrage.addEventListener) {
      dunkelAbfrage.addEventListener("change", reagieren);
    } else if (dunkelAbfrage.addListener) {
      dunkelAbfrage.addListener(reagieren);
    }
  }
}


function knoepfeVerbinden() {
  // Alle Notiz-Knöpfe laufen über diesen einen Zuhörer, siehe notizKlick().
  // Er hängt an beiden Bereichen, in denen Notizen vorkommen.
  document.getElementById("tage").addEventListener("click", notizKlick);

  // Das Tagesfenster des Kalenders: dieselben Knöpfe wie die Liste.
  const tagFenster = document.getElementById("tagHintergrund");
  if (tagFenster) {
    document.getElementById("tagInhalt").addEventListener("click", notizKlick);
    document.getElementById("tagSchliessen").addEventListener("click", tagesFensterSchliessen);
    tagFenster.addEventListener("click", ereignis => {
      if (ereignis.target === tagFenster) tagesFensterSchliessen();
    });
  }
  document.getElementById("todoInhalt").addEventListener("click", notizKlick);
  document.getElementById("seiteStart").addEventListener("click", startKlick);
  const trainingBereich = document.getElementById("seiteTraining");
  trainingBereich.addEventListener("click", ereignis => {
    const ziel = ereignis.target && ereignis.target.closest
      ? ereignis.target.closest("[data-training-neu],[data-training-verlauf],[data-training-typ],"
          + "[data-training-ziel],[data-training-jahr],[data-training-monat],[data-training-tag]")
      : null;
    if (!ziel) return;
    if (ziel.hasAttribute("data-training-neu")) { trainingAbholen(true); return; }
    if (ziel.hasAttribute("data-training-verlauf")) {
      trainingVerlaufOffen = !trainingVerlaufOffen;
      trainingZeichnen();
      window.scrollTo(0, 0);
      return;
    }
    if (ziel.hasAttribute("data-training-tag")) {
      // Nur die Zeile darunter ändern, der Kalender bleibt stehen.
      for (const alt of trainingBereich.querySelectorAll(".tk-gewaehlt")) alt.classList.remove("tk-gewaehlt");
      ziel.classList.add("tk-gewaehlt");
      document.getElementById("trainingTagInfo").textContent = ziel.getAttribute("data-training-tag");
      return;
    }
    for (const [name, tun] of [
      ["data-training-ziel", wert => wochenzielSetzen(wochenziel.ziel + wert)],
      ["data-training-jahr", wert => { trainingKalenderJahr = wert; }],
      ["data-training-monat", wert => { trainingRueckblickVersatz = wert; }],
    ]) {
      if (!ziel.hasAttribute(name)) continue;
      const beschriftung = ziel.getAttribute("aria-label");
      tun(Number(ziel.getAttribute(name)));
      trainingZeichnen();
      /* Das Neuzeichnen ersetzt den Knopf. Ohne das hier verlöre man mit
         der Tastatur nach jedem Tippen die Stelle. */
      const neu = [...trainingBereich.querySelectorAll("[" + name + "]")]
        .find(k => k.getAttribute("aria-label") === beschriftung);
      if (neu && !neu.disabled) neu.focus({ preventScroll: true });
      return;
    }
    trainingFilterTyp = ziel.getAttribute("data-training-typ") || "";
    trainingZeichnen();
  });
  trainingBereich.addEventListener("change", ereignis => {
    if (!ereignis.target || ereignis.target.id !== "trainingMuskel") return;
    trainingFilterMuskel = ereignis.target.value;
    trainingZeichnen();
  });

  /* Die Übersicht altert: "Läuft gerade" stimmt eine Stunde später nicht
     mehr. Einmal pro Minute neu zeichnen, aber nur, wenn man sie auch
     sieht – im Hintergrund wäre das verschenkter Akku. Zurück im
     Vordergrund sorgt der Abgleich ohnehin für ein Neuzeichnen, und für
     den Fall ohne Abgleich hängt hier ein eigener Zuhörer. */
  function uebersichtAuffrischen() {
    if (document.visibilityState === "hidden") return;
    jetztLinieVerschieben();
    if (seite === "start" || seite === "training") trainingAbholen(false);
    if (seite === "start") postAbholen(false);
    if (seite !== "start") return;
    naechstenZeichnen();
    startZeichnen();
  }
  setInterval(uebersichtAuffrischen, 60 * 1000);
  document.addEventListener("visibilitychange", uebersichtAuffrischen);

  for (const knopf of document.querySelectorAll("[data-seite]")) {
    knopf.addEventListener("click", () => {
      seiteSetzen(knopf.getAttribute("data-seite"));
    });
  }

  document.getElementById("bearbeitenSchalter")
    .addEventListener("click", bearbeitenUmschalten);

  /* Frisch laden erzwingen.

     Ein einfaches Neuladen genügt nicht: der Browser darf jede Datei zehn
     Minuten behalten, auf dem Home-Bildschirm oft länger. Rufen wir dagegen
     dieselbe Seite mit einem neuen Anhängsel auf, gilt sie als andere
     Adresse und wird komplett neu geholt. */
  const neuLadenKnopf = document.getElementById("neuLaden");
  if (neuLadenKnopf) {
    neuLadenKnopf.addEventListener("click", () => {
      location.href = location.pathname + "?frisch=" + Date.now();
    });
  }

  /* Wechselt der Bildschirm die Größenklasse – Handy gedreht, Fenster
     verkleinert –, gilt eine andere Stundenhöhe. Die steckt in festen
     Pixelwerten im HTML, also muss neu gezeichnet werden. matchMedia meldet
     sich genau beim Überschreiten der Grenze und nicht bei jedem Pixel. */
  if (SCHMALER_BILDSCHIRM.addEventListener) {
    SCHMALER_BILDSCHIRM.addEventListener("change", wocheZeichnen);
  } else if (SCHMALER_BILDSCHIRM.addListener) {
    // Ältere Safari-Fassungen kennen nur diesen Weg.
    SCHMALER_BILDSCHIRM.addListener(wocheZeichnen);
  }

  /* Und bei jeder anderen Größenänderung neu nachmessen.

     matchMedia oben meldet sich nur beim Überschreiten der 520 Bildpunkte.
     Zieht man am Rechner das Fenster von 1400 auf 700 schmaler, passiert
     dort nichts – die Kalenderkästchen werden schmaler, die Zeilenzahl aus
     kalenderTexteAnpassen() stammt aber noch von vorher. Ein volles
     Neuzeichnen braucht es dafür nicht, nur ein neues Ausmessen. */
  let messmarke = null;
  let bahnenZuletzt = monatBahnen();
  window.addEventListener("resize", () => {
    // Im Monat ändert sich nur etwas, wenn die Breite die Grenze kreuzt,
    // ab der ein Streifen mehr in den Tag passt.
    if (ansicht === "monat" && seite === "plan" && monatBahnen() !== bahnenZuletzt) {
      bahnenZuletzt = monatBahnen();
      wocheZeichnen();
    }
    if (ansicht !== "kalender" || seite !== "plan") return;
    if (messmarke) clearTimeout(messmarke);
    // Ist das Fenster höher oder niedriger geworden, passt die
    // Stundenhöhe nicht mehr: neu zeichnen. Sonst reicht neu messen.
    messmarke = setTimeout(() => {
      if (kalenderHoeheAnpassen()) wocheZeichnen();
      else kalenderTexteAnpassen();
    }, 150);
  });

  for (const knopf of document.querySelectorAll("[data-ansicht]")) {
    knopf.addEventListener("click", () => {
      ansichtSetzen(knopf.getAttribute("data-ansicht"));
    });
  }

  document.getElementById("wocheZurueck").addEventListener("click", () => {
    planBlaettern(-1);
    wocheZeichnen();
    einblenden(document.getElementById("tage"), "zurueck");
  });

  document.getElementById("wocheVor").addEventListener("click", () => {
    planBlaettern(1);
    wocheZeichnen();
    einblenden(document.getElementById("tage"), "vor");
  });

  document.getElementById("wocheHeute").addEventListener("click", () => {
    angezeigterMontag = montagDerWoche(new Date());
    angezeigterMonat = monatsAnfang(new Date());
    /* Wer auf "Heute" tippt, will heute oben sehen - auch wenn er die
       vergangenen Tage vorhin aufgeklappt hatte. */
    vergangeneOffenFuer = "";
    wocheZeichnen();
    einblenden(document.getElementById("tage"), "rein");
  });

  const fenster = document.getElementById("filterHintergrund");

  // Geöffnet wird die Fächerauswahl aus den Einstellungen, siehe
  // faecherBereichZeichnen(). Beim Schließen dort die Zahl nachziehen.
  function fensterSchliessen() {
    fenster.hidden = true;
    faecherBereichZeichnen();
  }

  document.getElementById("faecherBereich").addEventListener("click", ereignis => {
    const gruppenKnopf = ereignis.target && ereignis.target.closest
      && ereignis.target.closest("[data-gruppe-titel]");
    if (gruppenKnopf) {
      gruppeSetzen(gruppenKnopf.dataset.gruppeTitel, gruppenKnopf.dataset.gruppe);
      faecherBereichZeichnen();
      allesZeichnen();
      return;
    }
    if (!ereignis.target || ereignis.target.id !== "faecherOeffnen") return;
    filterZeichnen();
    fenster.hidden = false;
  });

  document.getElementById("filterSchliessen").addEventListener("click", fensterSchliessen);

  const verlaufFenster = document.getElementById("verlaufHintergrund");
  document.getElementById("aenderungenBereich").addEventListener("click", ereignis => {
    if (ereignis.target && ereignis.target.id === "verlaufOeffnen") verlaufFensterZeigen();
  });
  document.getElementById("verlaufSchliessen").addEventListener("click", () => {
    verlaufFenster.hidden = true;
  });
  verlaufFenster.addEventListener("click", ereignis => {
    if (ereignis.target === verlaufFenster) verlaufFenster.hidden = true;
  });

  // Ein Klick neben das Fenster schließt es ebenfalls.
  fenster.addEventListener("click", ereignis => {
    if (ereignis.target === fenster) fensterSchliessen();
  });

  /* Post: Mail antippen zeigt sie ganz, Postfach- und Gruppenknöpfe
     filtern - die Postfächer auch schon in der Karte auf der Übersicht. */
  const postFenster = document.getElementById("postHintergrund");
  if (postFenster) {
    document.getElementById("postSchliessen").addEventListener("click", postFensterSchliessen);
    postFenster.addEventListener("click", ereignis => {
      if (ereignis.target === postFenster) postFensterSchliessen();
    });
  }
  document.addEventListener("click", ereignis => {
    const ziel = ereignis.target && ereignis.target.closest
      ? ereignis.target.closest("[data-post-oeffnen],[data-post-filter],[data-post-fach],[data-post-mail],[data-post-gelesen]") : null;
    if (!ziel) return;
    const imFenster = postFenster && !postFenster.hidden;
    if (ziel.hasAttribute("data-post-mail")) { postMailKnopf(ziel.getAttribute("data-post-mail")); return; }
    if (ziel.hasAttribute("data-post-oeffnen")) { postMailZeigen(ziel.getAttribute("data-post-oeffnen")); return; }
    if (ziel.hasAttribute("data-post-gelesen")) {
      if (ziel.getAttribute("data-post-gelesen") === "alle") postAlleGelesen();
      else if (postVorher) { postGesehenSpeichern(postVorher); postVorher = null; }
      if (imFenster) postFensterZeichnen(); else startZeichnen();
      return;
    }
    if (ziel.hasAttribute("data-post-fach")) {
      postFach = ziel.getAttribute("data-post-fach");
      postVorher = null;
      if (imFenster) postFensterZeichnen(); else startZeichnen();
      return;
    }
    const filter = ziel.getAttribute("data-post-filter");
    if (imFenster) { postFilter = filter; postFensterZeichnen(); }
    else postFensterZeigen(filter);
  });

  /* Modulnotizen: "+ Notiz", × und das Eingabefeld. Ein Zuhörer für die
     ganze Seite, weil dieselben Knöpfe in der Liste, im Tagesfenster und
     im Terminfenster stehen. Danach wird neu gezeichnet, wo sie stehen:
     das Terminfenster, wenn es offen ist, und der Rest wie immer. */
  function nachModulnotiz() {
    const ort = offeneModulnotiz;
    const fensterTermin = document.getElementById("terminHintergrund");
    if (fensterTermin && !fensterTermin.hidden && terminFensterKennung) {
      terminFensterZeigen(terminFensterKennung);
    }
    allesZeichnen();
    if (ort) modulnotizFeldAktivieren();
  }
  document.addEventListener("click", ereignis => {
    const ziel = ereignis.target && ereignis.target.closest
      ? ereignis.target.closest("[data-modulnotiz-neu],[data-modulnotiz-weg]") : null;
    if (!ziel) return;
    const neu = ziel.getAttribute("data-modulnotiz-neu");
    if (neu) offeneModulnotiz = neu;
    else modulnotizEntfernen(ziel.getAttribute("data-modulnotiz-weg"));
    nachModulnotiz();
  });
  document.addEventListener("submit", ereignis => {
    const form = ereignis.target;
    if (!form || !form.getAttribute || !form.hasAttribute("data-modulnotiz-form")) return;
    ereignis.preventDefault();
    const feld = form.querySelector(".modulnotiz-feld");
    // Leer abgeschickt heißt: fertig, Feld zu.
    if (!modulnotizHinzufuegen(form.getAttribute("data-modulnotiz-form"), feld ? feld.value : "")) {
      offeneModulnotiz = "";
    }
    nachModulnotiz();
  });
  document.addEventListener("keydown", ereignis => {
    if (ereignis.key === "Escape" && ereignis.target && ereignis.target.classList
        && ereignis.target.classList.contains("modulnotiz-feld")) {
      offeneModulnotiz = "";
      nachModulnotiz();
    }
  });

  /* Das Detailfenster eines Kalendertermins. Geöffnet wird es in
     notizKlick(), geschlossen hier. */
  const terminFenster = document.getElementById("terminHintergrund");
  if (terminFenster) {
    document.getElementById("terminSchliessen").addEventListener("click", () => {
      terminFenster.hidden = true;
    });
    terminFenster.addEventListener("click", ereignis => {
      if (ereignis.target === terminFenster) terminFenster.hidden = true;
    });
    document.getElementById("terminInhalt").addEventListener("click", ereignis => {
      const ziel = ereignis.target.closest
        ? ereignis.target.closest("[data-notiz-bearbeiten],[data-termin-bearbeiten],"
                                  + "[data-zettel-oeffnen],[data-zettel-neu],"
                                  + "[data-zettel-fach],[data-todo-haken]") : null;
      if (!ziel) return;

      // Das To-do am Termin abhaken, ohne das Fenster zu verlassen.
      const zuHaken = ziel.getAttribute("data-todo-haken");
      if (zuHaken) {
        erledigtUmschalten(zuHaken);
        allesZeichnen();
        terminFensterZeigen(zuHaken);
        return;
      }

      // Eine verknüpfte Notiz öffnen.
      const zuOeffnen = ziel.getAttribute("data-zettel-oeffnen");
      if (zuOeffnen) {
        terminFenster.hidden = true;
        zettelFensterZeigen(zuOeffnen);
        return;
      }

      // Eine neue Notiz, schon verknüpft mit Termin oder Modul.
      const neueNotiz = ziel.getAttribute("data-zettel-neu");
      if (neueNotiz) {
        terminFenster.hidden = true;
        zettelFensterZeigen("", [neueNotiz]);
        return;
      }

      // Alle Notizen des Moduls im Notizbereich zeigen.
      const zumFach = ziel.getAttribute("data-zettel-fach");
      if (zumFach) {
        terminFenster.hidden = true;
        zettelFilterSetzen("fach:" + zumFach);
        return;
      }

      const eigener = ziel.getAttribute("data-termin-bearbeiten");
      if (eigener) {
        terminFenster.hidden = true;
        terminFormularZeigen(eigener);
        return;
      }
      /* To-do anlegen oder ändern: im Tagesfenster, am Termin selbst –
         genau wie in der Listenansicht. Früher sprang dieser Knopf in die
         Listenansicht und warf einen aus dem Kalender. */
      const zuBearbeiten = ziel.getAttribute("data-notiz-bearbeiten");
      const termin = terminZuKennung(zuBearbeiten);
      terminFenster.hidden = true;
      if (termin) tagesFensterZeigen(tagesSchluessel(termin.start), zuBearbeiten);
    });
  }

  /* Die Kalenderkästchen sind Knöpfe (role="button"), also müssen sie sich
     auch mit der Tastatur bedienen lassen – sonst kommt man mit Tab hin,
     aber nicht hinein. */
  document.getElementById("tage").addEventListener("keydown", ereignis => {
    if (ereignis.key !== "Enter" && ereignis.key !== " ") return;
    const kasten = ereignis.target.closest
      ? ereignis.target.closest("[data-termin]") : null;
    if (!kasten) return;
    ereignis.preventDefault();
    terminFensterZeigen(kasten.getAttribute("data-termin"));
  });

  document.getElementById("filterAlle").addEventListener("click", () => {
    abgewaehlteFaecher = new Set();
    filterSpeichern();
    filterZeichnen();
    allesZeichnen();
  });

  document.getElementById("filterKeine").addEventListener("click", () => {
    abgewaehlteFaecher = new Set(STUNDENPLAN.termine.map(t => t.titel));
    filterSpeichern();
    filterZeichnen();
    allesZeichnen();
  });
}

function starten() {
  if (typeof STUNDENPLAN === "undefined") {
    document.querySelector("main").innerHTML = `<p class="leer-text">
      Noch keine Daten. Führe einmal <code>python3 abgleich.py</code> aus.
    </p>`;
    return;
  }

  // Erst jetzt sind die Daten da – also erst jetzt die Voreinstellung setzen
  // und die gespeicherte Auswahl laden.
  NICHT_BELEGTE_FAECHER = STUNDENPLAN.nichtBelegteFaecher || [];
  NICHT_BELEGTE_GRUPPEN = STUNDENPLAN.nichtBelegteGruppen || [];
  /* Einmalige Sicherung, bevor die neue Fassung zum ersten Mal schreibt.

     Sie kostet ein paar Kilobyte und liegt unangetastet daneben. Sollte
     beim Umstieg auf eigene Termine etwas schieflaufen, steht hier noch
     genau der Stand, den die vorige Fassung hinterlassen hat. */
  try {
    if (!localStorage.getItem(SPEICHER_SICHERUNG)) {
      localStorage.setItem(SPEICHER_SICHERUNG, JSON.stringify({
        angelegtAm: new Date().toISOString(),
        notizen: localStorage.getItem(SPEICHER_NOTIZEN),
        aufgaben: localStorage.getItem(SPEICHER_AUFGABEN),
        grabsteine: localStorage.getItem(SPEICHER_GRABSTEINE),
      }));
    }
  } catch (fehler) { /* dann eben ohne – der Abgleich hat ohnehin eine Kopie */ }

  notizen = notizenLaden();
  aufgaben = aufgabenLaden();
  grabsteine = grabsteineLaden();
  eigeneTermine = eigeneTermineLaden();
  zettel = zettelLaden();
  einkauf = einkaufLaden();
  modulnotizen = modulnotizenLaden();
  gedaechtnis = gedaechtnisLaden();
  erinnerungen = erinnerungenLaden();
  abgewaehlteFaecher = filterLaden();
  training = trainingLaden();
  post = postLaden();
  if (training) trainingZustand = "ok";
  uniplan = uniplanLaden();
  abend = abendLaden();
  wochenziel = wochenzielLaden();
  gruppenWahl = gruppenLaden();

  /* Das Thema steht schon am <html>, gesetzt vom kurzen Skript im Kopf der
     index.html. Hier wird es nur noch in die Variable geholt, damit der
     Schalter im ⚙-Fenster den richtigen Knopf hervorhebt – und einmal neu
     angewendet, weil erst jetzt das Stilblatt geladen ist und die
     Statusleistenfarbe ausgelesen werden kann. */
  thema = themaLaden();
  themaAnwenden();

  // Ein Code in der Adresse muss vor Abgleich.einrichten() gelesen werden –
  // sonst startet der Abgleich noch mit dem alten Code oder gar keinem.
  codeAusAdresseUebernehmen();

  try {
    const gemerkt = localStorage.getItem(SPEICHER_ANSICHT);
    if (gemerkt === "kalender" || gemerkt === "liste" || gemerkt === "monat") ansicht = gemerkt;

    /* Der zuletzt offene Reiter gilt nur, wenn das kurz her ist – siehe
       ZURUECK_ZUR_UEBERSICHT_NACH. Fehlt die Zeit, stammt der Eintrag aus
       der Fassung vor der Übersicht; auch dann geht es dort los. */
    seite = startseiteWaehlen(localStorage.getItem(SPEICHER_SEITE),
                              localStorage.getItem(SPEICHER_SEITE_ZEIT), Date.now());
  } catch (fehler) { /* dann bleibt es bei Liste und Übersicht */ }

  kopfZeichnen();
  knoepfeVerbinden();
  geraeteVerbinden();
  terminFormVerbinden();
  zettelVerbinden();
  erinnerungenVerbinden();
  uniplanVerbinden();
  // ansichtSetzen hebt den richtigen Ansichts-Knopf hervor, seiteSetzen den
  // richtigen Reiter – und ruft am Ende allesZeichnen() auf. Deshalb steht
  // hier kein weiterer Zeichen-Aufruf.
  ansichtSetzen(ansicht);
  reiterSichtbarkeitSetzen();
  seiteSetzen(seite);

  /* Und erst jetzt der Abgleich: er darf nicht loslaufen, bevor notizen,
     aufgaben und grabsteine geladen sind. Täte er es, sammelte er einen
     leeren Stand ein – und würde damit in der Ablage alles überschreiben. */
  Abgleich.einrichten({
    sammeln: abgleichSammeln,
    uebernehmen: abgleichUebernehmen,
    // Läuft nur, wenn der Abgleich hier tatsächlich etwas verändert hat.
    fertig: function () { allesZeichnen(); geraeteZeichnen(); },
  });

  /* Trainingsdaten erst nach dem Abgleich-Start: ein Gerät, das gerade
     per Link seinen Code bekommen hat, soll schon mit diesem fragen. */
  trainingAbholen(false);
  postAbholen(false);
  pushNachziehen();
  claudeKnopfZeigen();
}

/* Benachrichtigungen dem aktuellen Code nachziehen - siehe
   Melden.nachziehen(). Beim Start und nach jedem Codewechsel. */
function pushNachziehen() {
  if (typeof Melden !== "undefined" && Melden.nachziehen) {
    Melden.nachziehen().catch(() => { /* beim nächsten Start wieder */ });
  }
}

/* Lädt daten/plan.js nach und ruft danach starten() auf.

   Warum nicht einfach ein <script>-Tag in der index.html? Wegen des
   Zwischenspeichers: GitHub Pages sagt dem Browser "diese Datei darfst du
   zehn Minuten behalten". Nach einer Raumänderung würde dein Handy also noch
   eine Weile den alten Stand zeigen. Hängt man einen Zeitstempel an die
   Adresse, sieht der Browser jedes Mal eine neue Datei und holt sie frisch.

   Der Zeitstempel kommt aber nur dran, wenn die Seite aus dem Netz kommt.
   Öffnest du index.html per Doppelklick, ist die Adresse eine file-Adresse -
   und dort verwirrt ein angehängtes "?..." den Browser, die Datei würde
   gar nicht gefunden. */
function datenLaden(wennFertig) {
  const ausDemNetz = location.protocol === "http:" || location.protocol === "https:";
  const skript = document.createElement("script");
  skript.src = "daten/plan.js" + (ausDemNetz ? "?stand=" + Date.now() : "");

  skript.onload = wennFertig;
  skript.onerror = function () {
    document.querySelector("main").innerHTML = `<p class="leer-text">
      Die Datei <code>daten/plan.js</code> ließ sich nicht laden.
      Führe einmal <code>python3 abgleich.py</code> aus.
    </p>`;
  };

  document.head.appendChild(skript);
}

/* Merkt, wenn im Netz eine neuere Fassung liegt als die gerade laufende –
   und lädt sich dann selbst neu.

   Das Problem dahinter: GitHub Pages erlaubt dem Browser, index.html und
   app.js zehn Minuten zu behalten, auf dem Home-Bildschirm oft länger. Man
   sitzt dann vor einer alten Oberfläche und merkt es nicht, weil die Daten
   darin ja frisch sind.

   Die Lösung ist eine winzige Datei version.js, die beim Veröffentlichen
   mitgeschrieben wird und nichts als die aktuelle Kennung enthält. Sie wird
   immer mit Zeitstempel geholt, kommt also nie aus dem Zwischenspeicher.
   Stimmt sie nicht mit der laufenden Fassung überein, lädt sich die Seite
   einmal frisch.

   Das "einmal" sichert der Vermerk in sessionStorage ab: ohne ihn könnte
   die Seite sich in einer Schleife immer wieder neu laden, falls das
   Nachladen aus irgendeinem Grund die alte Fassung liefert. */
function aufNeueFassungPruefen() {
  const ausDemNetz = location.protocol === "http:" || location.protocol === "https:";
  if (!ausDemNetz || GEBAUTE_VERSION === "entwicklung") return;

  const skript = document.createElement("script");
  skript.src = "version.js?t=" + Date.now();

  skript.onload = function () {
    if (typeof SEITEN_VERSION === "undefined") return;
    if (SEITEN_VERSION === GEBAUTE_VERSION) return;

    let schonVersucht = "";
    try { schonVersucht = sessionStorage.getItem("stundenplan.neugeladen") || ""; }
    catch (fehler) { /* dann eben ohne Absicherung */ }
    if (schonVersucht === SEITEN_VERSION) return;

    try { sessionStorage.setItem("stundenplan.neugeladen", SEITEN_VERSION); }
    catch (fehler) { /* egal */ }

    location.href = location.pathname + "?frisch=" + Date.now();
  };

  // Fehlt version.js, passiert einfach nichts.
  skript.onerror = function () {};
  document.head.appendChild(skript);
}

datenLaden(function () {
  starten();
  aufNeueFassungPruefen();
});
