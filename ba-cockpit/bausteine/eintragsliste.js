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
     zeile(eintrag)                             → { titel, details: [Text oder Element], marken: [{ text, klasse }], ebene },
     felder: [{ name, beschriftung, hinweis, art, optionen, leerOption, pflicht,
                platzhalter, vorschlaege, sichtbar, speichern }],
     ziel(eintrag)                              (optional, Adresse: Antippen öffnet diese Seite statt des Formulars),
     schnellHaken: { feld, beschriftung,        (optional, Haken direkt in der Zeile),
                     ergaenzen(wert) }          (optional, weitere Spalten, die mitgespeichert werden),
     eingebettet: true                          (optional, ohne eigene Karte, für Listen in einer Karte),
     kopfZusatz(eintraege, werkzeug)            (optional, etwa ein Zähler oder ein Knopf),
     pruefen(werte, eintrag, eintraege)         (optional, Fehlertext oder nichts),
     warnen(werte, eintrag)                     (optional, Hinweis im Formular, gespeichert wird trotzdem),
     literatur: true                            (optional, Zahlen sind erlaubt, sonst gilt regeln/firmenzahlen.js),
     ergaenzen(werte, eintrag, eintraege)       (optional, weitere Spalten, etwa Position oder Liste),
     nachSpeichern(eintrag, werte, kontext)     (optional, für Felder mit speichern: false),
     nachAenderung(eintraege)                   (optional, etwa um eine Auswertung neu zu zeichnen),
     zusatzKnoepfe(eintrag, werkzeug)           (optional, weitere Knöpfe im Formular),
     zeilenZusatz(eintrag)                      (optional, ein Element rechts neben der Zeile, etwa ein Link),
     vorLoeschen(eintrag)                       (optional, false bricht das Löschen ab),
     laden(kontext)                             (optional, statt die Tabelle selbst zu laden),
     auswahl: { gewaehlt, beiAenderung() }      (optional, Menge der Kennungen: Antippen kreuzt an, statt zu öffnen),
   }

   Arten von Feldern:
     text, mehrzeilig, datum, zahl, auswahl, haken,
     personen  ("Nachname, Vorname; …", gespeichert als Liste),
     mehrfach  (mehrere Optionen zum Antippen, gespeichert als Liste),
     eigen     (das Modul baut das Feld selbst: bauen(eintrag, werkzeug)
                gibt { huelle, wertLesen } zurück).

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
  const zustand = { eintraege, bearbeitet: verlangterEintrag(kontext, eintraege) };
  if (einstellung.nachAenderung) einstellung.nachAenderung(zustand.eintraege);
  eintragslisteZeichnen(bereich, kontext, einstellung, zustand);
  if (zustand.bearbeitet) zumOffenenFormular(bereich);
}

/* Nennt die Adresse einen Eintrag, etwa #/nachweise/fragen/<Kennung> aus der
   Suche, öffnet sich sein Formular. Danach steht wieder die Liste in der
   Adresse. So bleibt der Eintrag nach dem Speichern und Neuladen zu. */
function verlangterEintrag(kontext, eintraege) {
  if (!kontext.eintrag) return null;
  history.replaceState(null, "", window.location.hash.split("/").slice(0, 3).join("/"));
  if (eintraege.some(eintrag => eintrag.id === kontext.eintrag)) return kontext.eintrag;
  kontext.hinweisZeigen("Diesen Eintrag gibt es nicht mehr.");
  return null;
}

function zumOffenenFormular(bereich) {
  const formular = bereich.querySelector(".eintragsformular");
  if (formular) formular.closest("li").scrollIntoView({ block: "start" });
}

/* Liest eine Tabelle in der Reihenfolge des Anlegens. null bei Fehler. */
async function tabelleLaden(kontext, tabelle, spalten) {
  const { data: daten, error: fehler } = await kontext.datenbank.from(tabelle).select(spalten).order("erstellt_am");
  return fehler ? null : daten;
}

/* Schickt eine Änderung an die Datenbank und gibt ihr Ergebnis zurück, bei
   einem Fehler null. Was dann zu sehen ist, entscheidet die aufrufende
   Stelle: Das Formular bleibt offen, ein Haken springt zurück. Die Liste
   wird nicht neu geladen, sonst ginge ein offenes Formular mit allem
   Getippten verloren. */
async function datenbankAnfrage(anfrage) {
  const { data: daten, error: fehler } = await anfrage;
  return fehler ? null : daten || true;
}

function eintragslisteZeichnen(bereich, kontext, einstellung, zustand) {
  const werkzeug = {
    bereich,
    kontext,
    einstellung,
    zustand,
    neuZeichnen: () => eintragslisteZeichnen(bereich, kontext, einstellung, zustand),

    speichern: datenbankAnfrage,

    /* Meldet eine Änderung an das Modul, etwa für eine Auswertung. */
    geaendert() {
      if (einstellung.nachAenderung) einstellung.nachAenderung(zustand.eintraege);
    },
  };

  const kopfZusatz = element("span", { klasse: "kopfzusatz" });
  werkzeug.kopfErneuern = () => {
    const knopfNeu = zustand.bearbeitet === "neu" || einstellung.auswahl ? null : element("button", {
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

  // Wird die Liste neu gezeichnet, während ein Formular offen ist, etwa
  // nach einem Haken in einer anderen Zeile, kommt dasselbe Formular
  // wieder hinein. So bleibt alles Getippte erhalten.
  let formularIstFrisch = false;
  function offenesFormular(kennung, bauen) {
    if (!zustand.formular || zustand.formular.kennung !== kennung) {
      zustand.formular = { kennung, inhalt: bauen() };
      formularIstFrisch = true;
    }
    return zustand.formular.inhalt;
  }
  if (!zustand.bearbeitet) zustand.formular = null;

  const sortiert = einstellung.sortieren ? einstellung.sortieren(zustand.eintraege) : zustand.eintraege;
  const zeilen = sortiert.map(eintrag =>
    element("li", {},
      zustand.bearbeitet === eintrag.id
        ? offenesFormular(eintrag.id, () => eintragsformular(werkzeug, eintrag))
        : eintragszeile(werkzeug, eintrag)),
  );

  if (zustand.bearbeitet === "neu") {
    zeilen.unshift(element("li", {}, offenesFormular("neu", () =>
      eintragsformular(werkzeug, { id: null, ...(einstellung.neu ? einstellung.neu(zustand.eintraege) : {}) }))));
  }

  bereich.replaceChildren(
    element("section", { klasse: einstellung.eingebettet ? "eingebettet" : "karte" },
      kartenkopf(einstellung.titel, kopfZusatz),
      zeilen.length
        ? element("ul", { klasse: "eintragsliste" }, ...zeilen)
        : element("p", { klasse: "leise" }, einstellung.leer),
    ),
  );

  // Ein neu geöffnetes Formular bekommt gleich den Cursor ins erste Feld.
  const erstesFeld = bereich.querySelector(".eintragsformular input:not([type=checkbox]), .eintragsformular select, .eintragsformular textarea");
  if (erstesFeld && formularIstFrisch && zustand.bearbeitet === "neu") erstesFeld.focus();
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
  if (einstellung.auswahl) return auswahlzeile(werkzeug, eintrag);
  let knopf = zeilenknopf(werkzeug, eintrag);
  const zusatz = einstellung.zeilenZusatz && einstellung.zeilenZusatz(eintrag);
  if (zusatz) return element("div", { klasse: "hakenzeile" }, knopf, zusatz);
  if (!einstellung.schnellHaken) return knopf;

  const { feld, beschriftung, ergaenzen } = einstellung.schnellHaken;
  const haken = element("input", { type: "checkbox", "aria-label": beschriftung });
  haken.checked = !!eintrag[feld];
  const zeile = element("div", { klasse: "hakenzeile" + (haken.checked ? " erledigt" : "") }, haken, knopf);

  function setzen(werte) {
    Object.assign(eintrag, werte);
    haken.checked = !!eintrag[feld];
    zeile.classList.toggle("erledigt", haken.checked);
    // Text und Etiketten können vom Haken abhängen, etwa "überfällig".
    const neuerKnopf = zeilenknopf(werkzeug, eintrag);
    knopf.replaceWith(neuerKnopf);
    knopf = neuerKnopf;
    werkzeug.kopfErneuern();
    werkzeug.geaendert();
  }

  haken.addEventListener("change", async () => {
    const wert = haken.checked;
    const werte = { [feld]: wert, ...(ergaenzen ? ergaenzen(wert) : {}) };
    const vorher = Object.fromEntries(Object.keys(werte).map(name => [name, eintrag[name]]));
    setzen(werte);
    const ok = await werkzeug.speichern(
      kontext.datenbank.from(einstellung.tabelle).update(werte).eq("id", eintrag.id),
    );
    if (ok) return;
    // Nicht gespeichert: Der Haken zeigt wieder den alten Stand.
    setzen(vorher);
    kontext.hinweisZeigen("Speichern fehlgeschlagen.");
  });
  return zeile;
}

/* Beim Bearbeiten mehrerer Einträge kreuzt die ganze Zeile an. */
function auswahlzeile(werkzeug, eintrag) {
  const { gewaehlt, beiAenderung } = werkzeug.einstellung.auswahl;
  const haken = element("input", { type: "checkbox", beiAenderung: () => {
    if (haken.checked) gewaehlt.add(eintrag.id);
    else gewaehlt.delete(eintrag.id);
    beiAenderung();
  } });
  haken.checked = gewaehlt.has(eintrag.id);
  return element("label", { klasse: "hakenzeile auswahlzeile" }, haken,
    element("span", { klasse: "eintragszeile" }, ...zeileninhalt(werkzeug, eintrag)));
}

/* Der Knopf mit Titel, Details und Etiketten. Antippen öffnet das Formular
   oder, wenn die Liste ein Ziel nennt, dessen Seite. */
function zeilenknopf(werkzeug, eintrag) {
  const { einstellung, zustand } = werkzeug;
  const alsLink = { klasse: "eintragszeile", href: einstellung.ziel && einstellung.ziel(eintrag) };
  const alsKnopf = {
    type: "button",
    klasse: "eintragszeile",
    beiKlick: () => { zustand.bearbeitet = eintrag.id; werkzeug.neuZeichnen(); },
  };
  const knopf = element(einstellung.ziel ? "a" : "button", einstellung.ziel ? alsLink : alsKnopf, ...zeileninhalt(werkzeug, eintrag));

  // Gliederungspunkte werden je Ebene eingerückt.
  const { ebene } = einstellung.zeile(eintrag);
  if (ebene) knopf.style.paddingLeft = (ebene * 16) + "px";

  return knopf;
}

/* Was in der Zeile steht: links der Text, rechts die Etiketten. */
function zeileninhalt(werkzeug, eintrag) {
  const darstellung = werkzeug.einstellung.zeile(eintrag);
  // Leere Etiketten, etwa bei fehlendem Status, werden weggelassen.
  const marken = (darstellung.marken || []).filter(marke => marke && marke.text);
  return [
    element("span", { klasse: "eintragstext" },
      element("span", { klasse: darstellung.titelKlasse || "" }, darstellung.titel),
      ...(darstellung.details || [])
        .filter(Boolean)
        .map(detail => typeof detail === "string" ? element("span", { klasse: "leise klein" }, detail) : detail),
    ),
    marken.length
      ? element("span", { klasse: "etiketten" },
          ...marken.map(marke => element("span", { klasse: "etikett " + (marke.klasse || "") }, marke.text)))
      : null,
  ];
}


/* -------------------------------------------------------------------------
   Verschieben

   Zwei Pfeile im Formular tauschen einen Eintrag mit seinem Nachbarn.
   Danach werden alle Geschwister durchnummeriert, damit keine gleichen
   Stellen übrig bleiben.
   ------------------------------------------------------------------------- */

function verschiebeKnoepfe(beiVerschieben) {
  return [["Nach oben", "↑", -1], ["Nach unten", "↓", 1]].map(([beschriftung, pfeil, richtung]) =>
    element("button", { type: "button", klasse: "zweitrangig", "aria-label": beschriftung, beiKlick: () => beiVerschieben(richtung) }, pfeil));
}

/* "geschwister" sind die Einträge in ihrer jetzigen Reihenfolge, "spalte"
   ist die Spalte mit der Stelle, etwa "position". */
async function eintragVerschieben(werkzeug, geschwister, eintrag, richtung, spalte) {
  const { einstellung, kontext } = werkzeug;
  const stelle = geschwister.indexOf(eintrag);
  const ziel = stelle + richtung;
  if (ziel < 0 || ziel >= geschwister.length) return;
  [geschwister[stelle], geschwister[ziel]] = [geschwister[ziel], geschwister[stelle]];

  const aenderungen = geschwister
    .map((anderer, neueStelle) => ({ anderer, neu: neueStelle + 1, alt: anderer[spalte] }))
    .filter(({ neu, alt }) => neu !== alt);
  const setzen = welche => {
    for (const aenderung of aenderungen) aenderung.anderer[spalte] = aenderung[welche];
    werkzeug.geaendert();
    werkzeug.neuZeichnen();
  };
  setzen("neu");
  for (const { anderer, neu } of aenderungen) {
    const ok = await werkzeug.speichern(kontext.datenbank.from(einstellung.tabelle).update({ [spalte]: neu }).eq("id", anderer.id));
    if (!ok) {
      setzen("alt");
      kontext.hinweisZeigen("Speichern fehlgeschlagen.");
      return;
    }
  }
}


/* -------------------------------------------------------------------------
   Das Formular

   Jedes Feld hat eine kleine Beschriftung darüber. Leere Textfelder
   werden als "leer" (null) gespeichert, nicht als leerer Text.

   Schlägt das Speichern fehl, bleibt das Formular mit allen Eingaben
   offen und lässt sich noch einmal absenden. Ein neuer Eintrag bekommt
   seine Kennung schon hier im Browser. Kam der erste Versuch doch in der
   Datenbank an und ging nur die Antwort verloren, trifft der zweite
   dieselbe Zeile, und nichts steht doppelt da.
   ------------------------------------------------------------------------- */

function eintragsformular(werkzeug, eintrag) {
  const { einstellung, zustand, kontext } = werkzeug;
  const warnung = element("p", { klasse: "meldung warnung", role: "status" });
  const meldung = element("p", { klasse: "meldung fehler", role: "alert" });
  const knopfSpeichern = element("button", { type: "submit" }, "Speichern");
  const kennung = eintrag.id || crypto.randomUUID();
  // Der Eintrag, wie er in der Liste steht. Leer, solange er neu ist.
  let gespeichert = eintrag.id ? eintrag : null;

  // Zu jedem Feld merken: das Eingabeelement und wie sein Wert gelesen wird.
  const eingaben = einstellung.felder.map(feld => ({ feld, ...(feld.art === "eigen"
    ? feld.bauen(eintrag, werkzeug)
    : feldBauen(feld, eintrag[feld.name], zustand.eintraege, eintrag)) }));

  function alleWerte() {
    const werte = {};
    for (const { feld, wertLesen } of eingaben) werte[feld.name] = wertLesen();
    return werte;
  }

  // Felder, die nur bei bestimmten Eingaben gelten, ein- oder ausblenden,
  // dazu die Warnung.
  function anpassen() {
    const werte = alleWerte();
    for (const { feld, huelle } of eingaben) {
      if (feld.sichtbar) huelle.hidden = !feld.sichtbar(werte);
    }
    warnung.textContent = einstellung.warnen ? einstellung.warnen(werte, eintrag) || "" : "";
    warnung.hidden = !warnung.textContent;
  }

  /* Geprüft wird nur, was sich geändert hat. Sonst ließe sich ein alter
     Eintrag nicht mehr abhaken. */
  function zahlenPruefen(werte) {
    if (einstellung.literatur) return null;
    return einstellung.felder
      .filter(feld => (feld.art === "text" || feld.art === "mehrzeilig") && werte[feld.name] !== eintrag[feld.name])
      .map(feld => keineFirmenzahlen(werte[feld.name]))
      .find(Boolean);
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
    const pruefFehler = zahlenPruefen(alle) || (einstellung.pruefen && einstellung.pruefen(alle, eintrag, zustand.eintraege));
    if (pruefFehler) {
      meldung.textContent = pruefFehler;
      return;
    }

    // Nur Felder mit eigener Spalte gehen in die Tabelle. Die übrigen,
    // etwa die Theoriebausteine einer Quelle, speichert das Modul selbst.
    const werte = {};
    for (const feld of einstellung.felder) if (feld.speichern !== false) werte[feld.name] = alle[feld.name];
    if (einstellung.ergaenzen) Object.assign(werte, einstellung.ergaenzen(alle, eintrag, zustand.eintraege));

    meldung.textContent = "";
    knopfArbeitet(knopfSpeichern, true);
    const ok = await eintragSpeichern(werte, alle);
    knopfArbeitet(knopfSpeichern, false);
    if (!ok) {
      meldung.textContent = "Nicht gespeichert. Bitte erneut versuchen.";
      return;
    }
    schliessen();
  }

  /* Speichert die Zeile und danach, was das Modul selbst speichert.
     false, wenn ein Teil davon nicht geklappt hat. */
  async function eintragSpeichern(werte, alle) {
    const tabelle = kontext.datenbank.from(einstellung.tabelle);
    if (gespeichert) {
      const ok = await werkzeug.speichern(tabelle.update(werte).eq("id", kennung));
      if (!ok) return false;
      Object.assign(gespeichert, werte);
    } else {
      const neu = await werkzeug.speichern(
        tabelle.upsert({ ...werte, id: kennung }).select(einstellung.spalten).single(),
      );
      if (!neu) return false;
      zustand.eintraege.push(neu);
      gespeichert = neu;
    }
    const vollstaendig = einstellung.nachSpeichern
      ? await einstellung.nachSpeichern(gespeichert, alle, kontext) !== false
      : true;
    werkzeug.geaendert();
    return vollstaendig;
  }

  async function loeschen() {
    if (!confirm("„" + einstellung.zeile(eintrag).titel + "“ löschen?")) return;
    const ok = (!einstellung.vorLoeschen || await einstellung.vorLoeschen(eintrag))
      && await werkzeug.speichern(kontext.datenbank.from(einstellung.tabelle).delete().eq("id", eintrag.id));
    if (!ok) {
      meldung.textContent = "Nicht gelöscht. Bitte erneut versuchen.";
      return;
    }
    zustand.eintraege = zustand.eintraege.filter(vorhanden => vorhanden.id !== eintrag.id);
    werkzeug.geaendert();
    schliessen();
  }

  const formular = element("form", { klasse: "eintragsformular", beiAbsenden: speichern, beiAenderung: anpassen },
    ...eingaben.map(eingabe => eingabe.huelle),
    warnung,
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
  anpassen();
  return formular;
}

/* Baut ein Feld samt Beschriftung. Gibt die Hülle für die Seite und
   eine Funktion zurück, die den eingegebenen Wert liest. */
function feldBauen(feld, wert, alleEintraege, eintrag) {
  const beschriftung = element("span", { klasse: "leise klein" }, feld.hinweis ? `${feld.beschriftung} · ${feld.hinweis}` : feld.beschriftung);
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
