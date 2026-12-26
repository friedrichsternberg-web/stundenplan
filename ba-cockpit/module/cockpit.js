/* =========================================================================
   Modul 1: Cockpit (Startseite)

   Zwei Reiter, jeder mit eigener Adresse:
     #/cockpit/uebersicht   die Karten in dieser Datei
     #/cockpit/fahrplan     Etappen und Schritte (module/fahrplan.js)

   Die Karten der Übersicht, am Laptop in zwei Spalten:
   1. Abgabe-Countdown mit den laufenden Etappen
   2. Als Nächstes: die drei wichtigsten offenen Schritte
   3. Hakt gerade: was liegen geblieben ist, mit Link zur Stelle
   4. Kapitel mit Status und Seiten, darüber der Seitenbalken
   5. Termine: die nächsten drei, der Rest zum Aufklappen
   6. Abgabe-Checkliste, bis 30 Tage vor der Abgabe eingeklappt

   Die Berechnungen (Countdown, Seiten, Schritte, Hinweise) stehen in
   regeln/. Diese Datei kümmert sich nur um Anzeige und
   Speichern.
   ========================================================================= */

"use strict";

const COCKPIT_REITER = [
  ["uebersicht", "Übersicht"],
  ["fahrplan", "Fahrplan"],
];

const MODUL_COCKPIT = {
  schluessel: "cockpit",
  titel: "Cockpit",

  anzeigen(bereich, kontext) {
    const gewaehlt = kontext.unterseite === "fahrplan" ? "fahrplan" : "uebersicht";
    const inhalt = element("div", {}, ladeanzeige(gewaehlt === "uebersicht" ? 4 : 1));
    bereich.replaceChildren(reiterleiste("cockpit", COCKPIT_REITER, gewaehlt), inhalt);

    if (gewaehlt === "fahrplan") fahrplanZeigen(inhalt, kontext);
    else uebersichtZeigen(inhalt, kontext);
  },
};

/* Lädt alle Daten und zeichnet die Übersicht. Der Kontext enthält die
   Datenbankverbindung und Hilfen aus app.js. */
async function uebersichtZeigen(bereich, kontext) {
  const daten = await cockpitDatenLaden(kontext.datenbank);
  if (!kontext.istNochAktuell()) return;

  if (!daten) {
    bereich.replaceChildren();
    kontext.hinweisZeigen("Laden fehlgeschlagen.");
    return;
  }

  cockpitZeichnen(bereich, kontext, { ...daten, bearbeiteterTermin: null });
}


/* -------------------------------------------------------------------------
   Laden

   Alle Abfragen laufen gleichzeitig, das spart Wartezeit auf dem
   Handy. Row Level Security sorgt dafür, dass nur eigene Zeilen kommen.
   ------------------------------------------------------------------------- */

async function cockpitDatenLaden(datenbank) {
  const abfragen = {
    termine: datenbank.from("ba_termine").select("id, bezeichnung, beginn, ende, hinweis, schluessel, reihenfolge"),
    schritte: datenbank.from("ba_schritte").select(SCHRITT_SPALTEN),
    etappen: datenbank.from("ba_etappen").select(ETAPPE_SPALTEN),
    gliederung: datenbank.from("ba_gliederung").select("id, erstellt_am, parent_id, position, titel, soll_seiten, ist_seiten, status"),
    checkpunkte: datenbank.from("ba_checkpunkte").select("id, text, erledigt, automatik, reihenfolge")
      .eq("liste", "abgabe").order("reihenfolge"),
    // Der Rest wird nur für "Hakt gerade" und den Stand des Anhangs gebraucht.
    anhang: datenbank.from("ba_anhang").select("art, abgelegt"),
    fragen: datenbank.from("ba_fragen").select("erstellt_am, frage, status, datum").order("erstellt_am"),
    bausteine: datenbank.from("ba_bausteine").select("id, name").order("reihenfolge"),
    quellen: datenbank.from("ba_quellen").select("id, titel, typ, status, abrufdatum, pdf_vorhanden").order("erstellt_am"),
    zuordnungen: datenbank.from("ba_quellen_bausteine").select("quelle_id, baustein_id"),
    gespraeche: datenbank.from("ba_gespraeche").select("partner, datum, protokollart").order("erstellt_am"),
    kiEintraege: datenbank.from("ba_ki_protokoll").select("id"),
  };
  const antworten = await Promise.all(Object.values(abfragen));
  if (antworten.some(antwort => antwort.error)) return null;
  return Object.fromEntries(Object.keys(abfragen).map((name, stelle) => [name, antworten[stelle].data]));
}


/* -------------------------------------------------------------------------
   Zeichnen

   Nach jeder Änderung wird das ganze Cockpit neu gezeichnet. Das ist bei
   dieser Datenmenge schnell genug und hält den Code einfach.
   ------------------------------------------------------------------------- */

function cockpitZeichnen(bereich, kontext, zustand) {
  const heute = heuteAlsText();

  const werkzeug = {
    kontext,
    zustand,
    heute,
    /* Kommt eine Antwort der Datenbank erst, wenn schon ein anderes Modul
       offen ist, wird nicht mehr gezeichnet. */
    neuZeichnen: () => { if (kontext.istNochAktuell()) cockpitZeichnen(bereich, kontext, zustand); },

    /* Schickt eine Änderung an die Datenbank und gibt ihr Ergebnis zurück,
       bei einem Fehler null. "zuruecknehmen" stellt dann den alten Stand
       wieder her, damit nichts angezeigt wird, was nicht gespeichert ist.
       Neu geladen wird nicht, sonst ginge ein offenes Terminformular mit
       allem Getippten verloren. */
    async speichern(anfrage, zuruecknehmen) {
      const { data: daten, error: fehler } = await anfrage;
      if (!fehler) return daten || true;
      if (zuruecknehmen) {
        zuruecknehmen();
        werkzeug.neuZeichnen();
        kontext.hinweisZeigen("Speichern fehlgeschlagen.");
      }
      return null;
    },
  };

  // Tippt Friedrich gerade in ein Feld, während eine Antwort der
  // Datenbank das Neuzeichnen auslöst, sollen Text und Cursor nicht
  // verloren gehen. Felder mit dem Merkmal data-feld werden deshalb
  // nach dem Zeichnen wiederhergestellt.
  const aktivesFeld = document.activeElement;
  const gemerkt = aktivesFeld && bereich.contains(aktivesFeld) && aktivesFeld.dataset.feld
    ? { feld: aktivesFeld.dataset.feld, wert: aktivesFeld.value }
    : null;

  // Am iPhone stehen die Karten untereinander. Am PC ordnet style.css sie in
  // gleich hohen Reihen an.
  bereich.replaceChildren(element("div", { klasse: "raster startraster" },
    abgabeKarte(werkzeug),
    schritteKarte(werkzeug),
    haktKarte(werkzeug),
    kapitelKarte(werkzeug),
    termineKarte(werkzeug),
    checklisteKarte(werkzeug),
  ));

  if (gemerkt) {
    const neuesFeld = bereich.querySelector(`[data-feld="${gemerkt.feld}"]`);
    if (neuesFeld) {
      // Erst fokussieren, dann den Wert setzen: So meldet das Feld eine
      // Änderung beim Verlassen weiterhin, und sie wird gespeichert.
      neuesFeld.focus();
      neuesFeld.value = gemerkt.wert;
    }
  }
}


/* -------------------------------------------------------------------------
   Karte 1: Abgabe und laufende Etappen
   ------------------------------------------------------------------------- */

function abgabeKarte({ zustand, heute }) {
  const abgabe = zustand.termine.find(termin => termin.schluessel === "abgabe");
  const countdown = abgabe ? countdownBestimmen(heute, abgabe) : { zustand: "offen", tage: null };

  // Die große Zahl: Tage bis zur Abgabe, sonst ein Wort.
  let grosseAnzeige;
  if (countdown.zustand === "bevorstehend") {
    grosseAnzeige = [
      element("span", { klasse: "grosse-zahl" }, String(countdown.tage)),
      element("span", { klasse: "einheit" }, countdown.tage === 1 ? "Tag" : "Tage"),
    ];
  } else if (countdown.zustand === "offen") {
    grosseAnzeige = [element("span", { klasse: "grosse-zahl" }, "–")];
  } else {
    grosseAnzeige = [element("span", { klasse: "grosse-zahl" }, countdown.zustand === "vorbei" ? "Vorbei" : "Heute")];
  }

  // Je laufender Etappe eine Zeile, der Balken zeigt die erledigten Schritte.
  const laufende = etappenSortieren(zustand.etappen).filter(etappe => etappeZustand(etappe, heute) === "laeuft");
  const etappenzeilen = laufende.map(etappe => {
    const { erledigt, gesamt } = schritteZaehlen(zustand.schritte.filter(schritt => schritt.etappe_id === etappe.id));
    return element("li", {},
      element("a", { klasse: "laufende-etappe", href: "#/cockpit/fahrplan" },
        element("span", { klasse: "zeile" },
          element("span", {}, etappe.name),
          element("span", { klasse: "leise klein" }, `${etappe.ende ? zeitraumAnzeigen({ ende: etappe.ende }) + " · " : ""}${erledigt}/${gesamt}`),
        ),
        fortschrittsbalken(gesamt ? erledigt / gesamt : 0),
      ));
  });

  return element("section", { klasse: "karte abgabe" },
    kartenkopf(abgabe ? abgabe.bezeichnung : "Abgabe"),
    element("p", { klasse: "countdown" }, ...grosseAnzeige),
    element("p", { klasse: "leise" }, abgabe && abgabe.beginn ? datumAnzeigen(abgabe.beginn) : "Datum fehlt"),
    abgabe && abgabe.hinweis ? element("p", { klasse: "hinweistext" }, abgabe.hinweis) : null,
    etappenzeilen.length ? element("ul", { klasse: "laufende-etappen", "aria-label": "Laufende Etappen" }, ...etappenzeilen) : null,
  );
}


/* -------------------------------------------------------------------------
   Karte 2: Als Nächstes

   Hier stehen nur die drei wichtigsten offenen Schritte (Regel in
   regeln/fahrplan.js), alle anderen im Fahrplan. Abhaken entfernt einen
   Schritt aus der Karte, im Fahrplan bleibt er sichtbar. Text ändern:
   einfach hineintippen. Leeren Text speichern löscht den Schritt.
   ------------------------------------------------------------------------- */

/* Nimmt einen Schritt aus der Liste. Das Ergebnis ist eine Funktion, die
   ihn an derselben Stelle wieder einsetzt. */
function schrittEntfernen(zustand, schritt) {
  const stelle = zustand.schritte.indexOf(schritt);
  zustand.schritte = zustand.schritte.filter(eintrag => eintrag !== schritt);
  return () => { zustand.schritte.splice(stelle, 0, schritt); };
}

function schritteKarte(werkzeug) {
  const { zustand, kontext, heute } = werkzeug;

  const zeilen = naechsteSchritte(zustand.schritte, zustand.etappen, heute).map(schritt => {
    const haken = element("input", { type: "checkbox", "aria-label": "Erledigt" });
    const textfeld = element("input", { type: "text", klasse: "still", value: schritt.entwurf || schritt.text, "aria-label": "Schritt", "data-feld": "schritt-" + schritt.id });

    haken.addEventListener("change", async () => {
      const werte = { erledigt: true, erledigt_am: heute };
      Object.assign(schritt, werte);
      werkzeug.neuZeichnen();
      await werkzeug.speichern(kontext.datenbank.from("ba_schritte").update(werte).eq("id", schritt.id),
        () => Object.assign(schritt, { erledigt: false, erledigt_am: null }));
    });

    async function textSpeichern() {
      const neuerText = textfeld.value.trim();
      if (neuerText === schritt.text) { schritt.entwurf = null; return; }
      if (!neuerText) {
        const wiederherstellen = schrittEntfernen(zustand, schritt);
        werkzeug.neuZeichnen();
        await werkzeug.speichern(kontext.datenbank.from("ba_schritte").delete().eq("id", schritt.id), wiederherstellen);
        return;
      }
      const verstoss = keineFirmenzahlen(neuerText);
      if (verstoss) {
        schritt.entwurf = neuerText;
        kontext.hinweisZeigen(verstoss);
        return;
      }
      const alterText = schritt.text;
      schritt.text = neuerText;
      schritt.entwurf = null;
      await werkzeug.speichern(kontext.datenbank.from("ba_schritte").update({ text: neuerText }).eq("id", schritt.id), () => {
        // Der getippte Text bleibt als Entwurf im Feld stehen. Beim
        // nächsten Verlassen des Feldes wird er noch einmal gespeichert.
        schritt.text = alterText;
        schritt.entwurf = neuerText;
      });
    }
    textfeld.addEventListener("change", textSpeichern);
    textfeld.addEventListener("blur", () => { if (schritt.entwurf) textSpeichern(); });

    const frist = schrittFrist(schritt, heute);
    return element("li", { klasse: "schrittzeile" }, haken, textfeld,
      frist ? element("span", { klasse: "klein frist " + (frist === "überfällig" ? "fehler" : "leise") }, frist) : null);
  });

  const eingabe = element("input", { type: "text", placeholder: "Nächster Schritt", "aria-label": "Nächster Schritt", enterkeyhint: "done", "data-feld": "neuer-schritt" });
  // Nach einem Speicherfehler steht der Text wieder im Feld.
  eingabe.value = zustand.neuerSchrittText || "";

  const neuerSchritt = element("form", {
    klasse: "neuer-schritt",
    beiAbsenden: async ereignis => {
      ereignis.preventDefault();
      const text = eingabe.value.trim();
      if (!text) return;
      const verstoss = keineFirmenzahlen(text);
      if (verstoss) { kontext.hinweisZeigen(verstoss); return; }
      // Sofort leeren: Ein zweites Enter speichert nichts doppelt, und
      // was während des Speicherns schon getippt wird, bleibt stehen.
      eingabe.value = "";
      zustand.neuerSchrittText = "";
      const hoechsteNummer = Math.max(0, ...zustand.schritte.map(eintrag => eintrag.reihenfolge || 0));
      const gespeichert = await werkzeug.speichern(
        kontext.datenbank.from("ba_schritte")
          .insert({ text, reihenfolge: hoechsteNummer + 1 })
          .select(SCHRITT_SPALTEN).single(),
        () => {
          zustand.neuerSchrittText = text;
          // Steht der Cursor noch im Feld, übernimmt das Neuzeichnen dessen Inhalt.
          if (!eingabe.value) eingabe.value = text;
        },
      );
      if (!gespeichert) return;
      zustand.schritte.push(gespeichert);
      werkzeug.neuZeichnen();
    },
  }, eingabe, element("button", { type: "submit", "aria-label": "Hinzufügen" }, "+"));

  return element("section", { klasse: "karte" },
    kartenkopf("Als Nächstes",
      element("a", { klasse: "klein textlink", href: "#/cockpit/fahrplan" }, `${zustand.schritte.filter(schritt => !schritt.erledigt).length} offen`)),
    element("ul", { klasse: "schrittliste" }, ...zeilen),
    neuerSchritt,
  );
}


/* -------------------------------------------------------------------------
   Karte 3: Hakt gerade

   Was liegen geblieben ist, mit Link zur Stelle (Regeln in
   regeln/hinweise.js). Gibt es nichts, erscheint die Karte nicht.
   ------------------------------------------------------------------------- */

function haktKarte({ zustand, heute }) {
  const hinweise = haktGerade(zustand, heute);
  if (!hinweise.length) return null;
  return element("section", { klasse: "karte hakt breit" },
    kartenkopf("Hakt gerade"),
    element("ul", { klasse: "eintragsliste" }, ...hinweise.map(({ text, details, ziel }) =>
      element("li", {},
        element("a", { klasse: "eintragszeile", href: ziel },
          element("span", { klasse: "eintragstext" },
            element("span", {}, text),
            element("span", { klasse: "leise klein" }, details),
          ))))),
  );
}


/* -------------------------------------------------------------------------
   Karte 4: Kapitel und Seitenstand

   Der Balken reicht bis 60 Seiten (oder weiter, falls es mehr sind).
   Der Zielbereich ist hinterlegt. Zu wenige Seiten sind erst in den
   letzten 14 Tagen rot, zu viele immer (Regel in regeln/seiten.js).
   Darunter stehen die Hauptkapitel. Antippen öffnet ihre Seite.
   ------------------------------------------------------------------------- */

function kapitelKarte({ zustand, heute }) {
  const ist = gliederungSeiten(zustand.gliederung, "ist_seiten");
  const soll = gliederungSeiten(zustand.gliederung, "soll_seiten");
  const abgabe = zustand.termine.find(termin => termin.schluessel === "abgabe");
  const stand = seitenStand(ist.summe, abgabe && abgabe.beginn ? tageZwischen(heute, abgabe.beginn) : null);
  const skala = Math.max(60, ist.summe);
  const prozent = wert => (wert / skala * 100).toFixed(2) + "%";

  const kapitel = gliederungBaum(zustand.gliederung).filter(({ ebene }) => ebene === 0).map(({ punkt, nummer }) =>
    element("li", {},
      element("a", { klasse: "eintragszeile", href: "#/schreiben/kapitel/" + punkt.id },
        element("span", { klasse: "eintragstext" },
          element("span", {}, `${nummer} ${punkt.titel}`),
          element("span", { klasse: "leise klein" },
            `${seitenzahl(ist.jePunkt.get(punkt.id).wert)} / ${seitenzahl(soll.jePunkt.get(punkt.id).wert || null)} S.`),
        ),
        element("span", { klasse: "etiketten" },
          element("span", { klasse: "etikett " + GLIEDERUNG_STATUS_KLASSE[punkt.status] }, bezeichnungVon(GLIEDERUNG_STATUS, punkt.status))),
      )));

  return element("section", { klasse: "karte seitenkarte" },
    kartenkopf("Kapitel",
      element("span", { klasse: SEITEN_STAND_KLASSE[stand] }, `${seitenzahl(ist.summe)} / ${SEITEN_MINIMUM}–${SEITEN_MAXIMUM} S.`),
    ),
    element("div", {
      klasse: "seitenbalken",
      role: "img",
      "aria-label": `${seitenzahl(ist.summe)} Seiten, Ziel ${SEITEN_MINIMUM} bis ${SEITEN_MAXIMUM}`,
    },
      element("div", { klasse: "zielbereich", style: `left: ${prozent(SEITEN_MINIMUM)}; width: ${prozent(SEITEN_MAXIMUM - SEITEN_MINIMUM)}` }),
      element("div", { klasse: "fuellung " + stand, style: `width: ${prozent(ist.summe)}` }),
    ),
    kapitel.length
      ? element("ul", { klasse: "eintragsliste" }, ...kapitel)
      : element("p", {}, element("a", { klasse: "textlink", href: "#/schreiben/gliederung" }, "Gliederung anlegen")),
  );
}


/* -------------------------------------------------------------------------
   Karte 5: Termine

   Die nächsten drei Termine stehen da, der Rest lässt sich aufklappen.
   Jede Zeile ist ein Knopf. Antippen öffnet an derselben Stelle ein
   kleines Formular. Die festen Termine (Themenvergabe, Abgabe usw.)
   lassen sich ändern, aber nicht löschen. Am Abgabetermin hängen der
   Countdown und die Checkliste.
   ------------------------------------------------------------------------- */

const SICHTBARE_TERMINE = 3;

/* Was auf- oder zugeklappt wurde, bleibt so, bis die App neu geladen wird.
   null heißt bei der Checkliste: noch nicht angetippt, dann gilt die Regel. */
let termineAufgeklappt = false;
let checklisteAufgeklappt = null;

function termineKarte(werkzeug) {
  const { zustand, heute } = werkzeug;

  const knopfNeu = element("button", {
    type: "button",
    klasse: "symbolknopf",
    "aria-label": "Termin hinzufügen",
    beiKlick: () => { zustand.bearbeiteterTermin = "neu"; werkzeug.neuZeichnen(); },
  }, "+");

  // Wird das Cockpit neu gezeichnet, während ein Formular offen ist, kommt
  // dasselbe Formular wieder hinein. So bleibt alles Getippte erhalten.
  function offenesFormular(termin) {
    const kennung = termin.id || "neu";
    if (!zustand.terminFormular || zustand.terminFormular.kennung !== kennung) {
      zustand.terminFormular = { kennung, inhalt: terminFormular(werkzeug, termin) };
    }
    return zustand.terminFormular.inhalt;
  }
  if (!zustand.bearbeiteterTermin) zustand.terminFormular = null;

  const sortiert = termineSortieren(heute, zustand.termine);
  const zeilen = sortiert.map(termin => {
    if (zustand.bearbeiteterTermin === termin.id) return element("li", {}, offenesFormular(termin));

    const countdown = countdownBestimmen(heute, termin);
    return element("li", {},
      element("button", {
        type: "button",
        klasse: "terminzeile" + (countdown.zustand === "vorbei" ? " vergangen" : ""),
        beiKlick: () => { zustand.bearbeiteterTermin = termin.id; werkzeug.neuZeichnen(); },
      },
        element("span", { klasse: "termintext" },
          element("span", {}, termin.bezeichnung),
          element("span", { klasse: "leise klein" }, datumAnzeigen(termin.beginn, termin.ende)),
        ),
        element("span", { klasse: "countdown-text " + countdown.zustand }, countdownText(countdown)),
      ),
    );
  });

  const oben = zeilen.slice(0, SICHTBARE_TERMINE);
  const rest = zeilen.slice(SICHTBARE_TERMINE);
  if (zustand.bearbeiteterTermin === "neu") {
    oben.unshift(element("li", {}, offenesFormular({ id: null, bezeichnung: "", beginn: null, ende: null, hinweis: "" })));
  }

  const weitere = rest.length ? element("details", { klasse: "aufklappen" },
    element("summary", { klasse: "leise" }, `${rest.length} weitere`),
    element("ul", { klasse: "terminliste" }, ...rest),
  ) : null;
  if (weitere) {
    // Ein Termin, der gerade bearbeitet wird, ist immer zu sehen.
    weitere.open = termineAufgeklappt
      || sortiert.slice(SICHTBARE_TERMINE).some(termin => termin.id === zustand.bearbeiteterTermin);
    weitere.addEventListener("toggle", () => { if (weitere.isConnected) termineAufgeklappt = weitere.open; });
  }

  return element("section", { klasse: "karte" },
    kartenkopf("Termine", zustand.bearbeiteterTermin === "neu" ? null : knopfNeu),
    element("ul", { klasse: "terminliste" }, ...oben),
    weitere,
  );
}

function terminFormular(werkzeug, termin) {
  const { zustand, kontext } = werkzeug;

  const feldBezeichnung = element("input", { type: "text", value: termin.bezeichnung, placeholder: "Bezeichnung", "aria-label": "Bezeichnung", required: "" });
  const feldBeginn = element("input", { type: "date", value: termin.beginn || "" });
  const feldEnde = element("input", { type: "date", value: termin.ende || "" });
  const feldHinweis = element("input", { type: "text", value: termin.hinweis || "", placeholder: "Hinweis", "aria-label": "Hinweis" });
  const meldung = element("p", { klasse: "meldung fehler", role: "alert" });
  const knopfSpeichern = element("button", { type: "submit" }, "Speichern");
  // Die Kennung eines neuen Termins entsteht schon hier. So legt ein
  // zweiter Versuch nach einem Fehler nichts doppelt an.
  const kennung = termin.id || crypto.randomUUID();

  function schliessen() {
    zustand.bearbeiteterTermin = null;
    werkzeug.neuZeichnen();
  }

  async function speichern(ereignis) {
    ereignis.preventDefault();

    const werte = {
      bezeichnung: feldBezeichnung.value.trim(),
      beginn: feldBeginn.value || null,
      ende: feldEnde.value || null,
      hinweis: feldHinweis.value.trim() || null,
    };

    // Dieselben Regeln wie in der Datenbank, nur mit verständlicher Meldung.
    if (!werte.bezeichnung) { meldung.textContent = "Bezeichnung fehlt."; return; }
    if (werte.ende && !werte.beginn) { meldung.textContent = "Beginn fehlt."; return; }
    if (werte.ende && werte.ende < werte.beginn) { meldung.textContent = "Ende liegt vor Beginn."; return; }

    const verstoss = keineFirmenzahlen(werte.bezeichnung) || keineFirmenzahlen(werte.hinweis);
    if (verstoss) { meldung.textContent = verstoss; return; }

    // Während des Speicherns gesperrt, damit doppeltes Tippen keinen
    // Termin doppelt anlegt.
    meldung.textContent = "";
    knopfArbeitet(knopfSpeichern, true);

    // Bei einem Fehler bleibt das Formular mit allen Eingaben offen.
    function nichtGespeichert() {
      knopfArbeitet(knopfSpeichern, false);
      meldung.textContent = "Nicht gespeichert. Bitte erneut versuchen.";
    }

    if (termin.id) {
      const ok = await werkzeug.speichern(kontext.datenbank.from("ba_termine").update(werte).eq("id", termin.id));
      if (!ok) { nichtGespeichert(); return; }
      Object.assign(termin, werte);
    } else {
      const hoechsteNummer = Math.max(0, ...zustand.termine.map(eintrag => eintrag.reihenfolge || 0));
      const neu = await werkzeug.speichern(
        kontext.datenbank.from("ba_termine")
          .upsert({ ...werte, id: kennung, reihenfolge: hoechsteNummer + 1 })
          .select("id, bezeichnung, beginn, ende, hinweis, schluessel, reihenfolge").single(),
      );
      if (!neu) { nichtGespeichert(); return; }
      zustand.termine.push(neu);
    }
    schliessen();
  }

  async function loeschen() {
    if (!confirm("„" + termin.bezeichnung + "“ löschen?")) return;
    const ok = await werkzeug.speichern(kontext.datenbank.from("ba_termine").delete().eq("id", termin.id));
    if (!ok) { meldung.textContent = "Nicht gelöscht. Bitte erneut versuchen."; return; }
    zustand.termine = zustand.termine.filter(eintrag => eintrag.id !== termin.id);
    schliessen();
  }

  // Feste Termine haben einen Schlüssel und lassen sich nicht löschen.
  const darfLoeschen = termin.id && !termin.schluessel;

  return element("form", { klasse: "terminformular", beiAbsenden: speichern },
    feldBezeichnung,
    element("div", { klasse: "datumsfelder" },
      element("label", {}, element("span", { klasse: "leise klein" }, "Beginn"), feldBeginn),
      element("label", {}, element("span", { klasse: "leise klein" }, "Ende"), feldEnde),
    ),
    feldHinweis,
    meldung,
    element("div", { klasse: "knopfzeile" },
      knopfSpeichern,
      element("button", { type: "button", klasse: "zweitrangig", beiKlick: schliessen }, "Abbrechen"),
      darfLoeschen
        ? element("button", { type: "button", klasse: "zweitrangig gefahr", beiKlick: loeschen }, "Löschen")
        : null,
    ),
  );
}


/* -------------------------------------------------------------------------
   Karte 6: Abgabe-Checkliste

   Eingeklappt mit Zähler, ab 30 Tagen vor der Abgabe offen.
   Der Punkt "Digitaler Anhang vollständig" wird nicht von Hand abgehakt.
   Er ergibt sich aus dem Anhang-Register im Modul Nachweise.
   ------------------------------------------------------------------------- */

function checklisteKarte(werkzeug) {
  const { zustand, kontext, heute } = werkzeug;
  const abgabe = zustand.termine.find(termin => termin.schluessel === "abgabe");
  const anhang = anhangStand(zustand.anhang);

  const istErledigt = punkt => punkt.automatik === "anhang_vollstaendig" ? anhang.vollstaendig : punkt.erledigt;
  const anzahlErledigt = zustand.checkpunkte.filter(istErledigt).length;

  const zeilen = zustand.checkpunkte.map(punkt => {
    const haken = element("input", { type: "checkbox" });
    haken.checked = istErledigt(punkt);

    let zusatz = null;
    if (punkt.automatik === "anhang_vollstaendig") {
      haken.disabled = true;
      zusatz = element("a", { klasse: "klein", href: "#/nachweise/anhang" },
        anhang.gesamt === 0 ? "Register leer" : `${anhang.abgelegt}/${anhang.gesamt} abgelegt`);
    } else {
      haken.addEventListener("change", async () => {
        const vorher = punkt.erledigt;
        punkt.erledigt = haken.checked;
        werkzeug.neuZeichnen();
        await werkzeug.speichern(
          kontext.datenbank.from("ba_checkpunkte").update({ erledigt: punkt.erledigt }).eq("id", punkt.id),
          () => { punkt.erledigt = vorher; });
      });
    }

    return element("li", {},
      element("label", { klasse: "checkzeile" + (haken.checked ? " erledigt" : "") },
        haken,
        element("span", {}, punkt.text, zusatz ? element("br") : null, zusatz),
      ),
    );
  });

  const karte = element("details", { klasse: "karte aufklappen breit" },
    element("summary", {},
      kartenkopf("Abgabe-Checkliste",
        element("span", { klasse: anzahlErledigt === zustand.checkpunkte.length ? "gut" : "leise" },
          `${anzahlErledigt}/${zustand.checkpunkte.length}`),
      )),
    element("ul", { klasse: "checkliste" }, ...zeilen),
  );
  karte.open = checklisteAufgeklappt ?? checklisteOffen(heute, abgabe ? abgabe.beginn : null);
  karte.addEventListener("toggle", () => { if (karte.isConnected) checklisteAufgeklappt = karte.open; });
  return karte;
}
