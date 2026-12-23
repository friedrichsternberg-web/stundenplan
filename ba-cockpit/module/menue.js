/* =========================================================================
   Das Zahnrad oben rechts: Einstellungen

   Darstellung, Verbindung zu Claude, Datensicherung und Konto.
   Das Menü gehört zum Gerüst und steht deshalb in jedem Modul. app.js setzt es
   in die Kopfzeile. Der Inhalt entsteht bei jedem Öffnen neu, damit die
   Verbindung zu Claude immer aktuell angezeigt wird.
   ========================================================================= */

"use strict";

/* "kontext" enthält datenbank, sitzung, hinweisZeigen und abmelden. */
function menueBauen(kontext) {
  const feld = element("div", { klasse: "menuefeld karte", id: "menuefeld", hidden: "" });
  const knopf = element("button", {
    type: "button", klasse: "symbolknopf rundknopf", "aria-label": "Einstellungen", "aria-expanded": "false", "aria-controls": "menuefeld",
    beiKlick: () => (feld.hidden ? oeffnen() : schliessen()),
  }, symbol("einstellungen"));
  const menue = element("div", { klasse: "menue" }, knopf, feld);

  function oeffnen() {
    feld.replaceChildren(
      darstellungBereich(),
      claudeBereich(kontext),
      sicherungBereich(kontext),
      element("section", {},
        kartenkopf("Konto"),
        element("div", { klasse: "menuezeile" },
          element("span", { klasse: "leise konto" }, kontext.sitzung.user.email || ""),
          element("button", { type: "button", klasse: "zweitrangig", beiKlick: kontext.abmelden }, "Abmelden"))),
    );
    feld.hidden = false;
    knopf.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", beiKlickDaneben);
    document.addEventListener("keydown", beiEscape);
    window.addEventListener("hashchange", schliessen);
  }

  function schliessen() {
    feld.hidden = true;
    knopf.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", beiKlickDaneben);
    document.removeEventListener("keydown", beiEscape);
    window.removeEventListener("hashchange", schliessen);
  }

  /* "pointerdown" statt "click": Das Sichern löst selbst einen Klick auf
     einen unsichtbaren Download-Link aus, der das Menü sonst schließt. */
  function beiKlickDaneben(ereignis) {
    if (!menue.contains(ereignis.target)) schliessen();
  }
  function beiEscape(ereignis) {
    if (ereignis.key !== "Escape") return;
    schliessen();
    knopf.focus();
  }

  return menue;
}


/* Auswahl zwischen Auto, Hell und Dunkel, siehe farbschema.js. */
function darstellungBereich() {
  const knoepfe = FARBSCHEMATA.map(([schluessel, anzeige]) =>
    element("button", { type: "button", "data-farbschema": schluessel, beiKlick: () => { farbschemaWaehlen(schluessel); markieren(); } }, anzeige));

  function markieren() {
    for (const knopf of knoepfe) knopf.setAttribute("aria-pressed", String(knopf.dataset.farbschema === gewaehltesFarbschema));
  }
  markieren();

  return element("section", {},
    kartenkopf("Darstellung"),
    element("div", { klasse: "auswahlleiste", role: "group", "aria-label": "Darstellung" }, ...knoepfe));
}


/* -------------------------------------------------------------------------
   Verbindung zu Claude

   Über den Connector (supabase/functions/ba-mcp) kann Claude Quellen,
   Schritte, Fragen und mehr eintragen. Nicht verbunden: die Adresse zum
   Kopieren, die in Claude unter Connectors eingefügt wird. Verbunden:
   ein Knopf, der alle Schlüssel löscht und Claude damit trennt.
   ------------------------------------------------------------------------- */

const CLAUDE_CONNECTOR = "https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/ba-mcp";

function claudeBereich({ datenbank, hinweisZeigen }) {
  const bereich = element("section", {}, kartenkopf("Claude"));

  function zeichnen(verbunden) {
    bereich.replaceChildren(
      kartenkopf("Claude", element("span", { klasse: "etikett " + (verbunden ? "gut" : "") }, verbunden ? "verbunden" : "nicht verbunden")),
      verbunden
        ? element("div", { klasse: "menuezeile" },
            element("span", { klasse: "leise" }, "Claude kann eintragen."),
            element("button", { type: "button", klasse: "zweitrangig", beiKlick: trennen }, "Trennen"))
        : element("div", { klasse: "menuezeile" },
            element("code", { klasse: "adresse" }, CLAUDE_CONNECTOR),
            kopierKnopf("Kopieren", () => CLAUDE_CONNECTOR)),
    );
  }

  async function trennen() {
    if (await datenbankAnfrage(datenbank.from("ba_mcp_tokens").delete().not("token_hash", "is", null))) zeichnen(false);
    else hinweisZeigen("Trennen fehlgeschlagen.");
  }

  datenbank.from("ba_mcp_tokens").select("art", { count: "exact", head: true })
    .then(({ count, error }) => zeichnen(!error && count > 0));
  return bereich;
}


/* -------------------------------------------------------------------------
   Datensicherung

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

function sicherungBereich({ datenbank, sitzung, hinweisZeigen }) {
  const stand = element("span", { klasse: "leise" });
  const merkplatz = `${MERKPLATZ_SICHERUNG}-${sitzung.user.id}`;

  function standZeigen() {
    const zuletzt = localStorage.getItem(merkplatz);
    stand.textContent = zuletzt ? "Zuletzt " + datumAnzeigen(zuletzt) : "Noch nie auf diesem Gerät";
  }

  async function sichern() {
    knopfArbeitet(knopf, true);
    const geladen = await Promise.all(SICHERUNG_TABELLEN.map(([tabelle, sortierung]) =>
      tabelleVollstaendigLaden(datenbank, tabelle, sortierung)));
    knopfArbeitet(knopf, false);
    // Lieber keine Datei als eine unvollständige.
    if (geladen.includes(null)) {
      hinweisZeigen("Sichern fehlgeschlagen.");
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
  return element("section", {},
    kartenkopf("Sicherung"),
    element("div", { klasse: "menuezeile" }, stand, knopf),
  );
}
