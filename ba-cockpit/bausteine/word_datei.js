/* =========================================================================
   Baustein Word-Datei

   Verknüpft die App mit der Word-Datei auf diesem Gerät und hält die
   Gliederung aktuell.

   - Chrome und Edge am PC dürfen sich eine Datei merken. Die App sieht alle
     zwei Sekunden nach, ob Word sie neu gespeichert hat, und liest sie dann.
   - Safari und Firefox können das nicht. Dort öffnet man die Datei von Hand
     und sieht den Stand von diesem Moment.

   Die Datei bleibt im Browser dieses Geräts (IndexedDB) und wird beim
   Abmelden gelöscht. In die Datenbank gehen nur Überschriften,
   Seitenzahlen und der Stand der Datei. Geschrieben wird in die Datei nie.
   ========================================================================= */

"use strict";

const WORD_KANN_VERKNUEPFEN = "showOpenFilePicker" in window;
const WORD_NACHSEHEN_ALLE = 2000;
const WORD_DATEIART = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/* Der Zustand auf diesem Gerät. "eintrag" ist, was im Browser gespeichert
   ist: { name, puffer, geaendert, verweis }. "dokument" ist die gelesene Datei. */
let word = null;

function wordZustandNeu(kontext) {
  return {
    kontext, eintrag: null, dokument: null,
    fehler: "",           // Text, wenn Lesen oder Abgleichen scheiterte
    freigabeFehlt: false, // Der Browser fragt erst nach einem Klick
    abgleich: null,       // Vorschau, solange niemand zugestimmt hat
    veraltet: false,      // Diese Fassung ist älter als die zuletzt gelesene
    fehlt: [],            // Kapitel der App, die nicht in Word stehen
    abgleichOffen: null,  // Was wiederholt wird, wenn ein Abgleich scheiterte
    beschaeftigt: false, bereit: null, zeitgeber: null,
  };
}


/* -------------------------------------------------------------------------
   Speicher im Browser

   Anders als localStorage nimmt IndexedDB auch Dateien und den Verweis
   auf eine Datei der Festplatte auf.
   ------------------------------------------------------------------------- */

function wordSpeicher(modus, auftrag) {
  return new Promise((fertig, gescheitert) => {
    const oeffnen = indexedDB.open("ba-word", 1);
    oeffnen.onupgradeneeded = () => oeffnen.result.createObjectStore("datei");
    oeffnen.onerror = () => gescheitert(oeffnen.error);
    oeffnen.onsuccess = () => {
      const verbindung = oeffnen.result;
      const vorgang = verbindung.transaction("datei", modus);
      const anfrage = auftrag(vorgang.objectStore("datei"));
      vorgang.oncomplete = () => { verbindung.close(); fertig(anfrage.result); };
      vorgang.onerror = vorgang.onabort = () => { verbindung.close(); gescheitert(vorgang.error); };
    };
  });
}


/* -------------------------------------------------------------------------
   Starten, beenden, vergessen
   ------------------------------------------------------------------------- */

/* "kontext" enthält datenbank, nutzer und nachAenderung. */
function wordStarten(kontext) {
  wordBeenden();
  const hier = word = wordZustandNeu(kontext);
  hier.bereit = (async () => {
    try { hier.eintrag = await wordSpeicher("readonly", speicher => speicher.get(kontext.nutzer)) || null; }
    catch { return; } // Ohne Speicher, etwa im privaten Modus, geht es ohne Merken.
    if (!hier.eintrag) return;
    try { hier.dokument = await wordLesen(hier.eintrag.puffer); }
    catch (fehler) { hier.fehler = fehler.message; return; }
    if (await wordAbgleichen()) kontext.nachAenderung();
  })();
  hier.bereit.then(wordNachsehen);
  hier.zeitgeber = setInterval(wordNachsehen, WORD_NACHSEHEN_ALLE);
}

function wordBeenden() {
  if (word) clearInterval(word.zeitgeber);
  word = null;
}

/* Löscht Datei und Verknüpfung von diesem Gerät. Gliederung und Stand
   in der Datenbank bleiben. */
async function wordVergessen() {
  if (!word) return;
  const { kontext, zeitgeber } = word;
  word = { ...wordZustandNeu(kontext), zeitgeber };
  await wordSpeicher("readwrite", speicher => speicher.delete(kontext.nutzer)).catch(() => {});
}


/* -------------------------------------------------------------------------
   Datei wählen und lesen
   ------------------------------------------------------------------------- */

/* Öffnet die Dateiauswahl. Muss direkt aus einem Klick kommen. */
async function wordAuswaehlen() {
  if (WORD_KANN_VERKNUEPFEN) {
    let verweis;
    try {
      [verweis] = await window.showOpenFilePicker({ types: [{ description: "Word", accept: { [WORD_DATEIART]: [".docx"] } }] });
    } catch (fehler) {
      if (fehler.name === "AbortError") return; // Auswahl abgebrochen
      throw fehler;
    }
    await wordEinlesen(await verweis.getFile(), verweis);
    return;
  }
  const datei = await new Promise(fertig => {
    const feld = element("input", { type: "file", accept: ".docx," + WORD_DATEIART, hidden: "" });
    feld.addEventListener("change", () => fertig(feld.files[0] || null));
    feld.addEventListener("cancel", () => fertig(null));
    document.body.append(feld);
    feld.click();
    feld.remove();
  });
  if (datei) await wordEinlesen(datei, null);
}

/* Holt nach einem Klick die Erlaubnis des Browsers zurück. Er vergisst sie
   beim Schließen, außer man wählt "Bei jedem Besuch zulassen". */
async function wordFreigeben() {
  if (await word.eintrag.verweis.requestPermission({ mode: "read" }) !== "granted") return;
  word.freigabeFehlt = false;
  await wordNachsehen();
}

async function wordEinlesen(datei, verweis) {
  const hier = word;
  hier.beschaeftigt = true;
  try {
    const puffer = await datei.arrayBuffer();
    const dokument = await wordLesen(puffer);
    if (hier !== word) return;
    hier.eintrag = { name: datei.name, puffer, geaendert: datei.lastModified, verweis };
    hier.dokument = dokument;
    hier.fehler = "";
    hier.freigabeFehlt = false;
    await wordSpeicher("readwrite", speicher => speicher.put(hier.eintrag, hier.kontext.nutzer))
      // Lässt sich nichts merken, gilt die Datei bis zum Neuladen.
      .catch(() => {});
    await wordAbgleichen();
  } finally {
    hier.beschaeftigt = false;
  }
}

/* Zurück aus Word: gleich nachsehen, nicht erst beim nächsten Durchgang. */
window.addEventListener("focus", () => wordNachsehen());
document.addEventListener("visibilitychange", () => wordNachsehen());

/* Hat Word die Datei seit dem letzten Lesen neu gespeichert? Während Word
   schreibt, ist sie kurz gesperrt oder weg. Dann klappt es beim nächsten
   Mal, erst nach mehreren Versuchen erscheint eine Meldung. */
let wordFehlversuche = 0;
async function wordNachsehen() {
  const hier = word;
  if (!hier || hier.beschaeftigt || document.hidden || !hier.eintrag) return;
  if (hier.abgleichOffen) {
    if (!navigator.onLine) return;
    hier.beschaeftigt = true;
    try { await wordAbgleichen(hier.abgleichOffen); } finally { hier.beschaeftigt = false; }
    if (hier !== word || hier.abgleichOffen) return;
    hier.kontext.nachAenderung();
  }
  if (!hier.eintrag.verweis) return;
  const { verweis } = hier.eintrag;
  hier.beschaeftigt = true;
  try {
    const erlaubnis = await verweis.queryPermission({ mode: "read" });
    if (hier !== word) return;
    if (erlaubnis !== "granted") {
      if (!hier.freigabeFehlt) { hier.freigabeFehlt = true; hier.kontext.nachAenderung(); }
      return;
    }
    const datei = await verweis.getFile();
    const neuGespeichert = datei.lastModified !== hier.eintrag.geaendert;
    if (neuGespeichert) await wordEinlesen(datei, verweis);
    const meldungWeg = wordFehlversuche >= 3 && !neuGespeichert && hier.fehler !== "";
    if (meldungWeg) hier.fehler = "";
    wordFehlversuche = 0;
    if ((neuGespeichert || meldungWeg) && hier === word) hier.kontext.nachAenderung();
  } catch (fehler) {
    if (++wordFehlversuche !== 3 || hier !== word) return;
    hier.fehler = fehler instanceof WordFehler ? fehler.message : "Datei nicht gefunden. Bitte neu auswählen.";
    hier.kontext.nachAenderung();
  } finally {
    hier.beschaeftigt = false;
  }
}


/* -------------------------------------------------------------------------
   Abgleich mit der Datenbank

   Beim ersten Mal und bei einer anderen Datei erscheint erst eine
   Vorschau. Danach läuft der Abgleich von selbst. Eine ältere Fassung,
   etwa eine Kopie auf dem iPhone, ändert nichts.
   ------------------------------------------------------------------------- */

const WORD_ABGLEICH_FEHLER = "Abgleich fehlgeschlagen. Die App versucht es weiter.";
const WORD_STAND_SPALTEN = "dateiname, gespeichert_am, gelesen_am, seiten, woerter, adresse";
const WORD_PUNKT_SPALTEN = "id, erstellt_am, parent_id, position, titel, soll_seiten, ist_seiten, status, rolle, word_id";

function wordStandLaden(datenbank) {
  return datenbank.from("ba_word_stand").select(WORD_STAND_SPALTEN).maybeSingle();
}

/* Zwei offene Fenster würden neue Kapitel doppelt anlegen. Deshalb gleicht
   immer nur eines ab, das andere wartet und findet dann alles vor.
   Ergebnis: true, wenn sich in der Datenbank etwas geändert hat. */
async function wordAbgleichen({ bestaetigt = false } = {}) {
  const auftrag = () => wordAbgleichenJetzt(bestaetigt);
  return navigator.locks ? navigator.locks.request("ba-word-abgleich", auftrag) : auftrag();
}

async function wordAbgleichenJetzt(bestaetigt) {
  const hier = word;
  if (!hier || !hier.dokument) return false;
  const gescheitert = () => {
    hier.fehler = WORD_ABGLEICH_FEHLER;
    // Ein "Übernehmen" gilt weiter, niemand muss noch einmal klicken.
    hier.abgleichOffen = { bestaetigt };
    return false;
  };
  const { datenbank } = hier.kontext;
  const { dokument, eintrag } = hier;
  hier.abgleich = null;

  const [stand, punkte] = await Promise.all([
    wordStandLaden(datenbank),
    datenbank.from("ba_gliederung").select(WORD_PUNKT_SPALTEN),
  ]);
  if (stand.error || punkte.error) return gescheitert();
  if (hier.abgleichOffen) { hier.abgleichOffen = null; hier.fehler = ""; }

  const gespeichertAm = dokument.gespeichertAm || new Date(eintrag.geaendert);
  const bekannt = stand.data;
  const abgleich = wordAbgleich(dokument.kapitel, punkte.data, () => crypto.randomUUID());
  hier.fehlt = abgleich.fehlt;
  hier.veraltet = !!bekannt && !bestaetigt && gespeichertAm < new Date(bekannt.gespeichert_am);
  if (hier.veraltet) return false;
  // Ohne Überschriften ist vermutlich etwas schiefgegangen, dann bleibt alles.
  if (!abgleich.zuordnung.size) return false;
  if (!bestaetigt && (!bekannt || bekannt.dateiname !== eintrag.name)) { hier.abgleich = abgleich; return false; }

  if (abgleich.zeilen.length) {
    const { error } = await datenbank.from("ba_gliederung").upsert(abgleich.zeilen);
    if (error) return gescheitert();
  }
  if (bekannt && bekannt.dateiname === eintrag.name && new Date(bekannt.gespeichert_am).getTime() === gespeichertAm.getTime()) {
    return abgleich.zeilen.length > 0;
  }
  // Der Stand kommt zuletzt. Bricht es vorher ab, läuft der Abgleich erneut.
  const { error } = await datenbank.from("ba_word_stand").upsert({
    user_id: hier.kontext.nutzer,
    dateiname: eintrag.name,
    gespeichert_am: gespeichertAm.toISOString(),
    gelesen_am: new Date().toISOString(),
    seiten: dokument.seitenGesamt || dokument.seiten.length,
    woerter: dokument.woerter,
    // Die Adresse gehört zur bisherigen Datei.
    adresse: bekannt && bekannt.dateiname === eintrag.name ? bekannt.adresse : null,
  });
  return error ? gescheitert() : true;
}

/* Merkt sich, wo die Datei in OneDrive liegt. Ergebnis: true, wenn es klappt. */
async function wordAdresseSpeichern(adresse) {
  const { datenbank, nutzer } = word.kontext;
  const { error } = await datenbank.from("ba_word_stand").update({ adresse }).eq("user_id", nutzer);
  return !error;
}

/* "23.12., 14:10" in der Zeit des Geräts. */
const WORD_ZEITPUNKT = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const wordStandText = zeitpunkt => "Stand " + WORD_ZEITPUNKT.format(new Date(zeitpunkt));
