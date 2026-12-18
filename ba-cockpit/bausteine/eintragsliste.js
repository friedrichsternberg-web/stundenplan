/* =========================================================================
   Baustein: Eintragsliste

   Eine Karte mit einer Liste von Einträgen aus einer Tabelle. Antippen
   öffnet an derselben Stelle ein Formular zum Ändern oder Löschen,
   "+" legt einen neuen Eintrag an. Welche Felder es gibt und wie eine
   Zeile aussieht, beschreibt das Modul in einer Einstellung:

   {
     tabelle:  "ba_fragen",
     spalten:  "id, frage, status, …"          (für das Laden),
     titel:    "Offene Fragen",
     leer:     "Keine Fragen.",
     sortieren(eintraege)                       → sortierte Liste,
     neu(eintraege)                             → Startwerte für "+",
     zeile(eintrag)                             → { titel, details: [Text], marken: [{ text, klasse }], ebene },
     felder: [{ name, beschriftung, art, optionen, leerOption, pflicht,
                platzhalter, vorschlaege, sichtbar, speichern }],
     schnellHaken: { feld, beschriftung }       (optional, Haken direkt in der Zeile),
     kopfZusatz(eintraege, werkzeug)            (optional, etwa ein Zähler oder ein Knopf),
     pruefen(werte, eintrag, eintraege)         (optional, Fehlertext oder nichts),
     ergaenzen(werte, eintrag, eintraege)       (optional, weitere Spalten, etwa Position oder Liste),
     nachSpeichern(eintrag, werte, kontext)     (optional, für Felder mit speichern: false),
     nachAenderung(eintraege)                   (optional, etwa um eine Auswertung neu zu zeichnen),
     zusatzKnoepfe(eintrag, werkzeug)           (optional, weitere Knöpfe im Formular),
     laden(kontext)                             (optional, statt die Tabelle selbst zu laden),
   }

   Arten von Feldern:
     text, mehrzeilig, datum, zahl, auswahl, haken,
     personen  ("Nachname, Vorname; …", gespeichert als Liste),
     mehrfach  (mehrere Optionen zum Antippen, gespeichert als Liste).

   "optionen" darf auch eine Funktion sein, die die Liste liefert. Sie
   bekommt den bearbeiteten Eintrag. So stehen etwa die Quellen zur
   Auswahl, die gerade geladen sind.
   "sichtbar(werte)" blendet ein Feld je nach anderen Eingaben ein oder
   aus, zum Beispiel die Zeitschrift nur bei Zeitschriftenartikeln.
   ========================================================================= */

"use strict";

/* Lädt die Einträge und zeichnet die Karte in den Bereich. */
async function eintragslisteZeigen(bereich, kontext, einstellung) {
  const eintraege = einstellung.laden
    ? await einstellung.laden(kontext)
    : await tabelleLaden(kontext, einstellung.tabelle, einstellung.spalten);

  if (!kontext.istNochAktuell()) return;
  if (!eintraege) {
    bereich.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  // Erst das Modul informieren, dann zeichnen: So kennt etwa die
  // Gliederung schon alle Punkte, wenn sie die Nummern der Zeilen bildet.
  const zustand = { eintraege, bearbeitet: null };
  if (einstellung.nachAenderung) einstellung.nachAenderung(zustand.eintraege);
  eintragslisteZeichnen(bereich, kontext, einstellung, zustand);
}

/* Liest eine Tabelle in der Reihenfolge des Anlegens. null bei Fehler. */
async function tabelleLaden(kontext, tabelle, spalten) {
  const { data: daten, error: fehler } = await kontext.datenbank.from(tabelle).select(spalten).order("erstellt_am");
  return fehler ? null : daten;
}

function eintragslisteZeichnen(bereich, kontext, einstellung, zustand) {
  const werkzeug = {
    bereich,
    kontext,
    einstellung,
    zustand,
    neuZeichnen: () => eintragslisteZeichnen(bereich, kontext, einstellung, zustand),
    neuLaden: () => eintragslisteZeigen(bereich, kontext, einstellung),

    /* Wie im Cockpit: Schlägt Speichern fehl, wird der echte Stand neu
       geladen, damit nichts angezeigt wird, was nicht gespeichert ist. */
    async speichern(anfrage) {
      const { data: daten, error: fehler } = await anfrage;
      if (fehler) {
        await eintragslisteZeigen(bereich, kontext, einstellung);
        kontext.hinweisZeigen("Speichern fehlgeschlagen.");
        return null;
      }
      return daten || true;
    },

    /* Meldet eine Änderung an das Modul, etwa für eine Auswertung. */
    geaendert() {
      if (einstellung.nachAenderung) einstellung.nachAenderung(zustand.eintraege);
    },
  };

  const kopfZusatz = element("span", { klasse: "kopfzusatz" });
  werkzeug.kopfErneuern = () => {
    const knopfNeu = zustand.bearbeitet === "neu" ? null : element("button", {
      type: "button",
      klasse: "symbolknopf",
      "aria-label": "Hinzufügen",
      beiKlick: () => { zustand.bearbeitet = "neu"; werkzeug.neuZeichnen(); },
    }, "+");
    kopfZusatz.replaceChildren(
      einstellung.kopfZusatz ? einstellung.kopfZusatz(zustand.eintraege, werkzeug) || "" : "",
      knopfNeu || "",
    );
  };
  werkzeug.kopfErneuern();

  const sortiert = einstellung.sortieren ? einstellung.sortieren(zustand.eintraege) : zustand.eintraege;
  const zeilen = sortiert.map(eintrag =>
    element("li", {},
      zustand.bearbeitet === eintrag.id
        ? eintragsformular(werkzeug, eintrag)
        : eintragszeile(werkzeug, eintrag)),
  );

  if (zustand.bearbeitet === "neu") {
    const vorlage = { id: null, ...(einstellung.neu ? einstellung.neu(zustand.eintraege) : {}) };
    zeilen.unshift(element("li", {}, eintragsformular(werkzeug, vorlage)));
  }

  bereich.replaceChildren(
    element("section", { klasse: "karte" },
      kartenkopf(einstellung.titel, kopfZusatz),
      zeilen.length
        ? element("ul", { klasse: "eintragsliste" }, ...zeilen)
        : element("p", { klasse: "leise" }, einstellung.leer),
    ),
  );

  // Ein neu geöffnetes Formular bekommt gleich den Cursor ins erste Feld.
  const erstesFeld = bereich.querySelector(".eintragsformular input:not([type=checkbox]), .eintragsformular select, .eintragsformular textarea");
  if (erstesFeld && zustand.bearbeitet === "neu") erstesFeld.focus();
}


/* -------------------------------------------------------------------------
   Eine Zeile

   Die Zeile ist ein Knopf, der das Formular öffnet. Hat die Liste einen
   Schnellhaken (etwa "abgelegt" im Anhang), steht er links daneben und
   speichert sofort. Dabei wird nur diese Zeile und der Kopf angepasst,
   nicht die ganze Liste: So bleibt ein offenes Formular unberührt.
   ------------------------------------------------------------------------- */

function eintragszeile(werkzeug, eintrag) {
  const { einstellung, zustand, kontext } = werkzeug;
  const darstellung = einstellung.zeile(eintrag);

  const knopf = element("button", {
    type: "button",
    klasse: "eintragszeile",
    beiKlick: () => { zustand.bearbeitet = eintrag.id; werkzeug.neuZeichnen(); },
  },
    element("span", { klasse: "eintragstext" },
      element("span", { klasse: darstellung.titelKlasse || "" }, darstellung.titel),
      ...(darstellung.details || [])
        .filter(Boolean)
        .map(text => element("span", { klasse: "leise klein" }, text)),
    ),
    // Leere Etiketten, etwa bei fehlendem Status, werden weggelassen.
    (darstellung.marken = (darstellung.marken || []).filter(marke => marke && marke.text)).length
      ? element("span", { klasse: "etiketten" },
          ...darstellung.marken.map(marke => element("span", { klasse: "etikett " + (marke.klasse || "") }, marke.text)))
      : null,
  );

  // Gliederungspunkte werden je Ebene eingerückt.
  if (darstellung.ebene) knopf.style.paddingLeft = (darstellung.ebene * 16) + "px";

  if (!einstellung.schnellHaken) return knopf;

  const { feld, beschriftung } = einstellung.schnellHaken;
  const haken = element("input", { type: "checkbox", "aria-label": beschriftung });
  haken.checked = !!eintrag[feld];
  const zeile = element("div", { klasse: "hakenzeile" + (haken.checked ? " erledigt" : "") }, haken, knopf);

  haken.addEventListener("change", async () => {
    eintrag[feld] = haken.checked;
    zeile.classList.toggle("erledigt", haken.checked);
    werkzeug.kopfErneuern();
    werkzeug.geaendert();
    await werkzeug.speichern(
      kontext.datenbank.from(einstellung.tabelle).update({ [feld]: eintrag[feld] }).eq("id", eintrag.id),
    );
  });
  return zeile;
}


/* -------------------------------------------------------------------------
   Das Formular

   Jedes Feld hat eine kleine Beschriftung darüber. Leere Textfelder
   werden als "leer" (null) gespeichert, nicht als leerer Text.
   ------------------------------------------------------------------------- */

function eintragsformular(werkzeug, eintrag) {
  const { einstellung, zustand, kontext } = werkzeug;
  const meldung = element("p", { klasse: "meldung fehler", role: "alert" });
  const knopfSpeichern = element("button", { type: "submit" }, "Speichern");

  // Zu jedem Feld merken: das Eingabeelement und wie sein Wert gelesen wird.
  const eingaben = einstellung.felder.map(feld => ({ feld, ...feldBauen(feld, eintrag[feld.name], zustand.eintraege, eintrag) }));

  function alleWerte() {
    const werte = {};
    for (const { feld, wertLesen } of eingaben) werte[feld.name] = wertLesen();
    return werte;
  }

  // Felder, die nur bei bestimmten Eingaben gelten, ein- oder ausblenden.
  function sichtbarkeitAnpassen() {
    const werte = alleWerte();
    for (const { feld, huelle } of eingaben) {
      if (feld.sichtbar) huelle.hidden = !feld.sichtbar(werte);
    }
  }

  function schliessen() {
    zustand.bearbeitet = null;
    werkzeug.neuZeichnen();
  }

  async function speichern(ereignis) {
    ereignis.preventDefault();

    const alle = alleWerte();
    const fehlendesFeld = einstellung.felder.find(feld =>
      feld.pflicht && (alle[feld.name] === null || alle[feld.name] === "" || (Array.isArray(alle[feld.name]) && !alle[feld.name].length && feld.art !== "personen")));
    if (fehlendesFeld) {
      meldung.textContent = fehlendesFeld.beschriftung + " fehlt.";
      return;
    }
    const keineZahl = einstellung.felder.find(feld => Number.isNaN(alle[feld.name]));
    if (keineZahl) {
      meldung.textContent = keineZahl.beschriftung + ": keine Zahl.";
      return;
    }
    const pruefFehler = einstellung.pruefen ? einstellung.pruefen(alle, eintrag, zustand.eintraege) : null;
    if (pruefFehler) {
      meldung.textContent = pruefFehler;
      return;
    }

    // Nur Felder mit eigener Spalte gehen in die Tabelle. Die übrigen,
    // etwa die Theoriebausteine einer Quelle, speichert das Modul selbst.
    const werte = {};
    for (const feld of einstellung.felder) if (feld.speichern !== false) werte[feld.name] = alle[feld.name];
    if (einstellung.ergaenzen) Object.assign(werte, einstellung.ergaenzen(alle, eintrag, zustand.eintraege));

    knopfSpeichern.disabled = true;

    let gespeichert;
    if (eintrag.id) {
      const ok = await werkzeug.speichern(
        kontext.datenbank.from(einstellung.tabelle).update(werte).eq("id", eintrag.id),
      );
      if (!ok) return;
      Object.assign(eintrag, werte);
      gespeichert = eintrag;
    } else {
      const neu = await werkzeug.speichern(
        kontext.datenbank.from(einstellung.tabelle).insert(werte).select(einstellung.spalten).single(),
      );
      if (!neu) return;
      zustand.eintraege.push(neu);
      gespeichert = neu;
    }
    if (einstellung.nachSpeichern) {
      const ok = await einstellung.nachSpeichern(gespeichert, alle, kontext);
      if (ok === false) {
        await werkzeug.neuLaden();
        kontext.hinweisZeigen("Speichern fehlgeschlagen.");
        return;
      }
    }
    werkzeug.geaendert();
    schliessen();
  }

  async function loeschen() {
    if (!confirm("„" + einstellung.zeile(eintrag).titel + "“ löschen?")) return;
    const ok = await werkzeug.speichern(kontext.datenbank.from(einstellung.tabelle).delete().eq("id", eintrag.id));
    if (!ok) return;
    zustand.eintraege = zustand.eintraege.filter(vorhanden => vorhanden.id !== eintrag.id);
    werkzeug.geaendert();
    schliessen();
  }

  const formular = element("form", { klasse: "eintragsformular", beiAbsenden: speichern, beiAenderung: sichtbarkeitAnpassen },
    ...eingaben.map(eingabe => eingabe.huelle),
    meldung,
    element("div", { klasse: "knopfzeile" },
      knopfSpeichern,
      element("button", { type: "button", klasse: "zweitrangig", beiKlick: schliessen }, "Abbrechen"),
      ...(eintrag.id && einstellung.zusatzKnoepfe ? einstellung.zusatzKnoepfe(eintrag, werkzeug) : []),
      eintrag.id
        ? element("button", { type: "button", klasse: "zweitrangig gefahr", beiKlick: loeschen }, "Löschen")
        : null,
    ),
  );
  sichtbarkeitAnpassen();
  return formular;
}

/* Baut ein Feld samt Beschriftung. Gibt die Hülle für die Seite und
   eine Funktion zurück, die den eingegebenen Wert liest. */
function feldBauen(feld, wert, alleEintraege, eintrag) {
  const beschriftung = element("span", { klasse: "leise klein" }, feld.beschriftung);
  const optionen = typeof feld.optionen === "function" ? feld.optionen(eintrag) : feld.optionen;

  if (feld.art === "haken") {
    const haken = element("input", { type: "checkbox", name: feld.name });
    haken.checked = !!wert;
    return {
      huelle: element("label", { klasse: "checkzeile" }, haken, element("span", {}, feld.beschriftung)),
      wertLesen: () => haken.checked,
    };
  }

  // Mehrfachauswahl als Reihe von Schaltern zum Antippen.
  if (feld.art === "mehrfach") {
    const gewaehlt = new Set(wert || []);
    const schalter = optionen.map(([gespeichert, anzeige]) => {
      const haken = element("input", { type: "checkbox", value: gespeichert });
      haken.checked = gewaehlt.has(gespeichert);
      return element("label", { klasse: "schalter" }, haken, element("span", {}, anzeige));
    });
    return {
      huelle: element("fieldset", { klasse: "formularfeld mehrfach" },
        element("legend", { klasse: "leise klein" }, feld.beschriftung),
        element("div", { klasse: "schalterreihe" }, ...schalter),
      ),
      wertLesen: () => schalter.map(label => label.firstChild).filter(haken => haken.checked).map(haken => haken.value),
    };
  }

  let eingabe;
  if (feld.art === "auswahl") {
    eingabe = element("select", {},
      feld.leerOption ? element("option", { value: "" }, "–") : null,
      ...optionen.map(([gespeichert, anzeige]) => element("option", { value: gespeichert }, anzeige)),
    );
    eingabe.value = wert || (feld.leerOption || !optionen.length ? "" : optionen[0][0]);
  } else if (feld.art === "mehrzeilig") {
    eingabe = element("textarea", { rows: "3" });
    eingabe.value = wert || "";
  } else if (feld.art === "zahl") {
    // Kein type="number": Das iPhone zeigt dann eine Tastatur ohne Komma.
    eingabe = element("input", { type: "text", inputmode: "decimal" });
    eingabe.value = wert === null || wert === undefined ? "" : String(wert).replace(".", ",");
  } else if (feld.art === "personen") {
    eingabe = element("input", { type: "text" });
    eingabe.value = personenAlsText(wert || []);
  } else {
    eingabe = element("input", { type: feld.art === "datum" ? "date" : "text" });
    eingabe.value = wert || "";
  }
  if (feld.platzhalter) eingabe.setAttribute("placeholder", feld.platzhalter);
  eingabe.setAttribute("name", feld.name);

  // Vorschläge zum Antippen, etwa bisher genannte Ansprechpartner.
  // Eine datalist ist eine Liste, die der Browser beim Tippen anbietet;
  // eigene Eingaben bleiben trotzdem möglich.
  let vorschlagsliste = null;
  if (feld.vorschlaege) {
    const kennung = "vorschlaege-" + feld.name;
    eingabe.setAttribute("list", kennung);
    vorschlagsliste = element("datalist", { id: kennung },
      ...feld.vorschlaege(alleEintraege).map(vorschlag => element("option", { value: vorschlag })),
    );
  }

  let wertLesen;
  if (feld.art === "auswahl") wertLesen = () => eingabe.value || null;
  else if (feld.art === "personen") wertLesen = () => personenAusText(eingabe.value);
  else if (feld.art === "zahl") {
    wertLesen = () => {
      const text = eingabe.value.trim().replace(",", ".");
      if (!text) return null;
      const zahl = Number(text);
      return Number.isFinite(zahl) ? zahl : NaN;
    };
  } else wertLesen = () => eingabe.value.trim() || null;

  return {
    huelle: element("label", { klasse: "formularfeld" }, beschriftung, eingabe, vorschlagsliste),
    wertLesen,
  };
}

/* Alle verschiedenen Werte eines Feldes, ergänzt um feste Vorschläge.
   Hilft bei Feldern wie "Ansprechpartner", die sich oft wiederholen. */
function bisherigeWerte(eintraege, feldname, feste = []) {
  const werte = new Set(feste);
  for (const eintrag of eintraege) if (eintrag[feldname]) werte.add(eintrag[feldname]);
  return [...werte].sort((erster, zweiter) => erster.localeCompare(zweiter, "de"));
}
