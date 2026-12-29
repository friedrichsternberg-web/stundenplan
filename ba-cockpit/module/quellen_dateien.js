/* =========================================================================
   Dateien im Modul Literatur

   - das Feld "Dateien" im Formular einer Quelle
   - die Karte zum Hochladen mehrerer PDFs auf einmal (Knopf "PDF" oder
     Dateien in das Fenster ziehen)
   - die Zeile zum Einlesen von PDFs, die Claude hinzugefügt hat
   ========================================================================= */

"use strict";

/* Ohne Seite, aber mit Suche öffnet sich die Datei beim ersten Treffer. */
const dateiAdresse = (kennung, seite, suche) =>
  "#/literatur/datei/" + kennung + (seite || suche ? "/" + (seite || "") : "") + (suche ? "/" + encodeURIComponent(suche) : "");

const dateiAngaben = datei =>
  [datei.seiten ? `${datei.seiten} ${datei.seiten === 1 ? "Seite" : "Seiten"}` : "", groesseText(datei.groesse)].filter(Boolean).join(" · ");
const fehlerText = fehler => fehler instanceof PdfFehler ? fehler.message : "Die Datei lässt sich nicht lesen.";


/* -------------------------------------------------------------------------
   Das Feld im Formular

   Bei einer vorhandenen Quelle wird sofort hochgeladen. Eine neue Quelle
   steht noch nicht in der Datenbank, deshalb warten ihre Dateien bis zum
   Speichern (siehe quellenEinstellung in literatur.js).
   ------------------------------------------------------------------------- */

function quellenDateienFeld(kontext, quelle, werkzeug) {
  const neu = !quelle.id;
  const dateien = neu ? [] : [...(quelle.dateien || [])];
  const liste = element("ul", { klasse: "dateiliste" });
  const meldung = element("p", { klasse: "meldung fehler", role: "alert" });

  function zeichnen() {
    liste.replaceChildren(...dateien.map(datei => element("li", {},
      element("span", { klasse: "eintragstext" },
        datei.laeuft || neu
          ? element("span", {}, datei.name)
          : element("a", { klasse: "textlink", href: dateiAdresse(datei.id) }, datei.name),
        datei.laeuft
          ? datei.anzeige = element("span", { klasse: "leise klein", role: "status" }, "Wird gelesen …")
          : element("span", { klasse: "leise klein" }, dateiAngaben(datei) + (datei.textseiten === 0 ? " · Scan, nicht durchsuchbar" : "")),
      ),
      !datei.laeuft && !neu && datei.textseiten === null
        ? element("button", { type: "button", klasse: "zweitrangig klein-knopf", beiKlick: () => einlesen(datei) }, "Text einlesen") : null,
      datei.laeuft ? null : element("button", { type: "button", klasse: "symbolknopf", "aria-label": datei.name + " löschen", beiKlick: () => loeschen(datei) }, "×"),
    )));
    // Das Formular blendet danach "PDF vorhanden" ein oder aus.
    huelle.dispatchEvent(new Event("change", { bubbles: true }));
    // Ist das Formular inzwischen zu, zeigt die Liste den neuen Stand.
    if (!neu && gezeichnet && !huelle.isConnected && kontext.istNochAktuell()) werkzeug.neuZeichnen();
  }

  const fortschritt = datei => (seite, seiten) => { datei.anzeige.textContent = `Seite ${seite} von ${seiten} …`; };

  async function hinzufuegen(auswahl) {
    meldung.textContent = "";
    for (const datei of auswahl) {
      const platz = { name: datei.name, laeuft: true };
      dateien.push(platz);
      zeichnen();
      let fertig = null;
      try {
        const vorbereitet = await dateiVorbereiten(datei, fortschritt(platz));
        if (neu) fertig = vorbereitet;
        else {
          platz.anzeige.textContent = "Wird hochgeladen …";
          fertig = await dateiHochladen(kontext, vorbereitet, quelle);
          quelle.dateien = [...(quelle.dateien || []), fertig];
        }
      } catch (fehler) {
        meldung.textContent = `${datei.name}: ${fehlerText(fehler)}`;
      }
      dateien.splice(dateien.indexOf(platz), 1, ...(fertig ? [fertig] : []));
      zeichnen();
    }
  }

  async function einlesen(datei) {
    meldung.textContent = "";
    datei.laeuft = true;
    zeichnen();
    try { await dateiEinlesen(kontext, datei, fortschritt(datei)); }
    catch (fehler) { meldung.textContent = fehlerText(fehler); }
    delete datei.laeuft;
    zeichnen();
  }

  async function loeschen(datei) {
    if (!neu) {
      if (!confirm(`„${datei.name}“ löschen?`)) return;
      meldung.textContent = "";
      if (!await dateiLoeschen(kontext, datei, quelle)) {
        meldung.textContent = "Nicht gelöscht. Bitte erneut versuchen.";
        return;
      }
      const haken = huelle.closest("form") && huelle.closest("form").elements.pdf_vorhanden;
      if (haken) haken.checked = !!quelle.pdf_vorhanden;
    }
    dateien.splice(dateien.indexOf(datei), 1);
    zeichnen();
  }

  const huelle = element("div", { klasse: "formularfeld" },
    element("span", { klasse: "leise klein" }, "Dateien"),
    liste,
    meldung,
    pdfAuswahlKnopf("PDF hinzufügen", { klasse: "zweitrangig klein-knopf" }, hinzufuegen));
  let gezeichnet = false;
  zeichnen();
  gezeichnet = true;
  return { huelle, wertLesen: () => [...dateien] };
}


/* -------------------------------------------------------------------------
   Mehrere PDFs auf einmal

   Jede Datei bekommt eine Zeile. Die App schlägt die Quelle vor, zu der sie
   gehört; hochgeladen wird erst nach dem Bestätigen. Zu einer Datei ohne
   Eintrag kann gleich eine neue Quelle entstehen.
   ------------------------------------------------------------------------- */

const NEUE_QUELLE = "neu";

function pdfKarte(kontext, daten, beiAenderung, schliessen) {
  const zeilen = [];
  const liste = element("ul", { klasse: "dateiliste hochladeliste" });
  const meldung = element("p", { klasse: "meldung fehler", role: "alert" });
  const knopf = element("button", { type: "button", beiKlick: hochladen }, "Hochladen");
  const knopfZu = element("button", { type: "button", klasse: "zweitrangig", beiKlick: schliessen }, "Abbrechen");
  let arbeitet = false;

  const zusaetze = jahresZusaetze(daten.quellen);
  const auswahlliste = () => element("select", { "aria-label": "Quelle" },
    element("option", { value: "" }, "Quelle wählen …"),
    element("option", { value: NEUE_QUELLE }, "Neue Quelle anlegen"),
    ...[...daten.quellen]
      .map(quelle => [quelle.id, `${quellenKurzname(quelle, zusaetze)}: ${quelle.titel}`.slice(0, 90)])
      .sort((erste, zweite) => erste[1].localeCompare(zweite[1], "de"))
      .map(([wert, text]) => element("option", { value: wert }, text)));

  function knopfAnpassen() {
    const bereit = zeilen.filter(zeile => zeile.vorbereitet);
    knopf.textContent = bereit.length === 1 ? "1 PDF hochladen" : `${bereit.length} PDFs hochladen`;
    knopf.hidden = !bereit.length;
    knopf.disabled = arbeitet || zeilen.some(zeile => zeile.liest);
    knopfZu.disabled = arbeitet;
    knopfZu.textContent = bereit.length ? "Abbrechen" : "Schließen";
  }

  function entfernen(zeile) {
    zeilen.splice(zeilen.indexOf(zeile), 1);
    zeile.element.remove();
    if (!zeilen.length) schliessen();
    knopfAnpassen();
  }

  async function hinzufuegen(dateien) {
    const neue = dateien.map(datei => {
      const zeile = { datei, liest: true, stand: element("span", { klasse: "leise klein", role: "status" }, "Wartet …"), auswahl: auswahlliste() };
      zeile.auswahl.hidden = true;
      zeile.element = element("li", {},
        element("span", { klasse: "eintragstext" }, element("span", {}, datei.name), zeile.stand),
        zeile.auswahl,
        element("button", { type: "button", klasse: "symbolknopf", "aria-label": datei.name + " entfernen", beiKlick: () => { if (!arbeitet) entfernen(zeile); } }, "×"));
      return zeile;
    });
    zeilen.push(...neue);
    liste.append(...neue.map(zeile => zeile.element));
    knopfAnpassen();

    // Nacheinander, damit das iPhone nicht mehrere große Dateien zugleich hält.
    for (const zeile of neue) {
      if (!zeilen.includes(zeile)) continue;
      const vorhanden = daten.quellen.find(quelle => (quelle.dateien || []).some(datei => datei.name === zeile.datei.name && datei.groesse === zeile.datei.size));
      try {
        if (vorhanden) throw new PdfFehler(`Schon hochgeladen bei „${vorhanden.titel}“.`);
        zeile.vorbereitet = await dateiVorbereiten(zeile.datei, (seite, seiten) => { zeile.stand.textContent = `Seite ${seite} von ${seiten} …`; });
        zeile.stand.textContent = dateiAngaben(zeile.vorbereitet)
          + (zeile.vorbereitet.texte.some(text => text.trim()) ? "" : " · Scan, nicht durchsuchbar");
        const vorschlag = quelleVorschlagen(zeile.datei.name, zeile.vorbereitet.texte[0] || "", daten.quellen);
        zeile.auswahl.value = vorschlag ? vorschlag.id : "";
        zeile.auswahl.hidden = false;
      } catch (fehler) {
        zeile.stand.textContent = fehlerText(fehler);
        zeile.stand.className = "fehler klein";
      }
      zeile.liest = false;
      knopfAnpassen();
    }
  }

  async function hochladen() {
    const bereit = zeilen.filter(zeile => zeile.vorbereitet);
    if (bereit.some(zeile => !zeile.auswahl.value)) {
      meldung.textContent = "Bitte bei jeder Datei eine Quelle wählen.";
      return;
    }
    meldung.textContent = "";
    arbeitet = true;
    knopfAnpassen();
    knopfArbeitet(knopf, true);
    let fertig = 0;
    for (const zeile of bereit) {
      zeile.stand.className = "leise klein";
      zeile.stand.textContent = "Wird hochgeladen …";
      try {
        const quelle = zeile.auswahl.value === NEUE_QUELLE
          ? await quelleAnlegen(zeile)
          : daten.quellen.find(vorhandene => vorhandene.id === zeile.auswahl.value);
        const eintrag = await dateiHochladen(kontext, zeile.vorbereitet, quelle);
        quelle.dateien = [...(quelle.dateien || []), eintrag];
        zeilen.splice(zeilen.indexOf(zeile), 1);
        zeile.element.remove();
        fertig++;
      } catch (fehler) {
        zeile.stand.textContent = fehlerText(fehler);
        zeile.stand.className = "fehler klein";
      }
    }
    arbeitet = false;
    knopfArbeitet(knopf, false);
    knopfAnpassen();
    if (kontext.istNochAktuell()) beiAenderung();
    if (fertig) kontext.hinweisZeigen(fertig === 1 ? "1 PDF hochgeladen." : `${fertig} PDFs hochgeladen.`, "gut");
    if (!zeilen.length) schliessen();
  }

  /* Nur der Titel ist bekannt, der Rest wird im Formular ergänzt. */
  async function quelleAnlegen(zeile) {
    if (zeile.quelle) return zeile.quelle;
    zeile.kennung = zeile.kennung || crypto.randomUUID();
    const { data: quelle, error: fehler } = await kontext.datenbank.from("ba_quellen").upsert({
      id: zeile.kennung, typ: "zeitschriftenartikel", titel: zeile.vorbereitet.titel, status: "ergaenzung", lesestatus: "ungelesen",
      wissenschaftlich: true, primaerquelle: true, autoren: [], herausgeber: [],
    }).select(QUELLEN_SPALTEN).single();
    if (fehler) throw new PdfFehler("Quelle nicht angelegt. Bitte erneut versuchen.");
    zeile.quelle = Object.assign(quelle, { bausteine: [], dateien: [] });
    daten.quellen.push(quelle);
    return quelle;
  }

  knopfAnpassen();
  return {
    hinzufuegen,
    karte: element("section", { klasse: "karte pdfkarte", "data-eingabe-offen": "" },
      kartenkopf("PDFs hochladen"), liste, meldung, element("div", { klasse: "knopfzeile" }, knopf, knopfZu)),
  };
}

/* -------------------------------------------------------------------------
   PDFs einlesen, die Claude hinzugefügt hat

   Öffnen lassen sie sich sofort. Für die Suche fehlt noch ihr Text, denn
   lesen kann eine PDF nur die App. Ist alles eingelesen, verschwindet die
   Zeile.
   ------------------------------------------------------------------------- */

function einleseZeile(kontext, daten, beiAenderung) {
  const offene = () => daten.quellen.flatMap(quelle => quelle.dateien || []).filter(datei => datei.textseiten === null);
  const stand = element("span", { klasse: "eintragstext", role: "status" });
  const knopf = element("button", { type: "button", klasse: "klein-knopf", beiKlick: einlesen }, "Einlesen");
  const bereich = element("section", { klasse: "karte einlesezeile" }, stand, knopf);
  // Meldungen je Datei, bis zum nächsten Versuch.
  const fehlgeschlagen = new Map();

  function zeichnen() {
    const dateien = offene();
    bereich.hidden = !dateien.length;
    stand.replaceChildren(
      element("span", {}, dateien.length === 1 ? "1 PDF noch nicht durchsuchbar" : `${dateien.length} PDFs noch nicht durchsuchbar`),
      ...dateien.filter(datei => fehlgeschlagen.has(datei.id))
        .map(datei => element("span", { klasse: "fehler klein" }, `${datei.name}: ${fehlgeschlagen.get(datei.id)}`)));
  }

  async function einlesen() {
    const dateien = offene();
    fehlgeschlagen.clear();
    // So lädt die App die Seite währenddessen nicht von selbst neu.
    bereich.toggleAttribute("data-eingabe-offen", true);
    knopf.hidden = true;
    for (const [stelle, datei] of dateien.entries()) {
      const fortschritt = element("span", { klasse: "leise klein" }, "Wird geladen …");
      stand.replaceChildren(element("span", {}, dateien.length > 1 ? `PDF ${stelle + 1} von ${dateien.length}` : datei.name), fortschritt);
      try { await dateiEinlesen(kontext, datei, (seite, seiten) => { fortschritt.textContent = `Seite ${seite} von ${seiten} …`; }); }
      catch (fehler) { fehlgeschlagen.set(datei.id, fehlerText(fehler)); }
      // Wer die Seite verlässt, macht später beim Rest weiter.
      if (!kontext.istNochAktuell()) return;
    }
    bereich.toggleAttribute("data-eingabe-offen", false);
    knopf.hidden = false;
    zeichnen();
    beiAenderung();
  }

  zeichnen();
  return { bereich, erneuern: () => { if (!knopf.hidden) zeichnen(); } };
}

/* Dateien lassen sich am PC in das Fenster ziehen. */
function pdfAblageEinrichten(bereich, beiDateien) {
  const mitDateien = ereignis => ereignis.dataTransfer && [...ereignis.dataTransfer.types].includes("Files");
  bereich.addEventListener("dragover", ereignis => {
    if (!mitDateien(ereignis)) return;
    ereignis.preventDefault();
    bereich.classList.add("ablageziel");
  });
  bereich.addEventListener("dragleave", ereignis => {
    if (!bereich.contains(ereignis.relatedTarget)) bereich.classList.remove("ablageziel");
  });
  bereich.addEventListener("drop", ereignis => {
    if (!mitDateien(ereignis)) return;
    ereignis.preventDefault();
    bereich.classList.remove("ablageziel");
    beiDateien([...ereignis.dataTransfer.files]);
  });
}
