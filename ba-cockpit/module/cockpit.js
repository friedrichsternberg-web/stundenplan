/* =========================================================================
   Modul 1: Cockpit (Startseite)

   Zwei Reiter, jeder mit eigener Adresse:
     #/cockpit/uebersicht   die Karten in dieser Datei
     #/cockpit/fahrplan     Etappen und Schritte (module/fahrplan.js)

   Die Karten der Übersicht, am Laptop in zwei Spalten:
   1. Abgabe-Countdown mit aktueller Phase
   2. Die drei nächsten Schritte aus dem Fahrplan
   3. Alle Termine mit Countdown, antippen zum Bearbeiten
   4. Seitenstand aus der Gliederung gegen den Zielbereich der HWR
   5. Abgabe-Checkliste zum Abhaken
   6. Verbindung zu Claude
   7. Datensicherung als Datei

   Die Berechnungen (Phase, Countdown, Seiten, nächste Schritte) stehen in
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
    const inhalt = element("div", {}, element("p", { klasse: "leise" }, "Lädt …"));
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
  const antworten = await Promise.all([
    datenbank.from("ba_termine").select("id, bezeichnung, beginn, ende, hinweis, schluessel, reihenfolge"),
    datenbank.from("ba_schritte").select("id, erstellt_am, text, reihenfolge, etappe_id, faellig_am")
      .eq("erledigt", false).order("reihenfolge").order("erstellt_am"),
    datenbank.from("ba_gliederung").select("id, parent_id, ist_seiten"),
    datenbank.from("ba_checkpunkte").select("id, text, erledigt, automatik, reihenfolge")
      .eq("liste", "abgabe").order("reihenfolge"),
    datenbank.from("ba_anhang").select("abgelegt"),
    datenbank.from("ba_etappen").select("id, erstellt_am, name, beginn, ende, abgeschlossen, reihenfolge"),
  ]);

  if (antworten.some(antwort => antwort.error)) return null;

  // Ob Claude verbunden ist, zeigt sich an eigenen Schlüsseln. Fehlt
  // diese Angabe, soll das Cockpit trotzdem erscheinen.
  const claude = await datenbank.from("ba_mcp_tokens").select("art", { count: "exact", head: true });

  const [termine, schritte, gliederung, checkpunkte, anhang, etappen] = antworten.map(antwort => antwort.data);
  return { termine, schritte, gliederung, checkpunkte, anhang, etappen, claudeVerbunden: !claude.error && claude.count > 0 };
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

  // Am Laptop stehen die beiden Gruppen nebeneinander, am iPhone
  // untereinander.
  bereich.replaceChildren(element("div", { klasse: "spalten" },
    element("div", {},
      abgabeKarte(werkzeug),
      schritteKarte(werkzeug),
      termineKarte(werkzeug),
    ),
    element("div", {},
      seitenKarte(werkzeug),
      checklisteKarte(werkzeug),
      claudeKarte(werkzeug),
      sicherungKarte(werkzeug),
    ),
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
   Karte 1: Abgabe und Phase
   ------------------------------------------------------------------------- */

function abgabeKarte({ zustand, heute }) {
  const abgabe = zustand.termine.find(termin => termin.schluessel === "abgabe");
  const countdown = abgabe ? countdownBestimmen(heute, abgabe) : { zustand: "offen", tage: null };
  const phasenNummer = phaseBestimmen(heute, zustand.termine);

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

  // Eine Leiste aus fünf Abschnitten, einer je Phase.
  const phasenleiste = element("ol", { klasse: "phasenleiste", "aria-label": "Phasen" },
    ...PHASEN.map((name, nummer) => element("li", {
      klasse: nummer < phasenNummer ? "erreicht" : nummer === phasenNummer ? "aktuell" : "",
      title: name,
      "aria-current": nummer === phasenNummer ? "step" : "false",
    }, element("span", { klasse: "nur-vorlesen" }, name))),
  );

  return element("section", { klasse: "karte abgabe" },
    element("div", { klasse: "kartenkopf" },
      element("h2", {}, abgabe ? abgabe.bezeichnung : "Abgabe"),
      element("span", { klasse: "phase" }, PHASEN[phasenNummer]),
    ),
    element("p", { klasse: "countdown" }, ...grosseAnzeige),
    element("p", { klasse: "leise" }, abgabe && abgabe.beginn ? datumAnzeigen(abgabe.beginn) : "Datum fehlt"),
    abgabe && abgabe.hinweis ? element("p", { klasse: "hinweistext" }, abgabe.hinweis) : null,
    phasenleiste,
  );
}


/* -------------------------------------------------------------------------
   Karte 2: Nächste Schritte

   Hier stehen nur die drei wichtigsten offenen Schritte (Regel in
   regeln/fahrplan.js), alle anderen im Fahrplan. Abhaken entfernt einen
   Schritt aus der Liste, im Fahrplan bleibt er sichtbar. Text ändern: einfach hineintippen. Leeren Text
   speichern löscht den Schritt.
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
      const wiederherstellen = schrittEntfernen(zustand, schritt);
      werkzeug.neuZeichnen();
      await werkzeug.speichern(kontext.datenbank.from("ba_schritte").update({ erledigt: true, erledigt_am: heute }).eq("id", schritt.id), wiederherstellen);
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
      // Sofort leeren: Ein zweites Enter speichert nichts doppelt, und
      // was während des Speicherns schon getippt wird, bleibt stehen.
      eingabe.value = "";
      zustand.neuerSchrittText = "";
      const hoechsteNummer = Math.max(0, ...zustand.schritte.map(eintrag => eintrag.reihenfolge || 0));
      const gespeichert = await werkzeug.speichern(
        kontext.datenbank.from("ba_schritte")
          .insert({ text, reihenfolge: hoechsteNummer + 1 })
          .select("id, erstellt_am, text, reihenfolge, etappe_id, faellig_am").single(),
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
    kartenkopf("Nächste Schritte",
      element("a", { klasse: "klein textlink", href: "#/cockpit/fahrplan" }, `${zustand.schritte.length} offen`)),
    element("ul", { klasse: "schrittliste" }, ...zeilen),
    neuerSchritt,
  );
}


/* -------------------------------------------------------------------------
   Karte 3: Termine

   Jede Zeile ist ein Knopf. Antippen öffnet an derselben Stelle ein
   kleines Formular. Die festen Termine (Themenvergabe, Abgabe usw.)
   lassen sich ändern, aber nicht löschen, weil die Phase daran hängt.
   ------------------------------------------------------------------------- */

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

  const zeilen = termineSortieren(heute, zustand.termine).map(termin => {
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

  if (zustand.bearbeiteterTermin === "neu") {
    zeilen.unshift(element("li", {}, offenesFormular({ id: null, bezeichnung: "", beginn: null, ende: null, hinweis: "" })));
  }

  return element("section", { klasse: "karte" },
    kartenkopf("Termine", zustand.bearbeiteterTermin === "neu" ? null : knopfNeu),
    element("ul", { klasse: "terminliste" }, ...zeilen),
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

    // Während des Speicherns gesperrt, damit doppeltes Tippen keinen
    // Termin doppelt anlegt.
    meldung.textContent = "";
    knopfSpeichern.disabled = true;

    // Bei einem Fehler bleibt das Formular mit allen Eingaben offen.
    function nichtGespeichert() {
      knopfSpeichern.disabled = false;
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
   Karte 4: Seitenstand

   Der Balken reicht bis 60 Seiten (oder weiter, falls es mehr sind).
   Der Zielbereich ist hinterlegt. Zu wenige Seiten sind erst in den
   letzten 14 Tagen rot, zu viele immer (Regel in regeln/seiten.js).
   Antippen führt zur Gliederung.
   ------------------------------------------------------------------------- */

function seitenKarte({ zustand, heute }) {
  const summe = gliederungSumme(zustand.gliederung, "ist_seiten");
  const abgabe = zustand.termine.find(termin => termin.schluessel === "abgabe");
  const stand = seitenStand(summe, abgabe && abgabe.beginn ? tageZwischen(heute, abgabe.beginn) : null);
  const skala = Math.max(60, summe);
  const prozent = wert => (wert / skala * 100).toFixed(2) + "%";
  const seitenzahl = String(summe).replace(".", ",");

  return element("a", { klasse: "karte seitenkarte", href: "#/schreiben" },
    kartenkopf("Seiten",
      element("span", { klasse: SEITEN_STAND_KLASSE[stand] }, `${seitenzahl} / ${SEITEN_MINIMUM}–${SEITEN_MAXIMUM}`),
    ),
    element("div", {
      klasse: "seitenbalken",
      role: "img",
      "aria-label": `${seitenzahl} Seiten, Ziel ${SEITEN_MINIMUM} bis ${SEITEN_MAXIMUM}`,
    },
      element("div", { klasse: "zielbereich", style: `left: ${prozent(SEITEN_MINIMUM)}; width: ${prozent(SEITEN_MAXIMUM - SEITEN_MINIMUM)}` }),
      element("div", { klasse: "fuellung " + stand, style: `width: ${prozent(summe)}` }),
    ),
    element("p", { klasse: "leise klein" }, "inkl. Abbildungen und Tabellen"),
  );
}


/* -------------------------------------------------------------------------
   Karte 5: Abgabe-Checkliste

   Der Punkt "Digitaler Anhang vollständig" wird nicht von Hand abgehakt.
   Er ergibt sich aus dem Anhang-Register im Modul Nachweise.
   ------------------------------------------------------------------------- */

function checklisteKarte(werkzeug) {
  const { zustand, kontext } = werkzeug;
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

  return element("section", { klasse: "karte" },
    kartenkopf("Abgabe-Checkliste",
      element("span", { klasse: anzahlErledigt === zustand.checkpunkte.length ? "gut" : "leise" },
        `${anzahlErledigt}/${zustand.checkpunkte.length}`),
    ),
    element("ul", { klasse: "checkliste" }, ...zeilen),
  );
}


/* -------------------------------------------------------------------------
   Karte 6: Verbindung zu Claude

   Über den Connector (supabase/functions/ba-mcp) kann Claude Fragen,
   Quellen, Termine und mehr eintragen. Nicht verbunden: die Adresse zum
   Kopieren, die in Claude unter Connectors eingefügt wird. Verbunden:
   ein Knopf, der alle Schlüssel löscht und Claude damit trennt.
   ------------------------------------------------------------------------- */

const CLAUDE_CONNECTOR = "https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/ba-mcp";

function claudeKarte(werkzeug) {
  const { zustand, kontext } = werkzeug;

  async function trennen() {
    const erfolg = await werkzeug.speichern(
      kontext.datenbank.from("ba_mcp_tokens").delete().not("token_hash", "is", null),
      () => {});
    if (!erfolg) return;
    zustand.claudeVerbunden = false;
    werkzeug.neuZeichnen();
  }

  const inhalt = zustand.claudeVerbunden
    ? element("div", { klasse: "claudezeile" },
        element("span", { klasse: "leise" }, "Claude kann eintragen."),
        element("button", { type: "button", klasse: "zweitrangig", beiKlick: trennen }, "Trennen"))
    : element("div", { klasse: "claudezeile" },
        element("code", { klasse: "adresse" }, CLAUDE_CONNECTOR),
        kopierKnopf("Kopieren", () => CLAUDE_CONNECTOR));

  return element("section", { klasse: "karte" },
    kartenkopf("Claude",
      element("span", { klasse: "etikett " + (zustand.claudeVerbunden ? "gut" : "") },
        zustand.claudeVerbunden ? "verbunden" : "nicht verbunden")),
    inhalt,
  );
}


/* -------------------------------------------------------------------------
   Karte 7: Datensicherung

   Lädt alle eigenen Einträge als eine JSON-Datei herunter. Wann zuletzt
   gesichert wurde, merkt sich der Browser dieses Geräts, denn auch die
   Datei liegt nur dort.
   ------------------------------------------------------------------------- */

const MERKPLATZ_SICHERUNG = "ba-letzte-sicherung";

/* Lädt eine Tabelle vollständig. Supabase liefert höchstens 1000 Zeilen
   auf einmal, deshalb in Stücken. null bei einem Fehler. */
async function tabelleVollstaendigLaden(datenbank, tabelle, sortierung) {
  const STUECK = 1000;
  const zeilen = [];
  while (true) {
    let abfrage = datenbank.from(tabelle).select("*");
    for (const spalte of sortierung) abfrage = abfrage.order(spalte);
    const { data: stueck, error: fehler } = await abfrage.range(zeilen.length, zeilen.length + STUECK - 1);
    if (fehler) return null;
    zeilen.push(...stueck);
    if (stueck.length < STUECK) return zeilen;
  }
}

function sicherungKarte({ kontext }) {
  const stand = element("span", { klasse: "leise" });
  const merkplatz = `${MERKPLATZ_SICHERUNG}-${kontext.sitzung.user.id}`;

  function standZeigen() {
    const zuletzt = localStorage.getItem(merkplatz);
    stand.textContent = zuletzt ? "Zuletzt " + datumAnzeigen(zuletzt) : "Noch nie auf diesem Gerät";
  }

  async function sichern() {
    knopf.disabled = true;
    const geladen = await Promise.all(SICHERUNG_TABELLEN.map(([tabelle, sortierung]) =>
      tabelleVollstaendigLaden(kontext.datenbank, tabelle, sortierung)));
    knopf.disabled = false;
    // Lieber keine Datei als eine unvollständige.
    if (geladen.includes(null)) {
      kontext.hinweisZeigen("Sichern fehlgeschlagen.");
      return;
    }
    const tabellen = Object.fromEntries(SICHERUNG_TABELLEN.map(([tabelle], stelle) => [tabelle, geladen[stelle]]));
    const heute = heuteAlsText();
    dateiHerunterladen(sicherungDateiname(heute), sicherungInhalt(tabellen, new Date().toISOString()), "application/json");
    localStorage.setItem(merkplatz, heute);
    standZeigen();
  }

  const knopf = element("button", { type: "button", klasse: "zweitrangig", beiKlick: sichern }, "Sichern");
  standZeigen();
  return element("section", { klasse: "karte" },
    kartenkopf("Sicherung"),
    element("div", { klasse: "claudezeile" }, stand, knopf),
  );
}
