/* =========================================================================
   Quellen filtern und mehrere zugleich bearbeiten (Reiter Quellen)

   Über der Liste stehen drei Auswahlfelder: Status, Lesestatus und
   Theoriebaustein. "Auswählen" macht aus der Liste eine Liste zum Ankreuzen.
   Unten erscheint dann eine Leiste, die alle angekreuzten Quellen ändert.
   Welche Quelle zum Filter passt, steht in regeln/literatur.js.
   ========================================================================= */

"use strict";

/* Bleibt beim Wechsel der Seite erhalten, leer heißt: alle. */
const quellenfilter = { status: "", lesestatus: "", baustein: "" };

function quellenfilterLeeren() {
  for (const name of Object.keys(quellenfilter)) quellenfilter[name] = "";
}

/* Werte für eine neue Quelle, damit sie zum gesetzten Filter passt. */
function startwerteAusFilter() {
  const { status, lesestatus, baustein } = quellenfilter;
  return {
    ...(status ? { status } : {}),
    ...(lesestatus ? { lesestatus } : {}),
    ...(baustein && baustein !== OHNE_BAUSTEIN ? { bausteine: [baustein] } : {}),
  };
}

const bausteinAuswahl = daten => daten.bausteine.map(baustein => [baustein.id, baustein.name]);

/* Ein kleines Auswahlfeld. Der erste, leere Eintrag nennt, worum es geht. */
function filterfeld(name, beschriftung, optionen) {
  return element("select", { name, klasse: "filterfeld", "aria-label": beschriftung },
    element("option", { value: "" }, beschriftung),
    ...optionen.map(([wert, anzeige]) => element("option", { value: wert }, anzeige)));
}


/* -------------------------------------------------------------------------
   Die Filterzeile
   ------------------------------------------------------------------------- */

function quellenFilterBauen(daten, { sichtbareQuellen, beiAenderung, auswaehlen, waehltAus }) {
  const felder = [
    filterfeld("status", "Status", QUELLEN_STATUS),
    filterfeld("lesestatus", "Lesestatus", LESESTATUS),
    filterfeld("baustein", "Baustein", [...bausteinAuswahl(daten), [OHNE_BAUSTEIN, "ohne Baustein"]]),
  ];
  const anzahl = element("span", { klasse: "leise klein", role: "status" });
  const knopfAlle = element("button", { type: "button", klasse: "zweitrangig klein-knopf", beiKlick: () => { quellenfilterLeeren(); beiAenderung(); } }, "Alle zeigen");
  const knopfAuswahl = element("button", { type: "button", klasse: "zweitrangig klein-knopf", beiKlick: () => { auswaehlen(); erneuern(); } });

  for (const feld of felder) {
    feld.addEventListener("change", () => { quellenfilter[feld.name] = feld.value; beiAenderung(); });
  }
  // Ein Baustein kann inzwischen gelöscht sein. Dann gilt sein Filter nicht mehr.
  if (![...felder[2].options].some(option => option.value === quellenfilter.baustein)) quellenfilter.baustein = "";

  function erneuern() {
    const gefiltert = Object.values(quellenfilter).some(Boolean);
    for (const feld of felder) {
      feld.value = quellenfilter[feld.name];
      feld.classList.toggle("an", !!feld.value);
    }
    anzahl.textContent = gefiltert ? `${sichtbareQuellen().length} von ${daten.quellen.length}` : "";
    knopfAlle.hidden = !gefiltert;
    knopfAuswahl.textContent = waehltAus() ? "Fertig" : "Auswählen";
  }

  return {
    erneuern,
    bereich: element("div", { klasse: "filterzeile" },
      element("div", { klasse: "filterfelder" }, ...felder),
      element("div", { klasse: "filterstand" }, anzahl, knopfAlle, knopfAuswahl)),
  };
}


/* -------------------------------------------------------------------------
   Mehrere bearbeiten

   Status und Lesestatus werden ersetzt, ein Baustein kommt hinzu. Was auf
   dem leeren Eintrag steht, bleibt bei allen Quellen, wie es ist.
   ------------------------------------------------------------------------- */

function quellenAuswahlBauen(kontext, daten, { sichtbareQuellen, listeZeichnen }) {
  // Die Kennungen der angekreuzten Quellen. null, solange nicht ausgewählt wird.
  let gewaehlt = null;

  const status = filterfeld("neuer-status", "Status", QUELLEN_STATUS);
  const lesestatus = filterfeld("neuer-lesestatus", "Lesestatus", LESESTATUS);
  const baustein = filterfeld("neuer-baustein", "Baustein dazu", bausteinAuswahl(daten));
  const felder = [status, lesestatus, baustein];
  const anzahl = element("span", { klasse: "stark", role: "status" });
  const meldung = element("p", { klasse: "meldung fehler", role: "alert" });
  const knopfAlle = element("button", { type: "button", klasse: "zweitrangig klein-knopf", beiKlick: alleAnkreuzen });
  const knopf = element("button", { type: "button", klasse: "klein-knopf", beiKlick: uebernehmen }, "Übernehmen");
  // Mit angekreuzten Quellen lädt die App nach einer Pause nicht von selbst neu.
  const bereich = element("section", { klasse: "karte mehrfachleiste", "aria-label": "Ausgewählte Quellen ändern", "data-eingabe-offen": "" },
    element("div", { klasse: "zeile" }, anzahl, knopfAlle),
    element("div", { klasse: "filterfelder" }, ...felder),
    knopf, meldung);
  for (const feld of felder) feld.addEventListener("change", erneuern);

  // Ohne Auswahl gehört die Leiste nicht auf die Seite.
  const huelle = element("div", { klasse: "mehrfachplatz" });

  const alleSindGewaehlt = () => {
    const sichtbare = sichtbareQuellen();
    return sichtbare.length > 0 && sichtbare.every(quelle => gewaehlt.has(quelle.id));
  };

  function erneuern() {
    if (!gewaehlt) return;
    anzahl.textContent = `${gewaehlt.size} ausgewählt`;
    knopfAlle.textContent = alleSindGewaehlt() ? "Keine" : "Alle";
    knopf.disabled = !gewaehlt.size || !felder.some(feld => feld.value);
    for (const feld of felder) feld.classList.toggle("an", !!feld.value);
  }

  function umschalten() {
    gewaehlt = gewaehlt ? null : new Set();
    for (const feld of felder) feld.value = "";
    meldung.textContent = "";
    huelle.replaceChildren(...(gewaehlt ? [bereich] : []));
    erneuern();
    listeZeichnen();
  }

  function alleAnkreuzen() {
    gewaehlt = new Set(alleSindGewaehlt() ? [] : sichtbareQuellen().map(quelle => quelle.id));
    erneuern();
    listeZeichnen();
  }

  /* Geändert wird nur, was zu sehen ist: Blendet der Filter eine Quelle aus,
     ist sie nicht mehr angekreuzt. */
  function abgleichen() {
    if (!gewaehlt) return;
    gewaehlt = new Set(sichtbareQuellen().map(quelle => quelle.id).filter(kennung => gewaehlt.has(kennung)));
    erneuern();
  }

  async function uebernehmen() {
    const quellen = daten.quellen.filter(quelle => gewaehlt.has(quelle.id));
    const kennungen = quellen.map(quelle => quelle.id);
    const werte = {
      ...(status.value ? { status: status.value } : {}),
      ...(lesestatus.value ? { lesestatus: lesestatus.value } : {}),
    };
    const neuerBaustein = baustein.value;

    meldung.textContent = "";
    knopfArbeitet(knopf, true);
    // Beides lässt sich nach einem Fehler gefahrlos wiederholen.
    const zugeordnet = !neuerBaustein
      || await bausteineZuordnen(kontext, kennungen.map(quelle_id => ({ quelle_id, baustein_id: neuerBaustein })));
    if (zugeordnet && neuerBaustein) {
      for (const quelle of quellen) quelle.bausteine = [...new Set([...(quelle.bausteine || []), neuerBaustein])];
    }
    const geaendert = zugeordnet && (!Object.keys(werte).length
      || await datenbankAnfrage(kontext.datenbank.from("ba_quellen").update(werte).in("id", kennungen)));
    if (geaendert) for (const quelle of quellen) Object.assign(quelle, werte);
    knopfArbeitet(knopf, false);
    if (!kontext.istNochAktuell()) return;
    if (!geaendert) {
      meldung.textContent = "Nicht gespeichert. Bitte erneut versuchen.";
      erneuern();
      return;
    }
    // Die nächste Gruppe lässt sich gleich ankreuzen.
    gewaehlt = new Set();
    for (const feld of felder) feld.value = "";
    erneuern();
    listeZeichnen();
    kontext.hinweisZeigen(quellen.length === 1 ? "1 Quelle geändert." : `${quellen.length} Quellen geändert.`, "gut");
  }

  return {
    bereich: huelle,
    umschalten,
    abgleichen,
    get auswahl() { return gewaehlt && { gewaehlt, beiAenderung: erneuern }; },
  };
}
