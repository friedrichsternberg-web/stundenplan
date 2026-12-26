/* =========================================================================
   Modul Empirie: organisiert die Erhebung

   Drei Reiter, jeder mit eigener Adresse:
     #/empirie/tage         Erhebungstage, oben der Stand je Auslastung
     #/empirie/gespraeche   Gespräche und ihre Protokolle
     #/empirie/datenzugang  welche Daten gebraucht werden und ob sie da sind

   Mit einer Kennung dahinter öffnet sich gleich das Formular des Eintrags.
   Ergebnisse und Zahlen von Karls stehen nie hier, nur ihre Bezeichnung.
   ========================================================================= */

"use strict";

const EMPIRIE_REITER = [
  ["tage", "Erhebungstage"],
  ["gespraeche", "Gespräche"],
  ["datenzugang", "Datenzugang"],
];

const MODUL_EMPIRIE = {
  schluessel: "empirie",
  titel: "Empirie",

  anzeigen(bereich, kontext) {
    // Ohne oder mit unbekannter Unterseite ist der erste Reiter offen.
    const gewaehlt = EMPIRIE_REITER.some(([schluessel]) => schluessel === kontext.unterseite)
      ? kontext.unterseite
      : EMPIRIE_REITER[0][0];

    const stand = element("div");
    const liste = element("div", {}, ladeanzeige());
    bereich.replaceChildren(reiterleiste("empirie", EMPIRIE_REITER, gewaehlt), stand, liste);

    const einstellung = EMPIRIE_LISTEN[gewaehlt];
    eintragslisteZeigen(liste, kontext, gewaehlt === "tage"
      ? { ...einstellung, nachAenderung: tage => stand.replaceChildren(erhebungsstand(tage)) }
      : einstellung);
  },
};

/* Je Auslastung: wie viele der Tage schon erledigt sind. Eine Gruppe ohne
   Tag fällt auf, denn der Vergleich braucht alle drei. */
function erhebungsstand(tage) {
  if (!tage.length) return "";
  return element("section", { klasse: "karte" },
    kartenkopf("Erledigt je Auslastung"),
    element("div", { klasse: "erhebungsstand" }, ...tageJeAuslastung(tage).map(({ auslastung, erledigt, gesamt }) =>
      element("div", {},
        element("span", { klasse: "leise klein" }, bezeichnungVon(AUSLASTUNGEN, auslastung)),
        gesamt
          ? element("strong", {}, `${erledigt}/${gesamt}`)
          : element("strong", { klasse: "warnung" }, "fehlt"),
        fortschrittsbalken(gesamt ? erledigt / gesamt : 0)))),
  );
}


/* -------------------------------------------------------------------------
   Die drei Listen
   ------------------------------------------------------------------------- */

/* Farbe der Statusmarke: offen fällt auf, freigegeben ist grün. */
const DATENZUGANG_KLASSE = { offen: "warnung", angefragt: "akzent", abgelehnt: "fehler", freigegeben: "gut" };

const EMPIRIE_LISTEN = {
  tage: {
    tabelle: "ba_erhebungstage",
    spalten: "id, erstellt_am, datum, auslastung, attraktionen, status, notiz, daten_gesichert",
    titel: "Erhebungstage",
    leer: "Noch keine Tage.",
    sortieren: erhebungstageSortieren,
    // Verglichen werden dieselben Attraktionen. Deshalb stehen die vom
    // letzten Eintrag schon drin.
    neu: tage => ({ auslastung: "mittel", status: "geplant", attraktionen: tage.length ? tage[tage.length - 1].attraktionen : "" }),
    zeile: tag => ({
      titel: datumAnzeigen(tag.datum),
      titelKlasse: tag.status === "ausgefallen" ? "leise" : "",
      details: [tag.attraktionen, tag.notiz],
      marken: [
        ...erhebungstagHinweise(tag, heuteAlsText()).map(([text, klasse]) => ({ text, klasse })),
        { text: bezeichnungVon(AUSLASTUNGEN, tag.auslastung) },
      ],
    }),
    felder: [
      { name: "datum", beschriftung: "Datum", art: "datum", pflicht: true },
      { name: "auslastung", beschriftung: "Erwartete Auslastung", art: "auswahl", optionen: AUSLASTUNGEN },
      { name: "attraktionen", beschriftung: "Attraktionen", art: "text" },
      { name: "status", beschriftung: "Status", art: "auswahl", optionen: ERHEBUNG_STATUS },
      { name: "daten_gesichert", beschriftung: "Daten extern gesichert", art: "haken", sichtbar: werte => werte.status === "erledigt" },
      { name: "notiz", beschriftung: "Notiz", hinweis: OHNE_FIRMENZAHLEN, art: "mehrzeilig", platzhalter: "Wetter, Besonderheiten" },
    ],
  },

  gespraeche: {
    tabelle: "ba_gespraeche",
    spalten: "id, erstellt_am, partner, vertraulich, unternehmen, datum, art, protokollart, audio_vorhanden, einwilligung, im_anhang",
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
        einwilligungFehlt(gespraech) ? { text: "Einwilligung fehlt", klasse: "fehler" } : null,
        gespraech.vertraulich ? { text: "vertraulich", klasse: "warnung" } : null,
        { text: "Protokoll", klasse: gespraech.protokollart !== "keins" ? "gut" : "fehlt" },
        { text: "Audio", klasse: gespraech.audio_vorhanden ? "gut" : "fehlt" },
        { text: "Anhang", klasse: gespraech.im_anhang ? "gut" : "fehlt" },
      ],
    }),
    warnen: gespraech => einwilligungFehlt(gespraech) ? "Audiodatei ohne Einwilligung." : null,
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
      { name: "einwilligung", beschriftung: "Einwilligung liegt vor", art: "haken" },
      { name: "audio_vorhanden", beschriftung: "Audiodatei vorhanden", art: "haken" },
      { name: "im_anhang", beschriftung: "Im digitalen Anhang", art: "haken" },
    ],
  },

  datenzugang: {
    tabelle: "ba_datenzugang",
    spalten: "id, erstellt_am, bezeichnung, status",
    titel: "Datenzugang",
    leer: "Noch nichts eingetragen.",
    sortieren: datenzugangSortieren,
    neu: () => ({ status: "offen" }),
    zeile: eintrag => ({
      titel: eintrag.bezeichnung,
      marken: [{ text: bezeichnungVon(DATENZUGANG_STATUS, eintrag.status), klasse: DATENZUGANG_KLASSE[eintrag.status] }],
    }),
    felder: [
      { name: "bezeichnung", beschriftung: "Benötigte Daten", art: "text", pflicht: true, platzhalter: "z. B. Kassendaten einer Saison" },
      { name: "status", beschriftung: "Status", art: "auswahl", optionen: DATENZUGANG_STATUS },
    ],
  },
};
