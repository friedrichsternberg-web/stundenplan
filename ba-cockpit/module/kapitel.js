/* =========================================================================
   Kapitelseite (#/schreiben/kapitel/<Kennung>)

   Alles zu einem Kapitel an einer Stelle: oben Titel, Status, Seiten und
   Unterpunkte, darunter Schritte, offene Fragen, Zitate und Quellen. Bei
   einem Oberkapitel sind die Einträge der Unterpunkte dabei.

   Die vier Listen sind dieselben wie in den anderen Modulen, nur auf das
   Kapitel gefiltert. Was hier neu angelegt wird, gehört gleich dazu.
   Die Regeln stehen in regeln/kapitel.js.
   ========================================================================= */

"use strict";

async function kapitelZeigen(inhalt, kontext) {
  const [daten, zitate, fragen, schritte, etappen] = await Promise.all([
    literaturLaden(kontext),
    tabelleLaden(kontext, "ba_zitate", ZITAT_SPALTEN),
    tabelleLaden(kontext, "ba_fragen", FRAGEN_SPALTEN),
    tabelleLaden(kontext, "ba_schritte", SCHRITT_SPALTEN),
    tabelleLaden(kontext, "ba_etappen", ETAPPE_SPALTEN),
  ]);
  if (!kontext.istNochAktuell()) return;
  if (![daten, zitate, fragen, schritte, etappen].every(Boolean)) {
    inhalt.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  const zurueck = element("a", { klasse: "textlink zurueck", href: "#/schreiben/gliederung" }, "‹ Gliederung");
  const kennung = kontext.eintrag;
  const kapitel = daten.gliederung.find(punkt => punkt.id === kennung);
  if (!kapitel) {
    inhalt.replaceChildren(zurueck, element("p", { klasse: "karte leise" }, "Dieses Kapitel gibt es nicht mehr."));
    return;
  }

  const punkte = () => daten.gliederung;
  const gehoertDazu = eintrag => kapitelMitUnterpunkten(daten.gliederung, kennung).has(eintrag.kapitel_id);


  /* --- Die vier Listen ---------------------------------------------------- */

  /* Eine Liste kennt alle Einträge ihrer Tabelle, zeigt aber nur die
     gewählten. Wechselt ein Eintrag das Kapitel, verschwindet er hier. */
  function kapitelListe(einstellung, eintraege, auswaehlen, zusatz) {
    const liste = { bereich: element("div"), zustand: { eintraege, bearbeitet: null } };
    const gefiltert = {
      ...einstellung,
      sortieren: alle => einstellung.sortieren(auswaehlen(alle)),
      neu: alle => ({ ...(einstellung.neu ? einstellung.neu(alle) : {}), kapitel_id: kennung }),
      ...zusatz,
    };
    liste.zeichnen = () => eintragslisteZeichnen(liste.bereich, kontext, gefiltert, liste.zustand);
    return liste;
  }
  // Der Name dieses Kapitels steht schon oben. In den Zeilen steht er nur,
  // wenn ein Eintrag zu einem Unterpunkt gehört.
  const unterpunktText = eintrag => eintrag.kapitel_id === kennung ? "" : kapitelName(daten.gliederung, eintrag.kapitel_id);
  const schrittText = schritt => [
    (etappen.find(etappe => etappe.id === schritt.etappe_id) || {}).name,
    unterpunktText(schritt),
  ].filter(Boolean).join(" · ");
  const nurDazugehoerige = alle => alle.filter(gehoertDazu);

  const schrittListe = kapitelListe(schrittEinstellung(punkte, () => etappen, schrittText), schritte, nurDazugehoerige);
  const fragenListe = kapitelListe(fragenEinstellung(punkte, unterpunktText), fragen, nurDazugehoerige);
  // Ein neues Zitat kann eine Quelle ins Kapitel holen.
  const zitatListe = kapitelListe(zitatEinstellung(daten, unterpunktText), zitate, nurDazugehoerige, {
    leer: "Noch keine Zitate.",
    nachAenderung: () => quellenListe.zeichnen(),
  });
  // Mit einer Quelle löscht die Datenbank auch ihre Zitate.
  const quellenListe = kapitelListe(quellenEinstellung(kontext, daten), daten.quellen,
    quellen => quellenImKapitel(quellen, zitatListe.zustand.eintraege, kapitelMitUnterpunkten(daten.gliederung, kennung)), {
      nachAenderung: quellen => {
        daten.quellen = quellen;
        const vorhanden = new Set(quellen.map(quelle => quelle.id));
        zitatListe.zustand.eintraege = zitatListe.zustand.eintraege.filter(zitat => vorhanden.has(zitat.quelle_id));
        zitatListe.zeichnen();
      },
    });
  const listen = [schrittListe, fragenListe, zitatListe, quellenListe];


  /* --- Der Kopf ------------------------------------------------------------- */

  const kopf = element("section", { klasse: "karte kapitelkopf" });
  const kopfZustand = { eintraege: daten.gliederung, bearbeitet: null };
  const werkzeug = {
    kontext,
    zustand: kopfZustand,
    einstellung: gliederungEinstellung(punkte),
    speichern: datenbankAnfrage,
    neuZeichnen: kopfZeichnen,
    /* Titel, Nummer und Zugehörigkeit können sich geändert haben. */
    geaendert() {
      daten.gliederung = kopfZustand.eintraege;
      for (const liste of listen) liste.zeichnen();
    },
  };

  function bearbeiten() {
    kopfZustand.bearbeitet = kennung;
    kopfZeichnen();
  }

  function kopfZeichnen() {
    if (!kontext.istNochAktuell()) return;
    // Gelöscht: zurück zur Gliederung, ohne diese Seite im Verlauf zu lassen.
    if (!daten.gliederung.includes(kapitel)) {
      window.location.replace("#/schreiben/gliederung");
      return;
    }
    if (!kopfZustand.bearbeitet) kopfZustand.formular = null;
    else if (!kopfZustand.formular) kopfZustand.formular = eintragsformular(werkzeug, kapitel);

    const ist = gliederungSeiten(daten.gliederung, "ist_seiten").jePunkt.get(kennung).wert;
    const soll = gliederungSeiten(daten.gliederung, "soll_seiten").jePunkt.get(kennung).wert;
    const unterpunkte = gliederungBaum(daten.gliederung).filter(({ punkt }) => punkt.parent_id === kennung);

    kopf.replaceChildren(
      element("div", { klasse: "zeile" },
        element("h2", { klasse: "kapiteltitel" }, kapitelName(daten.gliederung, kennung)),
        element("span", { klasse: "etikett " + GLIEDERUNG_STATUS_KLASSE[kapitel.status] }, bezeichnungVon(GLIEDERUNG_STATUS, kapitel.status)),
      ),
      kopfZustand.formular || element("div", { klasse: "zeile" },
        element("span", { klasse: "leise" }, `${seitenzahl(ist)} / ${seitenzahl(soll || null)} S.`),
        element("span", { klasse: "knopfzeile" },
          // Lesen geht nur, wenn die Word-Datei auf diesem Gerät geöffnet ist.
          word.dokument ? element("a", { klasse: "textlink", href: "#/schreiben/word/" + kennung }, "In Word lesen") : null,
          element("button", { type: "button", klasse: "zweitrangig", beiKlick: bearbeiten }, "Bearbeiten")),
      ),
      soll ? fortschrittsbalken(ist / soll) : "",
      unterpunkte.length ? element("ul", { klasse: "unterpunkte" }, ...unterpunkte.map(({ punkt, nummer }) =>
        element("li", {}, element("a", { klasse: "schalter", href: "#/schreiben/kapitel/" + punkt.id }, `${nummer} ${punkt.titel}`)))) : "",
    );
  }


  /* --- Alles zusammen --------------------------------------------------------- */

  inhalt.replaceChildren(zurueck, kopf, element("div", { klasse: "raster" }, ...listen.map(liste => liste.bereich)));
  kopfZeichnen();
  for (const liste of listen) liste.zeichnen();
}
