/* =========================================================================
   Modul 5: Schreib-Fortschritt

   Vier Reiter, jeder mit eigener Adresse:
     #/schreiben/gliederung  Gliederung mit Soll- und Ist-Seiten, Regeln
     #/schreiben/stil        Stilcheck: markiert, schreibt nichts um
     #/schreiben/formalia    Formalia-Checkliste
     #/schreiben/selbstcheck Selbstcheck nach den vier Bewertungsfeldern

   Die Regeln stehen in regeln/schreiben.js. Hier gibt es keine KI:
   Der Stilcheck markiert nur nach festen Regeln.
   ========================================================================= */

"use strict";

const SCHREIBEN_REITER = [
  ["gliederung", "Gliederung"],
  ["stil", "Stil"],
  ["formalia", "Formalia"],
  ["selbstcheck", "Selbstcheck"],
];

const MODUL_SCHREIBEN = {
  schluessel: "schreiben",
  titel: "Schreiben",

  anzeigen(bereich, kontext) {
    const gewaehlt = SCHREIBEN_REITER.some(([schluessel]) => schluessel === kontext.unterseite)
      ? kontext.unterseite
      : SCHREIBEN_REITER[0][0];
    const inhalt = element("div", {}, element("p", { klasse: "leise" }, "Lädt …"));
    bereich.replaceChildren(reiterleiste("schreiben", SCHREIBEN_REITER, gewaehlt), inhalt);

    if (gewaehlt === "gliederung") gliederungZeigen(inhalt, kontext);
    if (gewaehlt === "stil") stilZeigen(inhalt, kontext);
    if (gewaehlt === "formalia") formaliaZeigen(inhalt, kontext);
    if (gewaehlt === "selbstcheck") selbstcheckZeigen(inhalt, kontext);
  },
};

const GLIEDERUNG_STATUS_KLASSE = { offen: "fehlt", entwurf: "warnung", ueberarbeitet: "akzent", fertig: "gut" };
const AMPEL_ANZEIGE_KLASSE = { gruen: "gut", gelb: "warnung", rot: "fehler" };

/* Seitenzahl mit Komma: 2.5 → "2,5". */
const seitenzahl = wert => wert === null || wert === undefined ? "–" : String(Number(wert)).replace(".", ",");


/* -------------------------------------------------------------------------
   Reiter Gliederung

   Oben stehen die Hinweise nach dem Leitfaden, darunter die Gliederung.
   Ein Punkt wird zum Unterpunkt, indem man im Formular den
   übergeordneten Punkt wählt. Pfeile verschieben ihn innerhalb seiner
   Ebene.
   ------------------------------------------------------------------------- */

async function gliederungZeigen(inhalt, kontext) {
  const hinweisBereich = element("div");
  const listenBereich = element("div");

  // Das Abgabedatum entscheidet, ob zu wenige Seiten schon rot sind.
  // Fehlt es oder lässt es sich nicht laden, bleibt die Anzeige neutral.
  const { data: abgabe } = await kontext.datenbank
    .from("ba_termine").select("beginn").eq("schluessel", "abgabe").maybeSingle();
  if (!kontext.istNochAktuell()) return;
  const tageBisAbgabe = abgabe && abgabe.beginn ? tageZwischen(heuteAlsText(), abgabe.beginn) : null;
  inhalt.replaceChildren(hinweisBereich, listenBereich);

  function hinweiseZeichnen(punkte) {
    const hinweise = gliederungPruefen(punkte);
    const ist = gliederungSumme(punkte, "ist_seiten");
    const soll = gliederungSumme(punkte, "soll_seiten");
    hinweisBereich.replaceChildren(element("section", { klasse: "karte" },
      kartenkopf("Seiten", element("span", { klasse: SEITEN_STAND_KLASSE[seitenStand(ist, tageBisAbgabe)] },
        `${seitenzahl(ist)} / ${SEITEN_MINIMUM}–${SEITEN_MAXIMUM}`)),
      element("p", { klasse: "leise klein" }, `Soll ${seitenzahl(soll)} · inkl. Abbildungen und Tabellen`),
      hinweise.length
        ? element("ul", { klasse: "hinweisliste" }, ...hinweise.map(hinweis => element("li", {}, hinweis)))
        : punkte.length ? element("p", { klasse: "gut klein" }, "Gliederung entspricht den Regeln.") : null,
    ));
  }

  // Alle Punkte unterhalb eines Punktes, damit er nicht unter sich selbst
  // oder unter einen eigenen Unterpunkt gehängt werden kann.
  function nachkommen(punkte, kennung) {
    const gefunden = new Set([kennung]);
    let gewachsen = true;
    while (gewachsen) {
      gewachsen = false;
      for (const punkt of punkte) {
        if (punkt.parent_id && gefunden.has(punkt.parent_id) && !gefunden.has(punkt.id)) {
          gefunden.add(punkt.id);
          gewachsen = true;
        }
      }
    }
    return gefunden;
  }

  let allePunkte = [];

  /* "3 / 12 S.". Bei Kapiteln mit Unterpunkten die errechnete Summe. */
  function seitenZeile(punkt) {
    const ist = gliederungSeiten(allePunkte, "ist_seiten").jePunkt.get(punkt.id);
    const soll = gliederungSeiten(allePunkte, "soll_seiten").jePunkt.get(punkt.id);
    return `${seitenzahl(ist ? ist.wert : punkt.ist_seiten)} / ${seitenzahl(soll && soll.wert ? soll.wert : punkt.soll_seiten)} S.`;
  }

  eintragslisteZeigen(listenBereich, kontext, {
    tabelle: "ba_gliederung",
    spalten: "id, erstellt_am, parent_id, position, titel, soll_seiten, ist_seiten, status, rolle",
    titel: "Gliederung",
    leer: "Noch keine Kapitel.",
    sortieren: punkte => gliederungBaum(punkte).map(eintrag => eintrag.punkt),
    neu: () => ({ status: "offen", rolle: "normal", ist_seiten: 0 }),
    zeile: punkt => {
      const eintrag = gliederungBaum(allePunkte).find(zeile => zeile.punkt.id === punkt.id);
      return {
        titel: `${eintrag ? eintrag.nummer : ""} ${punkt.titel}`,
        titelKlasse: eintrag && eintrag.ebene === 0 ? "stark" : "",
        details: [seitenZeile(punkt)],
        marken: [{ text: bezeichnungVon(GLIEDERUNG_STATUS, punkt.status), klasse: GLIEDERUNG_STATUS_KLASSE[punkt.status] }],
        ebene: eintrag ? eintrag.ebene : 0,
      };
    },
    nachAenderung: punkte => { allePunkte = punkte; hinweiseZeichnen(punkte); },
    pruefen: werte => {
      for (const feld of ["soll_seiten", "ist_seiten"]) {
        if (werte[feld] !== null && (werte[feld] < 0 || werte[feld] > 999)) return "Seiten ungültig.";
      }
      if (werte.ist_seiten === null) werte.ist_seiten = 0;
      return null;
    },
    // Neue Punkte und Punkte mit neuem Oberpunkt kommen ans Ende ihrer Ebene.
    ergaenzen: (werte, punkt, punkte) => {
      if (punkt.id && (punkt.parent_id || null) === (werte.parent_id || null)) return {};
      const geschwister = punkte.filter(anderer => (anderer.parent_id || null) === (werte.parent_id || null) && anderer.id !== punkt.id);
      return { position: Math.max(0, ...geschwister.map(anderer => anderer.position || 0)) + 1 };
    },
    zusatzKnoepfe: (punkt, werkzeug) => [
      element("button", { type: "button", klasse: "zweitrangig", "aria-label": "Nach oben", beiKlick: () => verschieben(punkt, -1, werkzeug) }, "↑"),
      element("button", { type: "button", klasse: "zweitrangig", "aria-label": "Nach unten", beiKlick: () => verschieben(punkt, 1, werkzeug) }, "↓"),
    ],
    felder: [
      { name: "titel", beschriftung: "Titel", art: "text", pflicht: true },
      { name: "parent_id", beschriftung: "Unterpunkt von", art: "auswahl", leerOption: true,
        optionen: punkt => {
          const gesperrt = punkt && punkt.id ? nachkommen(allePunkte, punkt.id) : new Set();
          return gliederungBaum(allePunkte)
            .filter(eintrag => !gesperrt.has(eintrag.punkt.id))
            .map(eintrag => [eintrag.punkt.id, `${eintrag.nummer} ${eintrag.punkt.titel}`]);
        } },
      { name: "soll_seiten", beschriftung: "Soll-Seiten", art: "zahl" },
      { name: "ist_seiten", beschriftung: "Ist-Seiten", art: "zahl" },
      { name: "status", beschriftung: "Status", art: "auswahl", optionen: GLIEDERUNG_STATUS },
      { name: "rolle", beschriftung: "Rolle", art: "auswahl", optionen: GLIEDERUNG_ROLLEN },
    ],
  });

  /* Tauscht die Position mit dem Nachbarn derselben Ebene. Danach werden
     alle Geschwister durchnummeriert, damit keine gleichen Positionen
     übrig bleiben. */
  async function verschieben(punkt, richtung, werkzeug) {
    const geschwister = gliederungBaum(allePunkte)
      .map(eintrag => eintrag.punkt)
      .filter(anderer => (anderer.parent_id || null) === (punkt.parent_id || null));
    const stelle = geschwister.indexOf(punkt);
    const ziel = stelle + richtung;
    if (ziel < 0 || ziel >= geschwister.length) return;
    [geschwister[stelle], geschwister[ziel]] = [geschwister[ziel], geschwister[stelle]];

    const aenderungen = geschwister
      .map((anderer, neueStelle) => ({ anderer, position: neueStelle + 1 }))
      .filter(({ anderer, position }) => anderer.position !== position);
    const vorher = aenderungen.map(({ anderer }) => anderer.position);
    const positionenSetzen = positionen => {
      aenderungen.forEach(({ anderer }, stelle) => { anderer.position = positionen[stelle]; });
      werkzeug.geaendert();
      werkzeug.neuZeichnen();
    };
    positionenSetzen(aenderungen.map(({ position }) => position));
    for (const { anderer, position } of aenderungen) {
      const ok = await werkzeug.speichern(kontext.datenbank.from("ba_gliederung").update({ position }).eq("id", anderer.id));
      if (!ok) {
        positionenSetzen(vorher);
        kontext.hinweisZeigen("Speichern fehlgeschlagen.");
        return;
      }
    }
  }
}


/* -------------------------------------------------------------------------
   Reiter Stil

   Text einfügen, die Markierungen erscheinen sofort. Der Text bleibt nur
   im Browser, solange die App offen ist; gespeichert wird er nicht.
   ------------------------------------------------------------------------- */

let stilText = "";

async function stilZeigen(inhalt, kontext) {
  const { data: woerter, error: fehler } = await kontext.datenbank
    .from("ba_fuellwoerter").select("id, erstellt_am, wort").order("erstellt_am");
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

  inhalt.replaceChildren(
    element("section", { klasse: "karte" },
      kartenkopf("Stilcheck"),
      textfeld,
      legende,
      ergebnis,
    ),
    element("section", { klasse: "karte" },
      kartenkopf("Füllwörter"),
      wortliste,
    ),
  );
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
    ...bereiche,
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
