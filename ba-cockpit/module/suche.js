/* =========================================================================
   Suche über alles: die Lupe im Kopf, am Laptop auch die Taste "/"

   Ein Fenster über der Seite. Beim Öffnen lädt es die Einträge, gesucht wird
   dann im Browser. Ein Treffer öffnet genau seinen Eintrag. Die letzte Eingabe
   bleibt stehen, damit man nacheinander mehrere Treffer ansehen kann.
   Was gefunden wird, steht in regeln/suche.js.
   ========================================================================= */

"use strict";

/* Das Fenster der angemeldeten Person, sonst null. */
let suchfenster = null;

/* Gibt den Knopf für die Kopfzeile und das Fenster zurück. */
function sucheBauen({ datenbank }) {
  const feld = element("input", { type: "text", placeholder: "Suchen", "aria-label": "Alles durchsuchen",
    inputmode: "search", enterkeyhint: "search", autocomplete: "off", autocapitalize: "off", spellcheck: "false", beiEingabe: zeichnen });
  const ergebnis = element("div", { klasse: "suchtreffer" });
  const anzahl = element("p", { klasse: "nur-vorlesen", role: "status" });
  const fenster = element("dialog", { klasse: "suchfenster", "aria-label": "Suche" },
    element("div", { klasse: "suchzeile" }, symbol("suche"), feld,
      element("button", { type: "button", klasse: "zweitrangig", beiKlick: schliessen }, "Schließen")),
    anzahl, ergebnis);
  const knopf = element("button", { type: "button", klasse: "symbolknopf rundknopf suchknopf", "aria-label": "Suchen", title: "Suchen (Taste /)", beiKlick: oeffnen },
    symbol("suche"));

  let bestand = null;   // Was durchsucht wird, null bis zum ersten Laden
  let fehlgeschlagen = false;
  const ausgeklappt = new Set();   // Arten, von denen alle Treffer zu sehen sind

  async function oeffnen() {
    if (fenster.open) return;
    fenster.showModal();
    hoeheAnpassen();
    feld.select();
    zeichnen();
    // Bis die neuen Daten da sind, gilt der Stand vom letzten Mal.
    const geladen = await suchdatenLaden(datenbank);
    fehlgeschlagen = !geladen;
    if (geladen) bestand = suchbestand(geladen);
    if (fenster.open) zeichnen({ behalten: true });
  }

  function schliessen() {
    if (fenster.open) fenster.close();
  }

  /* Am iPhone verdeckt die Tastatur den unteren Teil der Seite. Das Fenster
     endet darüber. */
  function hoeheAnpassen() {
    fenster.style.setProperty("--sichtbar", (window.visualViewport ? window.visualViewport.height : window.innerHeight) + "px");
  }

  /* "behalten" lässt aufgeklappte Arten, Rollstand und Auswahl, wie sie sind. */
  function zeichnen({ behalten = false } = {}) {
    if (!behalten) ausgeklappt.clear();
    const suche = allesSucheVerstehen(feld.value);
    if (!suche) { ergebnis.replaceChildren(); anzahl.textContent = ""; return; }
    if (!bestand) {
      ergebnis.replaceChildren(fehlgeschlagen ? element("p", { klasse: "fehler" }, "Laden fehlgeschlagen.") : ladeanzeige(1));
      return;
    }
    const gewaehlt = behalten && ergebnis.contains(document.activeElement) ? document.activeElement.getAttribute("href") : null;
    const rollstand = behalten ? ergebnis.scrollTop : 0;
    const gruppen = allesDurchsuchen(bestand, suche);
    const gesamt = gruppen.reduce((summe, gruppe) => summe + gruppe.treffer.length, 0);
    anzahl.textContent = gesamt === 1 ? "1 Treffer" : `${gesamt} Treffer`;
    ergebnis.replaceChildren(...(gesamt
      ? gruppen.map(gruppe => trefferGruppe(gruppe, suche))
      : [element("p", { klasse: "leise" }, "Nichts gefunden.")]));
    ergebnis.scrollTop = rollstand;
    if (gewaehlt) treffer().find(link => link.getAttribute("href") === gewaehlt)?.focus();
  }

  function trefferGruppe({ titel, treffer: gefunden }, suche) {
    const alle = ausgeklappt.has(titel) || gefunden.length <= TREFFER_JE_ART + 1;
    return element("section", {},
      kartenkopf(titel, element("span", { klasse: "leise klein" }, String(gefunden.length))),
      element("ul", { klasse: "eintragsliste" }, ...(alle ? gefunden : gefunden.slice(0, TREFFER_JE_ART)).map(eintrag => element("li", {}, trefferZeile(eintrag, suche)))),
      alle ? null : element("button", { type: "button", klasse: "zweitrangig klein-knopf", beiKlick: () => {
        ausgeklappt.add(titel);
        const naechster = gefunden[TREFFER_JE_ART].adresse;
        zeichnen({ behalten: true });
        treffer().find(link => link.getAttribute("href") === naechster).focus({ preventScroll: true });
      } }, `Alle ${gefunden.length} zeigen`));
  }

  function trefferZeile(eintrag, suche) {
    const markiert = teile => teile.map(teil => teil.treffer ? element("mark", {}, teil.text) : teil.text);
    const weitere = weitereFundstelle(eintrag, suche);
    return element("a", { klasse: "eintragszeile", href: eintrag.adresse, beiKlick: ereignis => {
      // Mit Strg oder Cmd öffnet der Browser einen neuen Tab.
      if (!ereignis.ctrlKey && !ereignis.metaKey && !ereignis.shiftKey) schliessen();
    } },
      element("span", { klasse: "eintragstext" },
        element("span", {}, ...markiert(trefferMarkieren(eintrag.titel, suche))),
        eintrag.detail ? element("span", { klasse: "leise klein" }, ...markiert(trefferMarkieren(eintrag.detail, suche))) : null,
        weitere ? element("span", { klasse: "leise klein fundstelle" }, ...markiert(weitere)) : null));
  }

  const treffer = () => [...ergebnis.querySelectorAll("a")];

  /* Pfeiltasten gehen durch die Treffer, Enter im Feld öffnet den ersten. */
  fenster.addEventListener("keydown", ereignis => {
    if (ereignis.key === "Enter" && ereignis.target === feld) {
      ereignis.preventDefault();
      // Am iPhone heißt die Taste "Suchen" und räumt nur die Tastatur weg.
      if (window.matchMedia("(pointer: coarse)").matches) feld.blur();
      else treffer()[0]?.click();
      return;
    }
    const richtung = { ArrowDown: 1, ArrowUp: -1 }[ereignis.key];
    if (!richtung) return;
    ereignis.preventDefault();
    const reihe = [feld, ...treffer()];
    reihe[Math.min(reihe.length - 1, Math.max(0, reihe.indexOf(document.activeElement) + richtung))].focus();
  });
  // Ein Klick neben das Fenster trifft den dialog selbst, nicht seinen Inhalt.
  fenster.addEventListener("pointerdown", ereignis => {
    const { left, right, top, bottom } = fenster.getBoundingClientRect();
    if (ereignis.target === fenster && (ereignis.clientX < left || ereignis.clientX > right || ereignis.clientY < top || ereignis.clientY > bottom)) {
      ereignis.preventDefault();
      schliessen();
    }
  });

  suchfenster = { fenster, oeffnen, schliessen, hoeheAnpassen };
  return { knopf, fenster };
}

/* Lädt, was durchsucht wird. null, wenn etwas davon nicht zu laden war. */
async function suchdatenLaden(datenbank) {
  // Gerade Getipptes auf dem Notizbrett soll schon mit dabei sein.
  if (notizenOffen.size) await notizenSpeichern();
  const tabellen = {
    quellen: ["ba_quellen", "id, erstellt_am, typ, autoren, jahr, titel, status, kernaussage"],
    zitate: ["ba_zitate", ZITAT_SPALTEN],
    gliederung: ["ba_gliederung", GLIEDERUNG_SPALTEN],
    etappen: ["ba_etappen", ETAPPE_SPALTEN],
    schritte: ["ba_schritte", SCHRITT_SPALTEN],
    fragen: ["ba_fragen", FRAGEN_SPALTEN],
    tage: ["ba_erhebungstage", EMPIRIE_LISTEN.tage.spalten],
    gespraeche: ["ba_gespraeche", EMPIRIE_LISTEN.gespraeche.spalten],
    datenzugang: ["ba_datenzugang", EMPIRIE_LISTEN.datenzugang.spalten],
    ki: ["ba_ki_protokoll", NACHWEIS_LISTEN.ki.spalten],
    anhang: ["ba_anhang", NACHWEIS_LISTEN.anhang.spalten],
    notizen: ["ba_notizen", NOTIZ_SPALTEN],
    boards: ["ba_boards", BOARD_SPALTEN],
  };
  const geladen = await Promise.all(Object.entries(tabellen).map(async ([name, [tabelle, spalten]]) =>
    [name, await tabelleLaden({ datenbank }, tabelle, spalten)]));
  return geladen.every(([, zeilen]) => zeilen) ? Object.fromEntries(geladen) : null;
}

/* Beim Abmelden: Fenster zu, nichts davon bleibt im Speicher. */
function sucheVergessen() {
  if (suchfenster) suchfenster.schliessen();
  suchfenster = null;
}

/* Die Taste "/" öffnet die Suche, außer es wird gerade irgendwo getippt. */
document.addEventListener("keydown", ereignis => {
  if (ereignis.key !== "/" || ereignis.ctrlKey || ereignis.metaKey || ereignis.altKey || !suchfenster) return;
  if (ereignis.target.closest?.("input:not([type=checkbox]), textarea, select, [contenteditable], dialog")) return;
  ereignis.preventDefault();
  suchfenster.oeffnen();
});
window.addEventListener("hashchange", () => suchfenster?.schliessen());
window.visualViewport?.addEventListener("resize", () => suchfenster?.hoeheAnpassen());
