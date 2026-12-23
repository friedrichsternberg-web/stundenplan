/* =========================================================================
   Fahrplan, der zweite Reiter im Cockpit (#/cockpit/fahrplan)

   Jede Etappe ist eine Karte zum Aufklappen: Zeitraum, erledigte Schritte,
   der Satz "Fertig, wenn" und die Liste ihrer Schritte. Laufende und
   überfällige Etappen sind von Anfang an offen.

   Die Schritte nutzen den Baustein Eintragsliste, eine Liste je Etappe.
   Für das Formular einer Etappe dient das Formular desselben Bausteins.
   Die Regeln stehen in regeln/fahrplan.js.
   ========================================================================= */

"use strict";

const ETAPPE_MARKE = {
  laeuft: ["läuft", "akzent"],
  ueberfaellig: ["überfällig", "fehler"],
  abgeschlossen: ["abgeschlossen", "gut"],
};

const ETAPPE_SPALTEN = "id, erstellt_am, name, beginn, ende, fertig_wenn, abgeschlossen, reihenfolge";
const SCHRITT_SPALTEN = "id, erstellt_am, text, erledigt, erledigt_am, faellig_am, etappe_id, kapitel_id, reihenfolge";

/* Schlüssel für die Liste der Schritte, die zu keiner Etappe gehören. */
const OHNE_ETAPPE = "";

/* Welche Karten auf- oder zugeklappt wurden. Bleibt beim Wechsel zwischen
   den Reitern erhalten, bis die App neu geladen wird. */
const etappeAufgeklappt = new Map();

function zeitraumAnzeigen({ beginn, ende }) {
  if (beginn && ende) return datumAnzeigen(beginn, ende);
  if (ende) return "bis " + DATUM_KURZ.format(datumAlsUtc(ende));
  if (beginn) return "ab " + DATUM_KURZ.format(datumAlsUtc(beginn));
  return "ohne Zeitraum";
}

const naechsteReihenfolge = eintraege => Math.max(0, ...eintraege.map(eintrag => eintrag.reihenfolge || 0)) + 1;

/* Eine Liste von Schritten. Fahrplan und Kapitelseite nutzen sie beide.
   "punkte" und "etappen" liefern Gliederung und Etappen für die Auswahl,
   "zusatzText" je Zeile, was die Seite nicht schon zeigt. */
function schrittEinstellung(punkte, etappen, zusatzText) {
  return {
    tabelle: "ba_schritte",
    spalten: SCHRITT_SPALTEN,
    titel: "Schritte",
    leer: "Keine Schritte.",
    sortieren: schritteSortieren,
    zeile: schritt => {
      const frist = schrittFrist(schritt, heuteAlsText());
      return {
        titel: schritt.text,
        details: [[
          schritt.erledigt
            ? schritt.erledigt_am && "erledigt " + datumAnzeigen(schritt.erledigt_am)
            : schritt.faellig_am && "fällig " + datumAnzeigen(schritt.faellig_am),
          zusatzText(schritt),
        ].filter(Boolean).join(" · ")],
        marken: [{ text: frist, klasse: frist === "überfällig" ? "fehler" : "" }],
      };
    },
    schnellHaken: {
      feld: "erledigt",
      beschriftung: "erledigt",
      ergaenzen: erledigt => ({ erledigt_am: erledigt ? heuteAlsText() : null }),
    },
    ergaenzen: (werte, schritt, schritte) => schritt.id ? {} : { reihenfolge: naechsteReihenfolge(schritte) },
    felder: [
      { name: "text", beschriftung: "Schritt", art: "text", pflicht: true },
      { name: "faellig_am", beschriftung: "Fällig am", art: "datum" },
      { name: "etappe_id", beschriftung: "Etappe", art: "auswahl", leerOption: true,
        optionen: () => etappenSortieren(etappen()).map(etappe => [etappe.id, etappe.name]) },
      { name: "kapitel_id", beschriftung: "Kapitel", art: "auswahl", leerOption: true, optionen: () => kapitelAuswahl(punkte()) },
    ],
  };
}

async function fahrplanZeigen(inhalt, kontext) {
  const { datenbank } = kontext;
  const antworten = await Promise.all([
    datenbank.from("ba_etappen").select(ETAPPE_SPALTEN),
    datenbank.from("ba_schritte").select(SCHRITT_SPALTEN),
    datenbank.from("ba_gliederung").select("id, erstellt_am, parent_id, position, titel"),
    datenbank.from("ba_termine").select("beginn").eq("schluessel", "abgabe").maybeSingle(),
  ]);
  if (!kontext.istNochAktuell()) return;
  if (antworten.some(antwort => antwort.error)) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  const [etappen, alleSchritte, gliederung, abgabe] = antworten.map(antwort => antwort.data);
  const abgabeDatum = abgabe ? abgabe.beginn : null;

  // Der Zustand der Etappen hat dieselbe Form wie in der Eintragsliste.
  const zustand = { eintraege: etappen, bearbeitet: null, formular: null };
  const listen = new Map();   // Etappe → Schrittliste mit eigenem Bereich
  const karten = new Map();   // Etappe → Funktion, die Kopf und Hinweise erneuert


  /* --- Schritte ---------------------------------------------------------- */

  /* Die Liste einer Etappe. Sie entsteht einmal und wird beim Neuzeichnen
     nur wieder eingesetzt. So bleibt ein offenes Formular erhalten. */
  function schrittliste(etappeKennung) {
    if (!listen.has(etappeKennung)) {
      const eintraege = alleSchritte.filter(schritt => (schritt.etappe_id || OHNE_ETAPPE) === etappeKennung);
      const liste = { bereich: element("div"), zustand: { eintraege, bearbeitet: null }, einstellung: listenEinstellung(etappeKennung) };
      listen.set(etappeKennung, liste);
      eintragslisteZeichnen(liste.bereich, kontext, liste.einstellung, liste.zustand);
    }
    return listen.get(etappeKennung);
  }

  const schritteVon = etappeKennung => schrittliste(etappeKennung).zustand.eintraege;

  /* Setzt einen Schritt in die Liste der Etappe, die jetzt in ihm steht. */
  function einsortieren(schritt, bisher) {
    const alteListe = schrittliste(bisher);
    const neueListe = schrittliste(schritt.etappe_id || OHNE_ETAPPE);
    if (alteListe === neueListe) return;
    alteListe.zustand.eintraege = alteListe.zustand.eintraege.filter(anderer => anderer !== schritt);
    neueListe.zustand.eintraege.push(schritt);
    eintragslisteZeichnen(neueListe.bereich, kontext, neueListe.einstellung, neueListe.zustand);
    zeichnen();
  }

  function listenEinstellung(etappeKennung) {
    return {
      ...schrittEinstellung(() => gliederung, () => zustand.eintraege, schritt => kapitelName(gliederung, schritt.kapitel_id)),
      eingebettet: true,
      neu: () => ({ etappe_id: etappeKennung || null }),
      // Neue Schritte kommen ans Ende, über alle Etappen gezählt.
      ergaenzen: (werte, schritt) => schritt.id ? {}
        : { reihenfolge: naechsteReihenfolge([...listen.values()].flatMap(liste => liste.zustand.eintraege)) },
      nachSpeichern: schritt => einsortieren(schritt, etappeKennung),
      nachAenderung: () => { if (karten.has(etappeKennung)) karten.get(etappeKennung)(); },
    };
  }


  /* --- Etappen ------------------------------------------------------------ */

  const werkzeug = {
    kontext,
    zustand,
    neuZeichnen: zeichnen,
    speichern: datenbankAnfrage,

    /* Die Datenbank löst beim Löschen einer Etappe nur die Zuordnung ihrer
       Schritte. Hier passiert dasselbe: Sie wandern zu "Ohne Etappe". */
    geaendert() {
      const vorhanden = new Set(zustand.eintraege.map(etappe => etappe.id));
      for (const kennung of [...listen.keys()]) {
        if (kennung === OHNE_ETAPPE || vorhanden.has(kennung)) continue;
        for (const schritt of [...schritteVon(kennung)]) {
          schritt.etappe_id = null;
          schrittliste(OHNE_ETAPPE).zustand.eintraege.push(schritt);
        }
        listen.delete(kennung);
        karten.delete(kennung);
        const ohne = schrittliste(OHNE_ETAPPE);
        eintragslisteZeichnen(ohne.bereich, kontext, ohne.einstellung, ohne.zustand);
      }
    },

    einstellung: {
      tabelle: "ba_etappen",
      spalten: ETAPPE_SPALTEN,
      zeile: etappe => ({ titel: etappe.name }),
      felder: [
        { name: "name", beschriftung: "Etappe", art: "text", pflicht: true },
        { name: "beginn", beschriftung: "Beginn", art: "datum" },
        { name: "ende", beschriftung: "Ende", art: "datum" },
        { name: "fertig_wenn", beschriftung: "Fertig, wenn", art: "text" },
      ],
      pruefen: werte => werte.beginn && werte.ende && werte.ende < werte.beginn ? "Ende liegt vor Beginn." : null,
      ergaenzen: (werte, etappe) => etappe.id ? {} : {
        reihenfolge: naechsteReihenfolge(zustand.eintraege),
      },
      zusatzKnoepfe: etappe => verschiebeKnoepfe(richtung =>
        eintragVerschieben(werkzeug, etappenSortieren(zustand.eintraege), etappe, richtung, "reihenfolge")),
    },
  };

  /* Dasselbe Formular kommt beim Neuzeichnen wieder hinein. */
  function etappenformular(etappe) {
    const kennung = etappe.id || "neu";
    if (!zustand.formular || zustand.formular.kennung !== kennung) {
      zustand.formular = { kennung, inhalt: eintragsformular(werkzeug, etappe) };
    }
    return zustand.formular.inhalt;
  }

  function bearbeiten(kennung) {
    zustand.bearbeitet = kennung;
    zeichnen();
    const erstesFeld = zustand.formular && zustand.formular.inhalt.querySelector("input");
    if (kennung === "neu" && erstesFeld) erstesFeld.focus();
  }

  async function abschliessen(etappe, abgeschlossen) {
    const setzen = wert => {
      etappe.abgeschlossen = wert;
      etappeAufgeklappt.set(etappe.id, !wert);
      zeichnen();
    };
    setzen(abgeschlossen);
    if (await datenbankAnfrage(datenbank.from("ba_etappen").update({ abgeschlossen }).eq("id", etappe.id))) return;
    setzen(!abgeschlossen);
    kontext.hinweisZeigen("Speichern fehlgeschlagen.");
  }

  function etappenkarte(etappe) {
    const kopf = element("summary");
    const hinweisbereich = element("div");

    function erneuern() {
      const heute = heuteAlsText();
      const schritte = schritteVon(etappe.id);
      const { erledigt, gesamt } = schritteZaehlen(schritte);
      const marke = ETAPPE_MARKE[etappeZustand(etappe, heute)];
      kopf.replaceChildren(
        element("span", { klasse: "eintragstext" },
          element("span", { klasse: "stark" }, etappe.name),
          element("span", { klasse: "leise klein" }, `${zeitraumAnzeigen(etappe)} · ${erledigt}/${gesamt} erledigt`),
        ),
        marke ? element("span", { klasse: "etikett " + marke[1] }, marke[0]) : "",
      );
      const hinweise = etappeHinweise(etappe, schritte, abgabeDatum);
      const gleichzeitig = gleichzeitigeEtappen(etappe, zustand.eintraege);
      hinweisbereich.replaceChildren(
        gleichzeitig.length ? element("p", { klasse: "leise klein" }, "Gleichzeitig: " + gleichzeitig.join(", ")) : "",
        hinweise.length
          ? element("ul", { klasse: "hinweisliste" }, ...hinweise.map(hinweis => element("li", {}, hinweis)))
          : "",
      );
    }
    karten.set(etappe.id, erneuern);
    erneuern();

    const wirdBearbeitet = zustand.bearbeitet === etappe.id;
    const angaben = wirdBearbeitet ? etappenformular(etappe) : element("div", { klasse: "etappenangaben" },
      etappe.fertig_wenn ? element("p", {}, element("span", { klasse: "leise klein" }, "Fertig, wenn"), element("br"), etappe.fertig_wenn) : null,
      hinweisbereich,
      element("div", { klasse: "knopfzeile" },
        element("button", { type: "button", klasse: "zweitrangig", beiKlick: () => abschliessen(etappe, !etappe.abgeschlossen) },
          etappe.abgeschlossen ? "Wieder öffnen" : "Abschließen"),
        element("button", { type: "button", klasse: "zweitrangig", beiKlick: () => bearbeiten(etappe.id) }, "Bearbeiten"),
      ),
    );

    const karte = element("details", { klasse: "karte aufklappen etappe" }, kopf,
      element("div", { klasse: "etappeninhalt" }, angaben, schrittliste(etappe.id).bereich));
    const offenAmAnfang = ["laeuft", "ueberfaellig"].includes(etappeZustand(etappe, heuteAlsText()));
    karte.open = wirdBearbeitet || (etappeAufgeklappt.has(etappe.id) ? etappeAufgeklappt.get(etappe.id) : offenAmAnfang);
    karte.addEventListener("toggle", () => { if (karte.isConnected) etappeAufgeklappt.set(etappe.id, karte.open); });
    return karte;
  }


  /* --- Alles zusammen ------------------------------------------------------ */

  function zeichnen() {
    if (!kontext.istNochAktuell()) return;
    if (!zustand.bearbeitet) zustand.formular = null;
    const fertig = zustand.eintraege.filter(etappe => etappe.abgeschlossen).length;
    const ohneEtappe = schrittliste(OHNE_ETAPPE);

    inhalt.replaceChildren(
      element("div", { klasse: "zeile fahrplankopf" },
        element("span", { klasse: "leise" }, `${fertig}/${zustand.eintraege.length} Etappen abgeschlossen`),
        element("button", { type: "button", klasse: "zweitrangig", beiKlick: () => bearbeiten("neu") }, "+ Etappe"),
      ),
      zustand.bearbeitet === "neu" ? element("section", { klasse: "karte" }, etappenformular({ id: null })) : "",
      ...etappenSortieren(zustand.eintraege).map(etappenkarte),
      ohneEtappe.zustand.eintraege.length
        ? element("section", { klasse: "karte" }, element("p", { klasse: "stark ohne-etappe" }, "Ohne Etappe"), ohneEtappe.bereich)
        : "",
    );
  }

  // Aus der Suche: #/cockpit/fahrplan/<Kennung> öffnet einen Schritt.
  const verlangt = verlangterEintrag(kontext, alleSchritte);
  if (verlangt) {
    const etappe = alleSchritte.find(schritt => schritt.id === verlangt).etappe_id || OHNE_ETAPPE;
    const liste = schrittliste(etappe);
    etappeAufgeklappt.set(etappe, true);
    liste.zustand.bearbeitet = verlangt;
    eintragslisteZeichnen(liste.bereich, kontext, liste.einstellung, liste.zustand);
  }
  zeichnen();
  if (verlangt) zumOffenenFormular(inhalt);
}
