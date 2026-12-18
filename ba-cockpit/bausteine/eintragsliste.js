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
     zeile(eintrag)                             → { titel, details: [Text], marken: [{ text, klasse }] },
     felder: [{ name, beschriftung, art, optionen, leerOption, pflicht, platzhalter, vorschlaege }],
     schnellHaken: { feld, beschriftung }       (optional, Haken direkt in der Zeile),
     kopfZusatz(eintraege)                      (optional, etwa ein Zähler oder ein Knopf),
   }

   Arten von Feldern: text, mehrzeilig, datum, auswahl, haken.
   Später nutzen auch Literatur und Gliederung diesen Baustein.
   ========================================================================= */

"use strict";

/* Lädt die Einträge und zeichnet die Karte in den Bereich. */
async function eintragslisteZeigen(bereich, kontext, einstellung) {
  const { data: eintraege, error: fehler } = await kontext.datenbank
    .from(einstellung.tabelle)
    .select(einstellung.spalten)
    .order("erstellt_am");

  if (!kontext.istNochAktuell()) return;
  if (fehler) {
    bereich.replaceChildren(element("p", { klasse: "karte fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  const zustand = { eintraege, bearbeitet: null };
  eintragslisteZeichnen(bereich, kontext, einstellung, zustand);
}

function eintragslisteZeichnen(bereich, kontext, einstellung, zustand) {
  const werkzeug = {
    bereich,
    kontext,
    einstellung,
    zustand,
    neuZeichnen: () => eintragslisteZeichnen(bereich, kontext, einstellung, zustand),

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
      einstellung.kopfZusatz ? einstellung.kopfZusatz(zustand.eintraege) : "",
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
  const erstesFeld = bereich.querySelector(".eintragsformular input, .eintragsformular select, .eintragsformular textarea");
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
      element("span", {}, darstellung.titel),
      ...(darstellung.details || [])
        .filter(Boolean)
        .map(text => element("span", { klasse: "leise klein" }, text)),
    ),
    (darstellung.marken || []).length
      ? element("span", { klasse: "etiketten" },
          ...darstellung.marken.map(marke => element("span", { klasse: "etikett " + (marke.klasse || "") }, marke.text)))
      : null,
  );

  if (!einstellung.schnellHaken) return knopf;

  const { feld, beschriftung } = einstellung.schnellHaken;
  const haken = element("input", { type: "checkbox", "aria-label": beschriftung });
  haken.checked = !!eintrag[feld];
  const zeile = element("div", { klasse: "hakenzeile" + (haken.checked ? " erledigt" : "") }, haken, knopf);

  haken.addEventListener("change", async () => {
    eintrag[feld] = haken.checked;
    zeile.classList.toggle("erledigt", haken.checked);
    werkzeug.kopfErneuern();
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
  const eingaben = einstellung.felder.map(feld => ({ feld, ...feldBauen(feld, eintrag[feld.name], zustand.eintraege) }));

  function schliessen() {
    zustand.bearbeitet = null;
    werkzeug.neuZeichnen();
  }

  async function speichern(ereignis) {
    ereignis.preventDefault();

    const werte = {};
    for (const { feld, wertLesen } of eingaben) werte[feld.name] = wertLesen();

    const fehlendesFeld = einstellung.felder.find(feld => feld.pflicht && (werte[feld.name] === null || werte[feld.name] === ""));
    if (fehlendesFeld) {
      meldung.textContent = fehlendesFeld.beschriftung + " fehlt.";
      return;
    }

    knopfSpeichern.disabled = true;

    if (eintrag.id) {
      const ok = await werkzeug.speichern(
        kontext.datenbank.from(einstellung.tabelle).update(werte).eq("id", eintrag.id),
      );
      if (!ok) return;
      Object.assign(eintrag, werte);
    } else {
      const neu = await werkzeug.speichern(
        kontext.datenbank.from(einstellung.tabelle).insert(werte).select(einstellung.spalten).single(),
      );
      if (!neu) return;
      zustand.eintraege.push(neu);
    }
    schliessen();
  }

  async function loeschen() {
    if (!confirm("„" + einstellung.zeile(eintrag).titel + "“ löschen?")) return;
    const ok = await werkzeug.speichern(kontext.datenbank.from(einstellung.tabelle).delete().eq("id", eintrag.id));
    if (!ok) return;
    zustand.eintraege = zustand.eintraege.filter(vorhanden => vorhanden.id !== eintrag.id);
    schliessen();
  }

  return element("form", { klasse: "eintragsformular", beiAbsenden: speichern },
    ...eingaben.map(eingabe => eingabe.huelle),
    meldung,
    element("div", { klasse: "knopfzeile" },
      knopfSpeichern,
      element("button", { type: "button", klasse: "zweitrangig", beiKlick: schliessen }, "Abbrechen"),
      eintrag.id
        ? element("button", { type: "button", klasse: "zweitrangig gefahr", beiKlick: loeschen }, "Löschen")
        : null,
    ),
  );
}

/* Baut ein Feld samt Beschriftung. Gibt die Hülle für die Seite und
   eine Funktion zurück, die den eingegebenen Wert liest. */
function feldBauen(feld, wert, alleEintraege) {
  const beschriftung = element("span", { klasse: "leise klein" }, feld.beschriftung);

  if (feld.art === "haken") {
    const haken = element("input", { type: "checkbox" });
    haken.checked = !!wert;
    return {
      huelle: element("label", { klasse: "checkzeile" }, haken, element("span", {}, feld.beschriftung)),
      wertLesen: () => haken.checked,
    };
  }

  let eingabe;
  if (feld.art === "auswahl") {
    eingabe = element("select", {},
      feld.leerOption ? element("option", { value: "" }, "–") : null,
      ...feld.optionen.map(([gespeichert, anzeige]) => element("option", { value: gespeichert }, anzeige)),
    );
    eingabe.value = wert || (feld.leerOption ? "" : feld.optionen[0][0]);
  } else if (feld.art === "mehrzeilig") {
    eingabe = element("textarea", { rows: "3" });
    eingabe.value = wert || "";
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

  const wertLesen = feld.art === "auswahl"
    ? () => eingabe.value || null
    : () => eingabe.value.trim() || null;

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
