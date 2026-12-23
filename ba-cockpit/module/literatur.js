/* =========================================================================
   Modul 4: Literatur-Board

   Vier Reiter, jeder mit eigener Adresse:
     #/literatur/quellen      alle Quellen, Suche, Filter, Zotero-Import, PDFs hochladen
     #/literatur/zitate       Zitate mit fertigem Kurzbeleg
     #/literatur/pruefung     Ampel je Theoriebaustein, Alter, Warnungen
     #/literatur/verzeichnis  Literaturverzeichnis zum Kopieren

   #/literatur/quellen/<Kennung> öffnet gleich das Formular dieser Quelle.
   Dazu #/literatur/datei/<Kennung> mit einer PDF (pdf_ansicht.js).

   Die Regeln für Kurzbeleg und Verzeichnis stehen in regeln/literatur.js.
   ========================================================================= */

"use strict";

const LITERATUR_REITER = [
  ["quellen", "Quellen"],
  ["zitate", "Zitate"],
  ["pruefung", "Prüfung"],
  ["verzeichnis", "Verzeichnis"],
];

const QUELLEN_SPALTEN = "id, erstellt_am, typ, autoren, jahr, titel, herausgeber, sammelwerk, zeitschrift, jahrgang, heft, "
  + "ort, auflage, seite_von, seite_bis, website_name, doi, url, abrufdatum, status, lesestatus, kernaussage, wissenschaftlich, "
  + "primaerquelle, standardwerk, kapitel_id, pdf_vorhanden, pdf_dateiname";
const ZITAT_SPALTEN = "id, erstellt_am, quelle_id, kapitel_id, seite_von, seite_bis, inhalt, woertlich, geprueft";

const MODUL_LITERATUR = {
  schluessel: "literatur",
  titel: "Literatur",

  anzeigen(bereich, kontext) {
    if (kontext.unterseite === "datei") {
      pdfZeigen(bereich, kontext);
      return;
    }
    const gewaehlt = LITERATUR_REITER.some(([schluessel]) => schluessel === kontext.unterseite)
      ? kontext.unterseite
      : LITERATUR_REITER[0][0];
    const inhalt = element("div", {}, ladeanzeige());
    bereich.replaceChildren(reiterleiste("literatur", LITERATUR_REITER, gewaehlt), inhalt);

    if (gewaehlt === "quellen") quellenZeigen(inhalt, kontext);
    if (gewaehlt === "zitate") zitateZeigen(inhalt, kontext);
    if (gewaehlt === "pruefung") pruefungZeigen(inhalt, kontext);
    if (gewaehlt === "verzeichnis") verzeichnisZeigen(inhalt, kontext);
  },
};


/* -------------------------------------------------------------------------
   Gemeinsames Laden

   Quellen, ihre Dateien, Theoriebausteine, ihre Zuordnung und die Gliederung
   (für die Auswahl des Kapitels) werden zusammen geladen.
   ------------------------------------------------------------------------- */

async function literaturLaden(kontext) {
  const antworten = await Promise.all([
    kontext.datenbank.from("ba_quellen").select(QUELLEN_SPALTEN).order("erstellt_am"),
    kontext.datenbank.from("ba_bausteine").select("id, erstellt_am, name, reihenfolge").order("reihenfolge").order("erstellt_am"),
    kontext.datenbank.from("ba_quellen_bausteine").select("quelle_id, baustein_id"),
    kontext.datenbank.from("ba_gliederung").select(GLIEDERUNG_SPALTEN),
    kontext.datenbank.from("ba_quellen_dateien").select(DATEI_SPALTEN).order("erstellt_am"),
  ]);
  if (antworten.some(antwort => antwort.error)) return null;
  const [quellen, bausteine, zuordnungen, gliederung, dateien] = antworten.map(antwort => antwort.data);
  for (const quelle of quellen) {
    quelle.bausteine = zuordnungen.filter(zuordnung => zuordnung.quelle_id === quelle.id).map(zuordnung => zuordnung.baustein_id);
    quelle.dateien = dateien.filter(datei => datei.quelle_id === quelle.id);
  }
  return { quellen, bausteine, zuordnungen, gliederung };
}

/* "Müller u.a. (2020a)" für Auswahllisten und Zeilen. */
function quellenKurzname(quelle, zusaetze) {
  return `${personenKurz(quelle.autoren)} (${jahrMitZusatz(quelle, zusaetze)})`;
}

/* Die Adresse, die das Formular einer Quelle öffnet. */
const quellenAdresse = quelle => "#/literatur/quellen/" + quelle.id;

const QUELLEN_STATUS_KLASSE = { kernquelle: "gut", ergaenzung: "akzent", aussortiert: "fehlt" };


/* -------------------------------------------------------------------------
   Reiter Quellen
   ------------------------------------------------------------------------- */

async function quellenZeigen(inhalt, kontext) {
  const daten = await literaturLaden(kontext);
  if (!kontext.istNochAktuell()) return;
  if (!daten) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  const zustand = { eintraege: daten.quellen, bearbeitet: verlangteQuelle(kontext, daten) };

  // Zwischen Suche und Liste erscheinen beim Zotero-Import die Vorschau und
  // beim Hochladen die gewählten PDFs.
  const vorschauBereich = element("div");
  const pdfBereich = element("div");
  const listenBereich = element("div");
  const grundlage = quellenEinstellung(kontext, daten);
  let gesucht = null;

  const passtZurSuche = quelle => !gesucht || suchePasst(gesucht,
    [quelle.titel, personenAlsText(quelle.autoren), quelle.jahr, quelle.kernaussage].filter(Boolean).join(" "));
  const passt = quelle => passtZurSuche(quelle) && quellePasstZumFilter(quelle, quellenfilter);
  const einstellung = {
    ...grundlage,
    get leer() { return daten.quellen.length ? "Keine Quelle passt zum Filter." : grundlage.leer; },
    // Ein offenes Formular bleibt immer stehen, auch wenn Suche oder Filter
    // nicht dazu passen.
    sortieren: quellen => grundlage.sortieren(quellen).filter(quelle => quelle.id === zustand.bearbeitet || passt(quelle)),
    // Eine neue Quelle bekommt gleich, wonach gerade gefiltert ist.
    neu: () => ({ ...grundlage.neu(), ...startwerteAusFilter() }),
    nachAenderung: quellen => { neueQuellenZeigen(quellen); grundlage.nachAenderung(quellen); filterzeileErneuern(); },
    get auswahl() { return mehrere.auswahl; },
    kopfZusatz: (quellen, werkzeug) => element("span", { klasse: "kopfknoepfe" },
      pdfAuswahlKnopf("PDF", { klasse: "zweitrangig klein-knopf", title: "PDF-Dateien hochladen" }, pdfsHochladen),
      zoteroKnopf(kontext, werkzeug, daten, vorschauBereich)),
  };
  const sichtbareQuellen = () => daten.quellen.filter(passt);
  function listeZeichnen() {
    eintragslisteZeichnen(listenBereich, kontext, einstellung, zustand);
    listenBereich.hidden = !!gesucht && !zustand.bearbeitet && !daten.quellen.some(passtZurSuche);
    filterzeileErneuern();
  }
  function filterzeileErneuern() {
    filterleiste.erneuern();
    filterleiste.bereich.hidden = listenBereich.hidden || !daten.quellen.length;
  }

  /* Import und PDFs legen Quellen an, die der Filter verstecken würde. Dann
     fällt er weg, damit nichts verschwunden scheint. */
  const bekannt = new Set(daten.quellen.map(quelle => quelle.id));
  function neueQuellenZeigen(quellen) {
    const neue = quellen.filter(quelle => !bekannt.has(quelle.id));
    for (const quelle of neue) bekannt.add(quelle.id);
    if (neue.some(quelle => !quellePasstZumFilter(quelle, quellenfilter))) quellenfilterLeeren();
  }

  const mehrere = quellenAuswahlBauen(kontext, daten, { sichtbareQuellen, listeZeichnen });
  const filterleiste = quellenFilterBauen(daten, {
    sichtbareQuellen,
    beiAenderung: () => { mehrere.abgleichen(); listeZeichnen(); },
    // Ein offenes Formular ginge sonst verloren.
    auswaehlen: () => {
      if (zustand.bearbeitet) kontext.hinweisZeigen("Erst das offene Formular speichern oder abbrechen.");
      else mehrere.umschalten();
    },
    waehltAus: () => !!mehrere.auswahl,
  });

  let offeneKarte = null;
  function pdfsHochladen(dateien) {
    if (!offeneKarte) {
      offeneKarte = pdfKarte(kontext, daten, () => { neueQuellenZeigen(daten.quellen); listeZeichnen(); suchleiste.erneut(); },
        () => { offeneKarte = null; pdfBereich.replaceChildren(); });
      pdfBereich.replaceChildren(offeneKarte.karte);
    }
    offeneKarte.karte.scrollIntoView({ block: "nearest" });
    offeneKarte.hinzufuegen(dateien);
  }

  listeZeichnen();
  const suchleiste = quellenSucheBauen(kontext, daten, suche => { gesucht = suche; mehrere.abgleichen(); listeZeichnen(); });
  inhalt.replaceChildren(suchleiste.bereich, vorschauBereich, pdfBereich, filterleiste.bereich, listenBereich, mehrere.bereich);
  pdfAblageEinrichten(inhalt, pdfsHochladen);

  const offen = zustand.bearbeitet && listenBereich.querySelector(".eintragsformular");
  if (offen) offen.closest("li").scrollIntoView({ block: "start" });
}

/* Nennt die Adresse eine Quelle, etwa aus dem Reiter Prüfung, öffnet sich ihr
   Formular. Danach steht wieder die Liste in der Adresse. So bleibt die
   Quelle nach dem Speichern zu, und "Zurück" führt zur Prüfung. */
function verlangteQuelle(kontext, daten) {
  if (!kontext.eintrag) return null;
  history.replaceState(null, "", "#/literatur/quellen");
  if (!daten.quellen.some(quelle => quelle.id === kontext.eintrag)) {
    kontext.hinweisZeigen("Diese Quelle gibt es nicht mehr.");
    return null;
  }
  quellensuche.eingabe = "";
  quellenfilterLeeren();
  return kontext.eintrag;
}

/* Die Quellenliste. Die Kapitelseite nutzt dieselbe Einstellung. */
function quellenEinstellung(kontext, daten) {
  const typIst = (...typen) => werte => typen.includes(werte.typ);

  return {
    tabelle: "ba_quellen",
    spalten: QUELLEN_SPALTEN,
    titel: "Quellen",
    leer: "Noch keine Quellen.",
    sortieren: quellen => {
      const rang = status => QUELLEN_STATUS.findIndex(([wert]) => wert === status);
      return [...quellen].sort((erste, zweite) =>
        rang(erste.status) - rang(zweite.status)
        || personenKurz(erste.autoren).localeCompare(personenKurz(zweite.autoren), "de")
        || (erste.jahr || 0) - (zweite.jahr || 0));
    },
    neu: () => ({ typ: "buch", status: "ergaenzung", lesestatus: "ungelesen", wissenschaftlich: true, primaerquelle: true, autoren: [], herausgeber: [], bausteine: [] }),
    zeile: quelle => {
      const zusaetze = jahresZusaetze(daten.quellen);
      const warnungen = quellenWarnungen(quelle);
      return {
        titel: quelle.titel,
        details: [
          [quellenKurzname(quelle, zusaetze), bezeichnungVon(QUELLEN_TYPEN, quelle.typ)].join(" · "),
          quelle.kernaussage ? element("span", { klasse: "leise klein kernaussage" }, quelle.kernaussage) : null,
          warnungen.length ? "⚠ " + warnungen.join(", ") : "",
        ],
        marken: [
          // Ungelesen ist der Normalfall und bekommt kein Etikett.
          quelle.lesestatus && quelle.lesestatus !== "ungelesen" ? { text: bezeichnungVon(LESESTATUS, quelle.lesestatus) } : null,
          { text: bezeichnungVon(QUELLEN_STATUS, quelle.status), klasse: QUELLEN_STATUS_KLASSE[quelle.status] },
        ],
        titelKlasse: quelle.status === "aussortiert" ? "leise" : "",
      };
    },
    zeilenZusatz: quelle => {
      const [datei] = quelle.dateien || [];
      return datei ? element("a", { klasse: "etikett akzent pdflink", href: dateiAdresse(datei.id), "aria-label": `PDF öffnen: ${quelle.titel}` }, "PDF") : null;
    },
    vorLoeschen: quelle => dateienAusSpeicherLoeschen(kontext, quelle.dateien || []),
    pruefen: werte => {
      if (werte.dateien.some(datei => datei.laeuft)) return "Eine Datei wird noch gelesen.";
      if (werte.jahr !== null && (!Number.isInteger(werte.jahr) || werte.jahr < 1500 || werte.jahr > 2100)) return "Jahr ungültig.";
      for (const feld of ["seite_von", "seite_bis"]) {
        if (werte[feld] !== null && (!Number.isInteger(werte[feld]) || werte[feld] < 1)) return "Seite ungültig.";
      }
      if (werte.seite_von && werte.seite_bis && werte.seite_bis < werte.seite_von) return "Seite bis liegt vor Seite von.";
      return null;
    },
    // Nach Löschen und Import mit derselben Liste weiterrechnen, etwa für
    // den Zusatz a und b bei gleichem Jahr.
    nachAenderung: quellen => { daten.quellen = quellen; },
    // Liegt eine Datei bei der Quelle, ist die PDF vorhanden.
    ergaenzen: werte => werte.dateien.length ? { pdf_vorhanden: true, pdf_dateiname: werte.dateien[0].name } : {},
    // Die Theoriebausteine stehen in einer eigenen Tabelle. Erst kommen die
    // gewählten Zuordnungen hinzu, dann fallen die übrigen weg. Bricht die
    // Verbindung dazwischen ab, ist keine Zuordnung verloren.
    nachSpeichern: async (quelle, werte) => {
      const gewaehlt = werte.bausteine || [];
      if (!await bausteineZuordnen(kontext, gewaehlt.map(baustein_id => ({ quelle_id: quelle.id, baustein_id })))) return false;
      let entfernen = kontext.datenbank.from("ba_quellen_bausteine").delete().eq("quelle_id", quelle.id);
      if (gewaehlt.length) entfernen = entfernen.not("baustein_id", "in", `(${gewaehlt.join(",")})`);
      const { error: fehler } = await entfernen;
      if (fehler) return false;
      quelle.bausteine = gewaehlt;
      // Bei einer neuen Quelle haben die Dateien auf das Speichern gewartet.
      quelle.dateien = quelle.dateien || [];
      for (const datei of werte.dateien) {
        if (quelle.dateien.some(vorhandene => vorhandene.id === datei.id)) continue;
        try { quelle.dateien.push(await dateiHochladen(kontext, datei, quelle)); }
        catch { return false; }
      }
      return true;
    },
    felder: [
      { name: "typ", beschriftung: "Typ", art: "auswahl", optionen: QUELLEN_TYPEN },
      { name: "autoren", beschriftung: "Autoren", art: "personen", platzhalter: "Nachname, Vorname; Nachname, Vorname" },
      { name: "jahr", beschriftung: "Jahr", art: "zahl" },
      { name: "titel", beschriftung: "Titel", art: "text", pflicht: true },
      { name: "herausgeber", beschriftung: "Herausgeber", art: "personen", platzhalter: "Nachname, Vorname", sichtbar: typIst("sammelwerksbeitrag") },
      { name: "sammelwerk", beschriftung: "Sammelwerk", art: "text", sichtbar: typIst("sammelwerksbeitrag") },
      { name: "zeitschrift", beschriftung: "Zeitschrift", art: "text", sichtbar: typIst("zeitschriftenartikel") },
      { name: "jahrgang", beschriftung: "Jahrgang", art: "text", sichtbar: typIst("zeitschriftenartikel") },
      { name: "heft", beschriftung: "Heft", art: "text", sichtbar: typIst("zeitschriftenartikel") },
      { name: "ort", beschriftung: "Ort", art: "text", sichtbar: werte => !["zeitschriftenartikel", "internetquelle"].includes(werte.typ) },
      { name: "auflage", beschriftung: "Auflage", art: "text", platzhalter: "z. B. 3. Aufl.", sichtbar: typIst("buch", "sammelwerksbeitrag", "dissertation") },
      { name: "seite_von", beschriftung: "Seite von", art: "zahl", sichtbar: typIst("zeitschriftenartikel", "sammelwerksbeitrag") },
      { name: "seite_bis", beschriftung: "Seite bis", art: "zahl", sichtbar: typIst("zeitschriftenartikel", "sammelwerksbeitrag") },
      { name: "website_name", beschriftung: "Website", art: "text", sichtbar: typIst("internetquelle", "datenquelle") },
      { name: "url", beschriftung: "URL", art: "text", sichtbar: typIst("internetquelle", "datenquelle", "unternehmensintern") },
      { name: "abrufdatum", beschriftung: "Abgerufen am", art: "datum", sichtbar: typIst("internetquelle", "datenquelle") },
      { name: "doi", beschriftung: "DOI", art: "text", sichtbar: werte => werte.typ !== "internetquelle" },
      { name: "status", beschriftung: "Status", art: "auswahl", optionen: QUELLEN_STATUS },
      { name: "lesestatus", beschriftung: "Lesestatus", art: "auswahl", optionen: LESESTATUS },
      { name: "kernaussage", beschriftung: "Kernaussage", art: "mehrzeilig", platzhalter: "In eigenen Stichworten" },
      { name: "bausteine", beschriftung: "Theoriebausteine", art: "mehrfach", speichern: false,
        optionen: () => daten.bausteine.map(baustein => [baustein.id, baustein.name]) },
      { name: "kapitel_id", beschriftung: "Kapitel", art: "auswahl", leerOption: true, optionen: () => kapitelAuswahl(daten.gliederung) },
      { name: "wissenschaftlich", beschriftung: "Wissenschaftlich", art: "haken" },
      { name: "primaerquelle", beschriftung: "Primärquelle", art: "haken" },
      { name: "standardwerk", beschriftung: "Standardwerk", art: "haken" },
      { name: "dateien", beschriftung: "Dateien", art: "eigen", speichern: false,
        bauen: (quelle, werkzeug) => quellenDateienFeld(kontext, quelle, werkzeug) },
      // Für PDFs, die woanders liegen, etwa in Zotero.
      { name: "pdf_vorhanden", beschriftung: "PDF vorhanden", art: "haken", sichtbar: werte => !werte.dateien.length },
      { name: "pdf_dateiname", beschriftung: "Dateiname", art: "text", sichtbar: werte => !werte.dateien.length && werte.pdf_vorhanden },
    ],
  };
}

/* Legt Zuordnungen von Quellen zu Theoriebausteinen an. Schon vorhandene
   bleiben, wie sie sind. false bei einem Fehler. */
async function bausteineZuordnen(kontext, zuordnungen) {
  if (!zuordnungen.length) return true;
  const { error: fehler } = await kontext.datenbank.from("ba_quellen_bausteine")
    .upsert(zuordnungen, { onConflict: "quelle_id,baustein_id", ignoreDuplicates: true });
  return !fehler;
}


/* -------------------------------------------------------------------------
   Zotero-Import

   Der Knopf "Import" liest eine CSV-Datei. Gespeichert wird erst nach der
   Vorschau. Doppelte Quellen werden übersprungen, vorhandene nie verändert.
   ------------------------------------------------------------------------- */

/* Ein verstecktes Dateifeld öffnet die Dateiauswahl des Geräts. */
function zoteroKnopf(kontext, werkzeug, daten, vorschauBereich) {
  const dateifeld = element("input", { type: "file", accept: ".csv,text/csv", hidden: "" });
  dateifeld.addEventListener("change", async () => {
    const datei = dateifeld.files[0];
    if (!datei) return;
    const gelesene = zoteroImport(await datei.text());
    // Leeren, damit dieselbe Datei noch einmal gewählt werden kann.
    dateifeld.value = "";
    if (!gelesene.length) {
      kontext.hinweisZeigen("Keine Quellen in der Datei.");
      return;
    }
    const vorschau = importVorschau(gelesene, werkzeug.zustand.eintraege, daten.bausteine);
    vorschauBereich.replaceChildren(importVorschauKarte(kontext, werkzeug, vorschau, () => vorschauBereich.replaceChildren()));
    vorschauBereich.scrollIntoView({ block: "start" });
  });

  return element("span", {},
    element("button", {
      type: "button",
      klasse: "zweitrangig klein-knopf",
      title: "Zotero-CSV importieren",
      beiKlick: () => dateifeld.click(),
    }, "Import"),
    dateifeld);
}

function importVorschauKarte(kontext, werkzeug, { neu, doppelt }, schliessen) {
  // Die Kennungen entstehen hier. So legt ein zweiter Versuch nach einem
  // Verbindungsfehler dieselben Quellen an und keine weiteren.
  const eintraege = neu.map(eintrag => ({ ...eintrag, id: crypto.randomUUID() }));
  const unvollstaendig = eintraege.filter(eintrag => eintrag.fehlt.length);
  const meldung = element("p", { klasse: "meldung fehler", role: "alert" });

  /* Eine Zeile zum Aufklappen, etwa "2 doppelt". */
  const gruppe = (beschriftung, zeilen) => zeilen.length
    ? element("details", {},
        element("summary", {}, `${zeilen.length} ${beschriftung}`),
        element("ul", {}, ...zeilen.map(({ titel, zusatz }) => element("li", {},
          titel, zusatz ? element("span", { klasse: "leise klein" }, " · " + zusatz) : null))))
    : element("p", { klasse: "leise" }, `0 ${beschriftung}`);

  async function importieren() {
    knopfArbeitet(knopf, true);
    meldung.textContent = "";
    const { data: angelegt, error: fehler } = await kontext.datenbank.from("ba_quellen")
      .upsert(eintraege.map(({ quelle, id }) => ({ ...quelle, id }))).select(QUELLEN_SPALTEN);
    if (fehler) {
      knopfArbeitet(knopf, false);
      meldung.textContent = "Nicht importiert. Bitte erneut versuchen.";
      return;
    }
    // Beim zweiten Versuch stehen die Quellen schon in der Liste.
    const schonGezeigt = new Set(werkzeug.zustand.eintraege.map(quelle => quelle.id));
    for (const quelle of angelegt) {
      quelle.bausteine = eintraege.find(eintrag => eintrag.id === quelle.id).bausteine;
      if (!schonGezeigt.has(quelle.id)) werkzeug.zustand.eintraege.push(quelle);
    }
    werkzeug.geaendert();
    werkzeug.neuZeichnen();
    const zugeordnet = await bausteineZuordnen(kontext,
      eintraege.flatMap(({ id, bausteine }) => bausteine.map(baustein_id => ({ quelle_id: id, baustein_id }))));
    if (!zugeordnet) {
      knopfArbeitet(knopf, false);
      meldung.textContent = "Bausteine nicht zugeordnet. Bitte erneut versuchen.";
      return;
    }
    schliessen();
    kontext.hinweisZeigen(angelegt.length === 1 ? "1 Quelle importiert." : `${angelegt.length} Quellen importiert.`, "gut");
  }

  const knopf = element("button", { type: "button", beiKlick: importieren },
    eintraege.length === 1 ? "1 Quelle importieren" : `${eintraege.length} Quellen importieren`);

  return element("section", { klasse: "karte importvorschau", "data-eingabe-offen": "" },
    kartenkopf("Import"),
    gruppe("neu", eintraege.map(({ quelle }) => ({ titel: quelle.titel }))),
    gruppe("doppelt, wird übersprungen", doppelt.map(quelle => ({ titel: quelle.titel }))),
    gruppe("unvollständig", unvollstaendig.map(({ quelle, fehlt }) => ({ titel: quelle.titel, zusatz: fehlt.join(", ") + " fehlt" }))),
    meldung,
    element("div", { klasse: "knopfzeile" },
      eintraege.length ? knopf : null,
      element("button", { type: "button", klasse: "zweitrangig", beiKlick: schliessen }, eintraege.length ? "Abbrechen" : "Schließen"),
    ),
  );
}


/* -------------------------------------------------------------------------
   Reiter Zitate
   ------------------------------------------------------------------------- */

async function zitateZeigen(inhalt, kontext) {
  const daten = await literaturLaden(kontext);
  if (!kontext.istNochAktuell()) return;
  if (!daten) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }
  eintragslisteZeigen(inhalt, kontext, zitatEinstellung(daten));
}

/* Die Zitatliste. Die Kapitelseite nutzt dieselbe Einstellung, nennt das
   Kapitel aber nur, wo es ein Unterpunkt ist ("kapitelText"). */
function zitatEinstellung(daten, kapitelText = zitat => kapitelName(daten.gliederung, zitat.kapitel_id)) {
  const quelleVon = zitat => daten.quellen.find(quelle => quelle.id === zitat.quelle_id);
  const belegVon = zitat => {
    const quelle = quelleVon(zitat);
    return quelle ? kurzbeleg(quelle, jahresZusaetze(daten.quellen), zitat.seite_von, zitat.seite_bis, zitat.woertlich) : "";
  };

  return {
    tabelle: "ba_zitate",
    spalten: ZITAT_SPALTEN,
    titel: "Zitate",
    leer: daten.quellen.length ? "Noch keine Zitate." : "Zuerst eine Quelle anlegen.",
    sortieren: zitate => [...zitate].sort((erstes, zweites) => belegVon(erstes).replace(/^Vgl\. /, "")
      .localeCompare(belegVon(zweites).replace(/^Vgl\. /, ""), "de", { numeric: true })),
    neu: () => ({ woertlich: false, geprueft: false }),
    zeile: zitat => ({
      titel: zitat.inhalt,
      details: [belegVon(zitat), kapitelText(zitat)],
      marken: [
        zitat.woertlich ? { text: "wörtlich", klasse: "akzent" } : null,
        { text: "geprüft", klasse: zitat.geprueft ? "gut" : "fehlt" },
      ].filter(Boolean),
    }),
    pruefen: werte => {
      for (const feld of ["seite_von", "seite_bis"]) {
        if (werte[feld] !== null && (!Number.isInteger(werte[feld]) || werte[feld] < 1)) return "Seite ungültig.";
      }
      if (werte.seite_von && werte.seite_bis && werte.seite_bis < werte.seite_von) return "Seite bis liegt vor Seite von.";
      return null;
    },
    zusatzKnoepfe: zitat => [kopierKnopf("Beleg kopieren", () => belegVon(zitat))],
    felder: [
      { name: "quelle_id", beschriftung: "Quelle", art: "auswahl", pflicht: true,
        optionen: () => daten.quellen
          .filter(quelle => quelle.status !== "aussortiert")
          .map(quelle => [quelle.id, `${quellenKurzname(quelle, jahresZusaetze(daten.quellen))}: ${quelle.titel}`.slice(0, 80)]) },
      { name: "seite_von", beschriftung: "Seite von", art: "zahl" },
      { name: "seite_bis", beschriftung: "Seite bis", art: "zahl" },
      { name: "inhalt", beschriftung: "Inhalt", art: "mehrzeilig", pflicht: true, platzhalter: "In eigenen Stichworten" },
      { name: "kapitel_id", beschriftung: "Kapitel", art: "auswahl", leerOption: true, optionen: () => kapitelAuswahl(daten.gliederung) },
      { name: "woertlich", beschriftung: "Wörtlich", art: "haken" },
      { name: "geprueft", beschriftung: "Im Original geprüft", art: "haken" },
    ],
  };
}


/* -------------------------------------------------------------------------
   Reiter Prüfung

   Oben die Theoriebausteine mit Ampel (sie lassen sich hier ergänzen und
   umbenennen), darunter Durchschnittsalter und Warnungen.
   ------------------------------------------------------------------------- */

async function pruefungZeigen(inhalt, kontext) {
  const daten = await literaturLaden(kontext);
  if (!kontext.istNochAktuell()) return;
  if (!daten) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  const bausteinBereich = element("div");
  const aktuellesJahr = Number(heuteAlsText().slice(0, 4));
  const alter = durchschnittsalter(daten.quellen, aktuellesJahr);
  const mitWarnung = daten.quellen
    .map(quelle => ({ quelle, warnungen: quellenWarnungen(quelle) }))
    .filter(eintrag => eintrag.warnungen.length);
  const zusaetze = jahresZusaetze(daten.quellen);

  const alterKarte = element("section", { klasse: "karte" },
    kartenkopf("Durchschnittsalter"),
    element("p", { klasse: "grosse-zahl" + (alter !== null && alter > HOECHSTES_DURCHSCHNITTSALTER ? " warnung" : "") },
      alter === null ? "–" : String(alter).replace(".", ","),
      element("span", { klasse: "einheit" }, " Jahre")),
    element("p", { klasse: "leise klein" },
      alter !== null && alter > HOECHSTES_DURCHSCHNITTSALTER
        ? `Über ${HOECHSTES_DURCHSCHNITTSALTER} Jahre. Neuere Quellen ergänzen.`
        : "Ohne Standardwerke"),
  );

  const warnKarte = element("section", { klasse: "karte" },
    kartenkopf("Warnungen", element("span", { klasse: mitWarnung.length ? "warnung" : "gut" }, String(mitWarnung.length))),
    mitWarnung.length
      ? element("ul", { klasse: "eintragsliste" },
          ...mitWarnung.map(({ quelle, warnungen }) => element("li", {},
            element("a", { klasse: "eintragszeile", href: quellenAdresse(quelle) },
              element("span", { klasse: "eintragstext" },
                element("span", {}, quelle.titel),
                element("span", { klasse: "leise klein" }, quellenKurzname(quelle, zusaetze)),
              ),
              element("span", { klasse: "etiketten" },
                ...warnungen.map(warnung => element("span", { klasse: "etikett warnung" }, warnung))),
            ))))
      : element("p", { klasse: "leise" }, "Keine."),
  );

  inhalt.replaceChildren(element("div", { klasse: "spalten" },
    bausteinBereich,
    element("div", {}, alterKarte, warnKarte),
  ));

  const AMPEL_KLASSE = { gruen: "gut", gelb: "warnung", rot: "fehler" };
  eintragslisteZeigen(bausteinBereich, kontext, {
    tabelle: "ba_bausteine",
    spalten: "id, erstellt_am, name, reihenfolge",
    titel: "Theoriebausteine",
    leer: "Noch keine Bausteine.",
    laden: async () => daten.bausteine,
    // Neue Bausteine (Reihenfolge 0) stehen unten.
    sortieren: bausteine => [...bausteine].sort((erster, zweiter) =>
      (erster.reihenfolge || 999) - (zweiter.reihenfolge || 999)
      || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || "")),
    zeile: baustein => {
      const [ergebnis] = bausteinAmpeln([baustein], daten.quellen, daten.zuordnungen);
      return {
        titel: baustein.name,
        details: [ergebnis.anzahl ? `${ergebnis.gelesen} von ${ergebnis.anzahl} gelesen` : ""],
        marken: [{ text: `${ergebnis.anzahl} Kern`, klasse: "ampel " + AMPEL_KLASSE[ergebnis.ampel] }],
      };
    },
    felder: [{ name: "name", beschriftung: "Name", art: "text", pflicht: true }],
  });
}


/* -------------------------------------------------------------------------
   Reiter Verzeichnis
   ------------------------------------------------------------------------- */

async function verzeichnisZeigen(inhalt, kontext) {
  const [daten, zitate] = await Promise.all([literaturLaden(kontext), tabelleLaden(kontext, "ba_zitate", ZITAT_SPALTEN)]);
  if (!kontext.istNochAktuell()) return;
  if (!daten || !zitate) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }
  const eintraege = literaturverzeichnis(daten.quellen);
  const ohneZitat = quellenOhneZitat(daten.quellen, zitate);

  inhalt.replaceChildren(element("section", { klasse: "karte" },
    kartenkopf("Literaturverzeichnis",
      eintraege.length
        ? kopierKnopf("Kopieren",
            () => eintraege.map(({ text }) => text).join("\n"),
            () => eintraege.map(({ text }) => `<p style="margin:0 0 6pt;padding-left:1.25cm;text-indent:-1.25cm">${htmlSicher(text)}</p>`).join(""))
        : null),
    ohneZitat.size ? element("p", { klasse: "leise klein" }, `${ohneZitat.size} ohne Zitat`) : null,
    eintraege.length
      ? element("ol", { klasse: "verzeichnis" }, ...eintraege.map(({ quelle, text }) => element("li", {}, text,
          // Das Etikett öffnet die Quelle, etwa um sie auszusortieren.
          ohneZitat.has(quelle.id) ? element("a", { klasse: "etikett warnung", href: quellenAdresse(quelle) }, "ohne Zitat") : null)))
      : element("p", { klasse: "leise" }, "Noch keine Quellen."),
  ));
}
