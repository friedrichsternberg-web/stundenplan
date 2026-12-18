/* =========================================================================
   Modul 1: Cockpit (Startseite)

   Fünf Karten von oben nach unten:
   1. Abgabe-Countdown mit aktueller Phase
   2. Die nächsten Schritte, die Friedrich selbst pflegt (höchstens drei)
   3. Alle Termine mit Countdown, antippen zum Bearbeiten
   4. Seitenstand aus der Gliederung gegen den Zielbereich 40 bis 50
   5. Abgabe-Checkliste zum Abhaken

   Die Berechnungen (Phase, Countdown, Seitensumme) stehen in
   regeln/cockpit.js. Diese Datei kümmert sich nur um Anzeige und
   Speichern.
   ========================================================================= */

"use strict";

/* Mehr als drei offene Schritte lässt das Cockpit nicht anlegen. */
const HOECHSTENS_SCHRITTE = 3;

const MODUL_COCKPIT = {
  schluessel: "cockpit",
  titel: "Cockpit",

  /* Lädt alle Daten und zeichnet das Cockpit. Der Kontext enthält die
     Datenbankverbindung und Hilfen aus app.js. */
  async anzeigen(bereich, kontext) {
    bereich.replaceChildren(element("p", { klasse: "leise" }, "Lädt …"));

    const daten = await cockpitDatenLaden(kontext.datenbank);
    if (!kontext.istNochAktuell()) return;

    if (!daten) {
      bereich.replaceChildren();
      kontext.hinweisZeigen("Laden fehlgeschlagen.");
      return;
    }

    const zustand = { ...daten, bearbeiteterTermin: null };
    cockpitZeichnen(bereich, kontext, zustand);
  },
};


/* -------------------------------------------------------------------------
   Laden

   Alle fünf Abfragen laufen gleichzeitig, das spart Wartezeit auf dem
   Handy. Row Level Security sorgt dafür, dass nur eigene Zeilen kommen.
   ------------------------------------------------------------------------- */

async function cockpitDatenLaden(datenbank) {
  const antworten = await Promise.all([
    datenbank.from("ba_termine").select("id, bezeichnung, beginn, ende, hinweis, schluessel, reihenfolge"),
    datenbank.from("ba_schritte").select("id, text, reihenfolge")
      .eq("erledigt", false).order("reihenfolge").order("erstellt_am"),
    datenbank.from("ba_gliederung").select("id, parent_id, ist_seiten"),
    datenbank.from("ba_checkpunkte").select("id, text, erledigt, automatik, reihenfolge")
      .eq("liste", "abgabe").order("reihenfolge"),
    datenbank.from("ba_anhang").select("abgelegt"),
  ]);

  if (antworten.some(antwort => antwort.error)) return null;

  // Ob Claude verbunden ist, zeigt sich an eigenen Schlüsseln. Fehlt
  // diese Angabe, soll das Cockpit trotzdem erscheinen.
  const claude = await datenbank.from("ba_mcp_tokens").select("art", { count: "exact", head: true });

  const [termine, schritte, gliederung, checkpunkte, anhang] = antworten.map(antwort => antwort.data);
  return { termine, schritte, gliederung, checkpunkte, anhang, claudeVerbunden: !claude.error && claude.count > 0 };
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
    neuZeichnen: () => cockpitZeichnen(bereich, kontext, zustand),

    /* Schickt eine Änderung an die Datenbank. Schlägt sie fehl, erscheint
       ein Hinweis, und das Cockpit lädt den echten Stand neu, damit
       nichts angezeigt wird, was nicht gespeichert ist. */
    async speichern(anfrage) {
      const { data: daten, error: fehler } = await anfrage;
      if (fehler) {
        await MODUL_COCKPIT.anzeigen(bereich, kontext);
        kontext.hinweisZeigen("Speichern fehlgeschlagen.");
        return null;
      }
      return daten || true;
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

  bereich.replaceChildren(
    abgabeKarte(werkzeug),
    schritteKarte(werkzeug),
    termineKarte(werkzeug),
    seitenKarte(werkzeug),
    checklisteKarte(werkzeug),
    claudeKarte(werkzeug),
  );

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

   Abhaken entfernt einen Schritt aus der Liste (er bleibt als erledigt
   in der Datenbank). Text ändern: einfach hineintippen. Leeren Text
   speichern löscht den Schritt.
   ------------------------------------------------------------------------- */

function schritteKarte(werkzeug) {
  const { zustand, kontext } = werkzeug;

  const zeilen = zustand.schritte.map(schritt => {
    const haken = element("input", { type: "checkbox", "aria-label": "Erledigt" });
    const textfeld = element("input", { type: "text", klasse: "still", value: schritt.text, "aria-label": "Schritt", "data-feld": "schritt-" + schritt.id });

    haken.addEventListener("change", async () => {
      zustand.schritte = zustand.schritte.filter(eintrag => eintrag.id !== schritt.id);
      werkzeug.neuZeichnen();
      await werkzeug.speichern(kontext.datenbank.from("ba_schritte").update({ erledigt: true }).eq("id", schritt.id));
    });

    textfeld.addEventListener("change", async () => {
      const neuerText = textfeld.value.trim();
      if (neuerText === schritt.text) return;
      if (!neuerText) {
        zustand.schritte = zustand.schritte.filter(eintrag => eintrag.id !== schritt.id);
        werkzeug.neuZeichnen();
        await werkzeug.speichern(kontext.datenbank.from("ba_schritte").delete().eq("id", schritt.id));
        return;
      }
      schritt.text = neuerText;
      await werkzeug.speichern(kontext.datenbank.from("ba_schritte").update({ text: neuerText }).eq("id", schritt.id));
    });

    return element("li", { klasse: "schrittzeile" }, haken, textfeld);
  });

  let neuerSchritt = null;
  if (zustand.schritte.length < HOECHSTENS_SCHRITTE) {
    const eingabe = element("input", { type: "text", placeholder: "Nächster Schritt", "aria-label": "Nächster Schritt", enterkeyhint: "done", "data-feld": "neuer-schritt" });

    neuerSchritt = element("form", {
      klasse: "neuer-schritt",
      beiAbsenden: async ereignis => {
        ereignis.preventDefault();
        const text = eingabe.value.trim();
        if (!text) return;
        // Sofort leeren: Ein zweites Enter speichert nichts doppelt, und
        // was während des Speicherns schon getippt wird, bleibt stehen.
        eingabe.value = "";
        const hoechsteNummer = Math.max(0, ...zustand.schritte.map(eintrag => eintrag.reihenfolge || 0));
        const gespeichert = await werkzeug.speichern(
          kontext.datenbank.from("ba_schritte")
            .insert({ text, reihenfolge: hoechsteNummer + 1 })
            .select("id, text, reihenfolge").single(),
        );
        if (!gespeichert) return;
        zustand.schritte.push(gespeichert);
        werkzeug.neuZeichnen();
      },
    }, eingabe, element("button", { type: "submit", "aria-label": "Hinzufügen" }, "+"));
  }

  return element("section", { klasse: "karte" },
    kartenkopf("Nächste Schritte"),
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

  const zeilen = termineSortieren(heute, zustand.termine).map(termin => {
    if (zustand.bearbeiteterTermin === termin.id) return element("li", {}, terminFormular(werkzeug, termin));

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
    zeilen.unshift(element("li", {}, terminFormular(werkzeug, { id: null, bezeichnung: "", beginn: null, ende: null, hinweis: "" })));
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
    knopfSpeichern.disabled = true;

    if (termin.id) {
      const ok = await werkzeug.speichern(kontext.datenbank.from("ba_termine").update(werte).eq("id", termin.id));
      if (!ok) return;
      Object.assign(termin, werte);
    } else {
      const hoechsteNummer = Math.max(0, ...zustand.termine.map(eintrag => eintrag.reihenfolge || 0));
      const neu = await werkzeug.speichern(
        kontext.datenbank.from("ba_termine")
          .insert({ ...werte, reihenfolge: hoechsteNummer + 1 })
          .select("id, bezeichnung, beginn, ende, hinweis, schluessel, reihenfolge").single(),
      );
      if (!neu) return;
      zustand.termine.push(neu);
    }
    schliessen();
  }

  async function loeschen() {
    if (!confirm("„" + termin.bezeichnung + "“ löschen?")) return;
    const ok = await werkzeug.speichern(kontext.datenbank.from("ba_termine").delete().eq("id", termin.id));
    if (!ok) return;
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
   Der Zielbereich 40 bis 50 ist hinterlegt. Außerhalb davon ist der
   Balken rot, weil die Richtlinie keine Abweichung erlaubt.
   Antippen führt zur Gliederung.
   ------------------------------------------------------------------------- */

function seitenKarte({ zustand }) {
  const summe = seitenSumme(zustand.gliederung);
  const imBereich = seitenImZielbereich(summe);
  const skala = Math.max(60, summe);
  const prozent = wert => (wert / skala * 100).toFixed(2) + "%";
  const seitenzahl = String(summe).replace(".", ",");

  return element("a", { klasse: "karte seitenkarte", href: "#/schreiben" },
    kartenkopf("Seiten",
      element("span", { klasse: imBereich ? "gut" : "fehler" }, `${seitenzahl} / ${SEITEN_MINIMUM}–${SEITEN_MAXIMUM}`),
    ),
    element("div", {
      klasse: "seitenbalken",
      role: "img",
      "aria-label": `${seitenzahl} Seiten, Ziel ${SEITEN_MINIMUM} bis ${SEITEN_MAXIMUM}`,
    },
      element("div", { klasse: "zielbereich", style: `left: ${prozent(SEITEN_MINIMUM)}; width: ${prozent(SEITEN_MAXIMUM - SEITEN_MINIMUM)}` }),
      element("div", { klasse: "fuellung " + (imBereich ? "gut" : "fehler"), style: `width: ${prozent(summe)}` }),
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
        punkt.erledigt = haken.checked;
        werkzeug.neuZeichnen();
        await werkzeug.speichern(kontext.datenbank.from("ba_checkpunkte").update({ erledigt: punkt.erledigt }).eq("id", punkt.id));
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
      kontext.datenbank.from("ba_mcp_tokens").delete().not("token_hash", "is", null));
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
