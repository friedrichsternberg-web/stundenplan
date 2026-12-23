/* =========================================================================
   Modul 5: Schreib-Fortschritt

   Fünf Reiter, jeder mit eigener Adresse:
     #/schreiben/gliederung  Gliederung mit Soll- und Ist-Seiten, Regeln
     #/schreiben/word        Leseansicht der Word-Datei (module/word.js)
     #/schreiben/stil        Stilcheck: markiert, schreibt nichts um
     #/schreiben/formalia    Formalia-Checkliste
     #/schreiben/selbstcheck Selbstcheck nach den vier Bewertungsfeldern
   Dazu je Kapitel eine Seite (module/kapitel.js):
     #/schreiben/kapitel/<Kennung>

   Die Regeln stehen in regeln/schreiben.js. Hier gibt es keine KI:
   Der Stilcheck markiert nur nach festen Regeln.
   ========================================================================= */

"use strict";

const SCHREIBEN_REITER = [
  ["gliederung", "Gliederung"],
  ["word", "Word"],
  ["stil", "Stil"],
  ["formalia", "Formalia"],
  ["selbstcheck", "Selbstcheck"],
];

const GLIEDERUNG_SPALTEN = "id, erstellt_am, parent_id, position, titel, soll_seiten, ist_seiten, status, rolle";

const MODUL_SCHREIBEN = {
  schluessel: "schreiben",
  titel: "Schreiben",

  anzeigen(bereich, kontext) {
    const gewaehlt = SCHREIBEN_REITER.some(([schluessel]) => schluessel === kontext.unterseite)
      ? kontext.unterseite
      : SCHREIBEN_REITER[0][0];
    const inhalt = element("div", {}, ladeanzeige());
    // Auch auf einer Kapitelseite ist der Reiter Gliederung markiert.
    bereich.replaceChildren(reiterleiste("schreiben", SCHREIBEN_REITER, gewaehlt), inhalt);

    if (kontext.unterseite === "kapitel") { kapitelZeigen(inhalt, kontext); return; }
    if (gewaehlt === "gliederung") gliederungZeigen(inhalt, kontext);
    if (gewaehlt === "word") wordZeigen(inhalt, kontext);
    if (gewaehlt === "stil") stilZeigen(inhalt, kontext);
    if (gewaehlt === "formalia") formaliaZeigen(inhalt, kontext);
    if (gewaehlt === "selbstcheck") selbstcheckZeigen(inhalt, kontext);
  },
};

const AMPEL_ANZEIGE_KLASSE = { gruen: "gut", gelb: "warnung", rot: "fehler" };


/* -------------------------------------------------------------------------
   Reiter Gliederung

   Oben stehen die Hinweise nach dem Leitfaden, darunter die Gliederung.
   Antippen öffnet die Kapitelseite, dort lässt sich der Punkt bearbeiten.
   Ein Punkt wird zum Unterpunkt, indem man im Formular den
   übergeordneten Punkt wählt. Pfeile verschieben ihn innerhalb seiner
   Ebene.
   ------------------------------------------------------------------------- */

async function gliederungZeigen(inhalt, kontext) {
  const hinweisBereich = element("div");
  const listenBereich = element("div");

  // Das Abgabedatum entscheidet, ob zu wenige Seiten schon rot sind.
  // Fehlt es oder lässt es sich nicht laden, bleibt die Anzeige neutral.
  const [{ data: abgabe }, { data: quellen }, { data: zitate }, { data: wordStand }] = await Promise.all([
    kontext.datenbank.from("ba_termine").select("beginn").eq("schluessel", "abgabe").maybeSingle(),
    kontext.datenbank.from("ba_quellen").select("id, kapitel_id"),
    kontext.datenbank.from("ba_zitate").select("quelle_id, kapitel_id"),
    wordStandLaden(kontext.datenbank),
  ]);
  if (!kontext.istNochAktuell()) return;
  const tageBisAbgabe = abgabe && abgabe.beginn ? tageZwischen(heuteAlsText(), abgabe.beginn) : null;
  inhalt.replaceChildren(element("div", { klasse: "seitenspalte" }, hinweisBereich, listenBereich));

  function hinweiseZeichnen(punkte) {
    const hinweise = gliederungPruefen(punkte);
    const ist = gliederungSumme(punkte, "ist_seiten");
    const soll = gliederungSumme(punkte, "soll_seiten");
    hinweisBereich.replaceChildren(element("section", { klasse: "karte" },
      kartenkopf("Seiten", element("span", { klasse: SEITEN_STAND_KLASSE[seitenStand(ist, tageBisAbgabe)] },
        `${seitenzahl(ist)} / ${SEITEN_MINIMUM}–${SEITEN_MAXIMUM}`)),
      element("p", { klasse: "leise klein" }, `Soll ${seitenzahl(soll)} · inkl. Abbildungen und Tabellen`),
      wordStand ? element("a", { klasse: "textlink klein", href: "#/schreiben/word" }, "Word · " + wordStandText(wordStand.gespeichert_am)) : null,
      wordStand?.adresse ? element("p", { klasse: "klein" }, element("a", { klasse: "textlink", href: wordStartlink(wordStand.adresse) }, "In Word öffnen")) : null,
      hinweise.length
        ? element("ul", { klasse: "hinweisliste" }, ...hinweise.map(hinweis => element("li", {}, hinweis)))
        : punkte.length ? element("p", { klasse: "gut klein" }, "Gliederung entspricht den Regeln.") : null,
    ));
  }

  let allePunkte = [];
  eintragslisteZeigen(listenBereich, kontext, {
    ...gliederungEinstellung(() => allePunkte, punkt => {
      // Ließen sich Quellen oder Zitate nicht laden, fehlt nur die Anzahl.
      if (!quellen || !zitate) return "";
      const anzahl = kapitelZaehlen(allePunkte, quellen, zitate, punkt.id);
      return [
        anzahl.quellen && (anzahl.quellen === 1 ? "1 Quelle" : `${anzahl.quellen} Quellen`),
        anzahl.zitate && (anzahl.zitate === 1 ? "1 Zitat" : `${anzahl.zitate} Zitate`),
      ].filter(Boolean).join(" · ");
    }),
    ziel: punkt => "#/schreiben/kapitel/" + punkt.id,
    nachAenderung: punkte => { allePunkte = punkte; hinweiseZeichnen(punkte); },
  });
}

/* Die Gliederung als Liste. Die Kapitelseite nutzt daraus das Formular.
   "punkte" liefert alle Gliederungspunkte, "zusatz" einen Text je Zeile. */
function gliederungEinstellung(punkte, zusatz = () => "") {
  /* "3 / 12 S.". Bei Kapiteln mit Unterpunkten die errechnete Summe. */
  function seitenZeile(punkt) {
    const ist = gliederungSeiten(punkte(), "ist_seiten").jePunkt.get(punkt.id);
    const soll = gliederungSeiten(punkte(), "soll_seiten").jePunkt.get(punkt.id);
    return `${seitenzahl(ist ? ist.wert : punkt.ist_seiten)} / ${seitenzahl(soll && soll.wert ? soll.wert : punkt.soll_seiten)} S.`;
  }

  return {
    tabelle: "ba_gliederung",
    spalten: GLIEDERUNG_SPALTEN,
    titel: "Gliederung",
    leer: "Noch keine Kapitel.",
    sortieren: alle => gliederungBaum(alle).map(eintrag => eintrag.punkt),
    neu: () => ({ status: "offen", rolle: "normal", ist_seiten: 0 }),
    zeile: punkt => {
      const eintrag = gliederungBaum(punkte()).find(zeile => zeile.punkt.id === punkt.id);
      return {
        titel: `${eintrag ? eintrag.nummer : ""} ${punkt.titel}`,
        titelKlasse: eintrag && eintrag.ebene === 0 ? "stark" : "",
        details: [[seitenZeile(punkt), zusatz(punkt)].filter(Boolean).join(" · ")],
        marken: [{ text: bezeichnungVon(GLIEDERUNG_STATUS, punkt.status), klasse: GLIEDERUNG_STATUS_KLASSE[punkt.status] }],
        ebene: eintrag ? eintrag.ebene : 0,
      };
    },
    pruefen: werte => {
      for (const feld of ["soll_seiten", "ist_seiten"]) {
        if (werte[feld] !== null && (werte[feld] < 0 || werte[feld] > 999)) return "Seiten ungültig.";
      }
      if (werte.ist_seiten === null) werte.ist_seiten = 0;
      return null;
    },
    // Neue Punkte und Punkte mit neuem Oberpunkt kommen ans Ende ihrer Ebene.
    ergaenzen: (werte, punkt, alle) => {
      if (punkt.id && (punkt.parent_id || null) === (werte.parent_id || null)) return {};
      const geschwister = alle.filter(anderer => (anderer.parent_id || null) === (werte.parent_id || null) && anderer.id !== punkt.id);
      return { position: Math.max(0, ...geschwister.map(anderer => anderer.position || 0)) + 1 };
    },
    zusatzKnoepfe: (punkt, werkzeug) => verschiebeKnoepfe(richtung => {
      const geschwister = gliederungBaum(punkte())
        .map(eintrag => eintrag.punkt)
        .filter(anderer => (anderer.parent_id || null) === (punkt.parent_id || null));
      eintragVerschieben(werkzeug, geschwister, punkt, richtung, "position");
    }),
    felder: [
      { name: "titel", beschriftung: "Titel", art: "text", pflicht: true },
      // Ein Punkt kann nicht unter sich selbst oder einem eigenen Unterpunkt stehen.
      { name: "parent_id", beschriftung: "Unterpunkt von", art: "auswahl", leerOption: true,
        optionen: punkt => {
          const gesperrt = punkt && punkt.id ? kapitelMitUnterpunkten(punkte(), punkt.id) : new Set();
          return kapitelAuswahl(punkte()).filter(([kennung]) => !gesperrt.has(kennung));
        } },
      { name: "soll_seiten", beschriftung: "Soll-Seiten", art: "zahl" },
      { name: "ist_seiten", beschriftung: "Ist-Seiten", art: "zahl" },
      { name: "status", beschriftung: "Status", art: "auswahl", optionen: GLIEDERUNG_STATUS },
      { name: "rolle", beschriftung: "Rolle", art: "auswahl", optionen: GLIEDERUNG_ROLLEN },
    ],
  };
}


/* -------------------------------------------------------------------------
   Reiter Stil

   Text einfügen, die Markierungen erscheinen sofort. Der Text bleibt nur
   im Browser, solange die App offen ist; gespeichert wird er nicht.
   ------------------------------------------------------------------------- */

let stilText = "";

async function stilZeigen(inhalt, kontext) {
  const [{ data: woerter, error: fehler }] = await Promise.all([
    kontext.datenbank.from("ba_fuellwoerter").select("id, erstellt_am, wort").order("erstellt_am"),
    word.bereit,
  ]);
  if (!kontext.istNochAktuell()) return;
  if (fehler) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }
  let fuellwoerter = woerter;

  const textfeld = element("textarea", { rows: "8", placeholder: "Text einfügen", "aria-label": "Text", klasse: "stiltext" });
  textfeld.value = stilText;
  const legende = element("div", { klasse: "etiketten links" });
  const ergebnis = element("div", { klasse: "stilergebnis" });
  const wortliste = element("div", { klasse: "schalterreihe" });

  function pruefen() {
    stilText = textfeld.value;
    const { absaetze, zaehler } = stilcheck(stilText, fuellwoerter.map(eintrag => eintrag.wort));
    legende.replaceChildren(...STIL_ARTEN
      .filter(([art]) => zaehler[art])
      .map(([art, anzeige]) => element("span", { klasse: "etikett stil-" + art }, `${anzeige} ${zaehler[art]}`)));
    ergebnis.replaceChildren(...absaetze.map(absatz =>
      element("p", { klasse: absatz.einSatz ? "ein-satz" : "" },
        ...absatz.saetze.flatMap((satz, stelle) => [
          stelle ? " " : "",
          element("span", { klasse: satz.zuLang ? "zu-lang" : "" },
            ...satz.teile.map(teil => teil.art ? element("mark", { klasse: "stil-" + teil.art }, teil.text) : teil.text)),
        ]))));
    if (stilText.trim() && !legende.childElementCount) legende.append(element("span", { klasse: "gut" }, "Keine Auffälligkeiten."));
  }

  // Ist auf diesem Gerät eine Word-Datei geöffnet, lässt sich ein Kapitel wählen.
  const kapitel = word.dokument ? word.dokument.kapitel.filter(eintrag => eintrag.haupttext) : [];
  const ausWord = kapitel.length
    ? element("select", { "aria-label": "Kapitel aus Word" },
        element("option", { value: "" }, "Kapitel aus Word"),
        ...kapitel.map(eintrag => element("option", { value: eintrag.stelle }, `${eintrag.nummer} ${eintrag.titel}`)))
    : null;
  if (ausWord) {
    ausWord.addEventListener("change", () => {
      if (ausWord.value === "") return;
      textfeld.value = wordKapitelText(word.dokument.seiten, Number(ausWord.value));
      pruefen();
    });
  }

  let zeitgeber = null;
  textfeld.addEventListener("input", () => {
    clearTimeout(zeitgeber);
    zeitgeber = setTimeout(pruefen, 250);
  });

  function woerterZeichnen() {
    const eingabe = element("input", { type: "text", placeholder: "Füllwort", "aria-label": "Füllwort hinzufügen", klasse: "wort-eingabe" });
    wortliste.replaceChildren(
      ...fuellwoerter.map(eintrag => element("span", { klasse: "schalter an" },
        eintrag.wort,
        element("button", {
          type: "button", klasse: "entfernen", "aria-label": eintrag.wort + " entfernen",
          beiKlick: async () => {
            fuellwoerter = fuellwoerter.filter(anderer => anderer.id !== eintrag.id);
            woerterZeichnen();
            pruefen();
            const { error } = await kontext.datenbank.from("ba_fuellwoerter").delete().eq("id", eintrag.id);
            if (!error) return;
            fuellwoerter = [...fuellwoerter, eintrag];
            woerterZeichnen();
            pruefen();
            kontext.hinweisZeigen("Speichern fehlgeschlagen.");
          },
        }, "×"))),
      element("form", {
        klasse: "wort-formular",
        beiAbsenden: async ereignis => {
          ereignis.preventDefault();
          const wort = eingabe.value.trim();
          if (!wort || fuellwoerter.some(anderer => anderer.wort.toLowerCase() === wort.toLowerCase())) return;
          const { data: neu, error } = await kontext.datenbank.from("ba_fuellwoerter").insert({ wort }).select("id, erstellt_am, wort").single();
          if (error) { kontext.hinweisZeigen("Speichern fehlgeschlagen."); return; }
          fuellwoerter.push(neu);
          woerterZeichnen();
          pruefen();
          wortliste.querySelector(".wort-eingabe").focus();
        },
      }, eingabe),
    );
  }

  inhalt.replaceChildren(element("div", { klasse: "spalten" },
    element("section", { klasse: "karte" },
      kartenkopf("Stilcheck"),
      ausWord,
      textfeld,
      legende,
      ergebnis,
    ),
    element("section", { klasse: "karte" },
      kartenkopf("Füllwörter"),
      wortliste,
    ),
  ));
  woerterZeichnen();
  pruefen();
}


/* -------------------------------------------------------------------------
   Reiter Formalia
   ------------------------------------------------------------------------- */

function checklisteEinstellung(liste, titel, gruppe) {
  return {
    tabelle: "ba_checkpunkte",
    spalten: "id, erstellt_am, liste, gruppe, text, erledigt, ampel, reihenfolge",
    titel,
    leer: "Noch keine Punkte.",
    sortieren: punkte => [...punkte].sort((erster, zweiter) =>
      (erster.reihenfolge || 0) - (zweiter.reihenfolge || 0)
      || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || "")),
    ergaenzen: (werte, punkt, punkte) => punkt.id ? {} : {
      liste,
      gruppe: gruppe || null,
      reihenfolge: Math.max(0, ...punkte.map(anderer => anderer.reihenfolge || 0)) + 1,
    },
    felder: [{ name: "text", beschriftung: "Punkt", art: "mehrzeilig", pflicht: true }],
  };
}

async function formaliaZeigen(inhalt, kontext) {
  const einstellung = checklisteEinstellung("formalia", "Formalia");
  eintragslisteZeigen(inhalt, kontext, {
    ...einstellung,
    laden: async () => {
      const { data, error } = await kontext.datenbank.from("ba_checkpunkte").select(einstellung.spalten).eq("liste", "formalia");
      return error ? null : data;
    },
    zeile: punkt => ({ titel: punkt.text }),
    schnellHaken: { feld: "erledigt", beschriftung: "erledigt" },
    kopfZusatz: punkte => {
      const erledigt = punkte.filter(punkt => punkt.erledigt).length;
      return element("span", { klasse: erledigt === punkte.length && punkte.length ? "gut" : "leise" }, `${erledigt}/${punkte.length}`);
    },
  });
}


/* -------------------------------------------------------------------------
   Reiter Selbstcheck

   Eine Karte je Bewertungsfeld. Die Unterpunkte stammen aus der
   Gutachtenvorlage der HWR und werden von Hand eingetragen.
   ------------------------------------------------------------------------- */

async function selbstcheckZeigen(inhalt, kontext) {
  const spalten = "id, erstellt_am, liste, gruppe, text, erledigt, ampel, reihenfolge";
  const { data: punkte, error: fehler } = await kontext.datenbank.from("ba_checkpunkte").select(spalten).eq("liste", "selbstcheck");
  if (!kontext.istNochAktuell()) return;
  if (fehler) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  const bereiche = BEWERTUNGSFELDER.map(() => element("div"));
  inhalt.replaceChildren(
    punkte.length ? "" : element("p", { klasse: "leise klein einleitung" }, "Unterpunkte aus der Gutachtenvorlage eintragen."),
    element("div", { klasse: "raster" }, ...bereiche),
  );

  BEWERTUNGSFELDER.forEach((feld, stelle) => {
    const einstellung = checklisteEinstellung("selbstcheck", feld, feld);
    eintragslisteZeigen(bereiche[stelle], kontext, {
      ...einstellung,
      laden: async () => punkte.filter(punkt => punkt.gruppe === feld),
      zeile: punkt => ({
        titel: punkt.text,
        marken: [{ text: punkt.ampel ? bezeichnungVon(AMPELN, punkt.ampel) : "offen", klasse: "ampel " + (AMPEL_ANZEIGE_KLASSE[punkt.ampel] || "fehlt") }],
      }),
      kopfZusatz: eintraege => {
        const ampel = feldAmpel(eintraege);
        return ampel
          ? element("span", { klasse: "ampelpunkt " + AMPEL_ANZEIGE_KLASSE[ampel], role: "img", "aria-label": "Ampel " + bezeichnungVon(AMPELN, ampel) })
          : null;
      },
      felder: [
        ...einstellung.felder,
        { name: "ampel", beschriftung: "Ampel", art: "auswahl", leerOption: true, optionen: AMPELN },
      ],
    });
  });
}
