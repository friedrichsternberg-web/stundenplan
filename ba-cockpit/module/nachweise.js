/* =========================================================================
   Modul 6: Offene Fragen und Nachweise

   Vier Reiter, jeder mit eigener Adresse:
     #/nachweise/fragen      offene Fragen an Karls, Controlling, Betreuer
     #/nachweise/ki          KI-Verzeichnis als Protokoll, Export im HWR-Format
     #/nachweise/gespraeche  Gesprächsprotokolle
     #/nachweise/anhang      Register des digitalen Anhangs

   Mit einer Kennung dahinter öffnet sich gleich das Formular des Eintrags.

   Alle vier Listen nutzen den Baustein Eintragsliste. Hier steht nur,
   welche Felder es gibt und wie eine Zeile aussieht.

   Unternehmensdaten von Karls gehören nicht in die App: Bei den Fragen
   steht deshalb nur das Ergebnis in Stichworten, keine Zahlen.
   ========================================================================= */

"use strict";

const NACHWEIS_REITER = [
  ["fragen", "Fragen"],
  ["ki", "KI"],
  ["gespraeche", "Gespräche"],
  ["anhang", "Anhang"],
];

const MODUL_NACHWEISE = {
  schluessel: "nachweise",
  titel: "Nachweise",

  anzeigen(bereich, kontext) {
    // Ohne oder mit unbekannter Unterseite ist der erste Reiter offen.
    const gewaehlt = NACHWEIS_REITER.some(([schluessel]) => schluessel === kontext.unterseite)
      ? kontext.unterseite
      : NACHWEIS_REITER[0][0];

    const listenbereich = element("div", {}, ladeanzeige());
    bereich.replaceChildren(reiterleiste("nachweise", NACHWEIS_REITER, gewaehlt), listenbereich);

    if (gewaehlt === "fragen") fragenZeigen(listenbereich, kontext);
    else eintragslisteZeigen(listenbereich, kontext, NACHWEIS_LISTEN[gewaehlt]);
  },
};


/* -------------------------------------------------------------------------
   Die vier Listen
   ------------------------------------------------------------------------- */

/* Farbe der Statusmarke: offen fällt auf, geklärt ist grün. */
const FRAGE_STATUS_KLASSE = { offen: "warnung", angefragt: "akzent", geklaert: "gut" };

/* Der jüngste Eintrag zuerst, bei gleichem Datum der zuletzt angelegte. */
function neuesteZuerst(eintraege) {
  return [...eintraege].sort((erster, zweiter) =>
    (zweiter.datum || "").localeCompare(erster.datum || "")
    || (zweiter.erstellt_am || "").localeCompare(erster.erstellt_am || ""));
}

const FRAGEN_SPALTEN = "id, erstellt_am, frage, ansprechpartner, thema, status, datum, ergebnis, kapitel_id";

/* Die offenen Fragen. Die Kapitelseite nutzt dieselbe Einstellung.
   "punkte" liefert die Gliederung für die Auswahl des Kapitels,
   "kapitelText" seinen Namen in der Zeile. */
function fragenEinstellung(punkte, kapitelText = frage => kapitelName(punkte(), frage.kapitel_id)) {
  return {
    tabelle: "ba_fragen",
    spalten: FRAGEN_SPALTEN,
    titel: "Offene Fragen",
    leer: "Keine Fragen.",
    sortieren: fragenSortieren,
    neu: () => ({ status: "offen" }),
    zeile: frage => ({
      titel: frage.frage,
      details: [
        [frage.ansprechpartner, frage.thema, frage.datum ? datumAnzeigen(frage.datum) : "", kapitelText(frage)]
          .filter(Boolean).join(" · "),
        frage.ergebnis,
      ],
      marken: [{ text: bezeichnungVon(FRAGE_STATUS, frage.status), klasse: FRAGE_STATUS_KLASSE[frage.status] }],
    }),
    felder: [
      { name: "frage", beschriftung: "Frage", art: "text", pflicht: true },
      {
        name: "ansprechpartner", beschriftung: "Ansprechpartner", art: "text",
        vorschlaege: fragen => bisherigeWerte(fragen, "ansprechpartner", ["Betrieb", "Controlling", "Betreuer"]),
      },
      { name: "thema", beschriftung: "Thema", art: "text" },
      { name: "status", beschriftung: "Status", art: "auswahl", optionen: FRAGE_STATUS },
      { name: "datum", beschriftung: "Datum", art: "datum" },
      { name: "kapitel_id", beschriftung: "Kapitel", art: "auswahl", leerOption: true, optionen: () => kapitelAuswahl(punkte()) },
      { name: "ergebnis", beschriftung: "Ergebnis", art: "mehrzeilig", platzhalter: "Stichworte, keine Zahlen" },
    ],
  };
}

async function fragenZeigen(bereich, kontext) {
  const gliederung = await tabelleLaden(kontext, "ba_gliederung", GLIEDERUNG_SPALTEN);
  if (!kontext.istNochAktuell()) return;
  // Ohne Gliederung fehlt nur die Auswahl des Kapitels.
  eintragslisteZeigen(bereich, kontext, fragenEinstellung(() => gliederung || []));
}

const NACHWEIS_LISTEN = {
  ki: {
    tabelle: "ba_ki_protokoll",
    spalten: "id, erstellt_am, werkzeug, version, datum, einsatzform, betroffene_teile, prompt, output_kurz, eigene_pruefung",
    titel: "KI-Verzeichnis",
    leer: "Noch kein Einsatz.",
    sortieren: neuesteZuerst,
    // Meist wird dasselbe Werkzeug mehrmals benutzt. Deshalb stehen
    // Werkzeug und Version des letzten Eintrags schon drin.
    neu: eintraege => {
      const letzter = neuesteZuerst(eintraege)[0];
      return {
        werkzeug: letzter ? letzter.werkzeug : "",
        version: letzter ? letzter.version : "",
        datum: heuteAlsText(),
        einsatzform: "recherche",
      };
    },
    zeile: eintrag => ({
      titel: [eintrag.werkzeug, eintrag.version].filter(Boolean).join(" "),
      details: [[datumAnzeigen(eintrag.datum), eintrag.betroffene_teile].filter(Boolean).join(" · ")],
      marken: [{ text: bezeichnungVon(KI_EINSATZFORMEN, eintrag.einsatzform), klasse: "akzent" }],
    }),
    kopfZusatz: eintraege => eintraege.length
      ? element("button", {
          type: "button",
          klasse: "zweitrangig klein-knopf",
          beiKlick: ereignis => kiVerzeichnisKopieren(eintraege, ereignis.currentTarget),
        }, "Kopieren")
      : null,
    felder: [
      { name: "werkzeug", beschriftung: "Werkzeug", art: "text", pflicht: true, platzhalter: "z. B. DeepL Write" },
      { name: "version", beschriftung: "Version", art: "text" },
      { name: "datum", beschriftung: "Datum", art: "datum", pflicht: true },
      { name: "einsatzform", beschriftung: "Einsatzform", art: "auswahl", optionen: KI_EINSATZFORMEN },
      { name: "betroffene_teile", beschriftung: "Betroffene Teile", art: "text", platzhalter: "z. B. Kapitel 2.1" },
      { name: "prompt", beschriftung: "Prompt", art: "mehrzeilig" },
      { name: "output_kurz", beschriftung: "Output in Kürze", art: "mehrzeilig" },
      { name: "eigene_pruefung", beschriftung: "Selbst geprüft und geändert", art: "mehrzeilig" },
    ],
  },

  gespraeche: {
    tabelle: "ba_gespraeche",
    spalten: "id, erstellt_am, partner, vertraulich, unternehmen, datum, art, protokollart, audio_vorhanden, im_anhang",
    titel: "Gespräche",
    leer: "Noch keine Gespräche.",
    sortieren: neuesteZuerst,
    neu: () => ({ protokollart: "keins" }),
    zeile: gespraech => ({
      titel: gespraech.partner,
      details: [[
        gespraech.unternehmen,
        gespraech.datum ? datumAnzeigen(gespraech.datum) : "",
        bezeichnungVon(GESPRAECH_ARTEN, gespraech.art),
      ].filter(Boolean).join(" · ")],
      // Grün ist erledigt, grau fehlt noch.
      marken: [
        gespraech.vertraulich ? { text: "vertraulich", klasse: "warnung" } : null,
        { text: "Protokoll", klasse: gespraech.protokollart !== "keins" ? "gut" : "fehlt" },
        { text: "Audio", klasse: gespraech.audio_vorhanden ? "gut" : "fehlt" },
        { text: "Anhang", klasse: gespraech.im_anhang ? "gut" : "fehlt" },
      ].filter(Boolean),
    }),
    felder: [
      { name: "partner", beschriftung: "Interviewpartner", art: "text", pflicht: true, platzhalter: "Name oder Position" },
      { name: "vertraulich", beschriftung: "Vertraulich, nur Position nennen", art: "haken" },
      {
        name: "unternehmen", beschriftung: "Unternehmen", art: "text",
        vorschlaege: gespraeche => bisherigeWerte(gespraeche, "unternehmen", ["Karls Erlebnis-Dorf"]),
      },
      { name: "datum", beschriftung: "Datum", art: "datum" },
      { name: "art", beschriftung: "Art", art: "auswahl", optionen: GESPRAECH_ARTEN, leerOption: true },
      { name: "protokollart", beschriftung: "Protokoll", art: "auswahl", optionen: PROTOKOLL_ARTEN },
      { name: "audio_vorhanden", beschriftung: "Audiodatei vorhanden", art: "haken" },
      { name: "im_anhang", beschriftung: "Im digitalen Anhang", art: "haken" },
    ],
  },

  anhang: {
    tabelle: "ba_anhang",
    spalten: "id, erstellt_am, dateiname, art, abgelegt",
    titel: "Digitaler Anhang",
    leer: "Register leer.",
    sortieren: eintraege => [...eintraege].sort((erste, zweite) =>
      erste.dateiname.localeCompare(zweite.dateiname, "de", { numeric: true })),
    neu: () => ({ art: "sonstiges" }),
    zeile: datei => ({
      titel: datei.dateiname,
      details: [bezeichnungVon(ANHANG_ARTEN, datei.art)],
    }),
    schnellHaken: { feld: "abgelegt", beschriftung: "abgelegt" },
    // Derselbe Stand wie im Cockpit unter "Digitaler Anhang vollständig".
    kopfZusatz: eintraege => {
      const stand = anhangStand(eintraege);
      return stand.gesamt
        ? element("span", { klasse: stand.vollstaendig ? "gut" : "leise" }, `${stand.abgelegt}/${stand.gesamt}`)
        : null;
    },
    felder: [
      { name: "dateiname", beschriftung: "Dateiname", art: "text", pflicht: true },
      { name: "art", beschriftung: "Art", art: "auswahl", optionen: ANHANG_ARTEN },
      { name: "abgelegt", beschriftung: "Abgelegt", art: "haken" },
    ],
  },
};


/* -------------------------------------------------------------------------
   KI-Verzeichnis kopieren

   Legt das Verzeichnis zweimal in die Zwischenablage: als Tabelle für
   Word und als Text mit Tabulatoren für alles andere. Das Programm, in
   das eingefügt wird, nimmt sich die passende Fassung.
   ------------------------------------------------------------------------- */

function kiVerzeichnisKopieren(eintraege, knopf) {
  const zeilen = kiVerzeichnisZeilen(eintraege);
  const alsHtml = kiVerzeichnisHtml(zeilen);
  const alsText = kiVerzeichnisText(zeilen);

  // Safari erlaubt das Kopieren nur direkt beim Antippen. Deshalb wird
  // hier vor dem Kopieren nichts abgewartet.
  // Ältere Browser kennen nur reinen Text. Fehlt die Zwischenablage
  // ganz, endet es in der Meldung "Fehlgeschlagen".
  let kopieren;
  try {
    kopieren = window.ClipboardItem && navigator.clipboard.write
      ? navigator.clipboard.write([new ClipboardItem({
          "text/html": new Blob([alsHtml], { type: "text/html" }),
          "text/plain": new Blob([alsText], { type: "text/plain" }),
        })])
      : navigator.clipboard.writeText(alsText);
  } catch (fehler) {
    kopieren = Promise.reject(fehler);
  }

  kopieren
    .then(() => { knopf.textContent = "Kopiert"; })
    .catch(() => { knopf.textContent = "Fehlgeschlagen"; })
    .finally(() => setTimeout(() => { knopf.textContent = "Kopieren"; }, 2000));
}
