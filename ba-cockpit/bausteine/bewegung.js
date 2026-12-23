/* =========================================================================
   Baustein Bewegung

   Die meisten Animationen stehen in style.css. Hier liegt nur, was CSS
   allein nicht kann: wo sich Maus oder Finger befinden, wann eine Seite
   fertig geladen ist und von wo nach wo ein Reiter gleitet.
   ========================================================================= */

"use strict";

/* -------------------------------------------------------------------------
   Licht auf dem Glas

   Der Glanz einer Karte folgt der Maus. Beim Drücken leuchtet ein Knopf
   an der Stelle auf, die man berührt. Beides zeichnet style.css; hier
   werden nur die Koordinaten gesetzt.
   ------------------------------------------------------------------------- */

const DRUECKBAR = "button, .navigation a, .reiterleiste a, .eintragszeile, .schalter";

function stelleMerken(ziel, name, ereignis) {
  const rahmen = ziel.getBoundingClientRect();
  ziel.style.setProperty(`--${name}-x`, ereignis.clientX - rahmen.left + "px");
  ziel.style.setProperty(`--${name}-y`, ereignis.clientY - rahmen.top + "px");
}

// Die Maus meldet sich öfter, als der Bildschirm neu zeichnet. Es reicht,
// die letzte Stelle einmal je Bild zu übernehmen.
let letzteMausbewegung = null;
document.addEventListener("pointermove", ereignis => {
  if (ereignis.pointerType !== "mouse") return;
  if (letzteMausbewegung === null) {
    requestAnimationFrame(() => {
      const karte = letzteMausbewegung.target.closest?.(".karte");
      if (karte) stelleMerken(karte, "licht", letzteMausbewegung);
      letzteMausbewegung = null;
    });
  }
  letzteMausbewegung = ereignis;
}, { passive: true });

document.addEventListener("pointerdown", ereignis => {
  const ziel = ereignis.target.closest?.(DRUECKBAR);
  if (ziel) stelleMerken(ziel, "druck", ereignis);
}, { passive: true });


/* Erst wenn etwas unter die Kopfzeile scrollt, wird sie zu Milchglas. */
window.addEventListener("scroll", () => {
  document.documentElement.classList.toggle("gescrollt", window.scrollY > 4);
}, { passive: true });


/* -------------------------------------------------------------------------
   Welle beim Abhaken

   Nach dem Abhaken zeichnen die Module ihre Karten neu, das Kästchen
   selbst verschwindet dabei. Deshalb liegt die Welle über der Seite und
   räumt sich danach selbst weg.
   ------------------------------------------------------------------------- */

document.addEventListener("change", ereignis => {
  const kaestchen = ereignis.target;
  if (kaestchen.type !== "checkbox" || !kaestchen.checked || kaestchen.closest(".schalter") || wenigerBewegung.matches) return;
  const rahmen = kaestchen.getBoundingClientRect();
  const welle = element("span", { klasse: "hakenwelle", "aria-hidden": "true" });
  welle.style.left = rahmen.left + rahmen.width / 2 + "px";
  welle.style.top = rahmen.top + rahmen.height / 2 + "px";
  welle.addEventListener("animationend", () => welle.remove());
  document.body.append(welle);
}, { capture: true });


/* -------------------------------------------------------------------------
   Auftritt einer Seite

   Beim Öffnen einer Seite tauchen die Karten nacheinander auf. Die Klasse
   "frisch" schaltet das ein. Sie verschwindet wieder, sobald die Daten da
   sind und die Karten stehen, sonst liefe der Auftritt bei jedem Haken
   noch einmal.
   ------------------------------------------------------------------------- */

const DAUER_AUFTRITT = 900;

function auftrittStarten(bereich) {
  bereich.auftritt?.beenden();
  bereich.classList.add("frisch");

  let zeitgeber = null;
  const beobachter = new MutationObserver(() => {
    if (zeitgeber !== null || bereich.querySelector(".ladeanzeige")) return;
    zeitgeber = setTimeout(beenden, DAUER_AUFTRITT);
  });
  function beenden() {
    clearTimeout(zeitgeber);
    beobachter.disconnect();
    bereich.classList.remove("frisch");
  }
  beobachter.observe(bereich, { childList: true, subtree: true });
  bereich.auftritt = { beenden };
}


/* -------------------------------------------------------------------------
   Gleitender Reiter

   Die Reiterleiste entsteht bei jedem Wechsel neu. Damit die Markierung
   trotzdem vom alten zum neuen Reiter gleitet, merkt sich der Baustein je
   Leiste, wo sie zuletzt stand.
   ------------------------------------------------------------------------- */

const letzteReiterstelle = new Map();

function reiterGleitenLassen(modul, leiste) {
  requestAnimationFrame(() => {
    const reiter = leiste.querySelector('[aria-current="page"]');
    if (!leiste.isConnected || !reiter) return;
    const vorher = letzteReiterstelle.get(modul);
    const jetzt = { links: reiter.offsetLeft, breite: reiter.offsetWidth };
    letzteReiterstelle.set(modul, jetzt);
    if (!vorher || vorher.links === jetzt.links || wenigerBewegung.matches) return;

    reiter.animate([
      { transform: `translateX(${vorher.links - jetzt.links}px) scaleX(${vorher.breite / jetzt.breite})` },
      { transform: "none" },
    ], { duration: 420, easing: "cubic-bezier(.3, 1.3, .5, 1)", pseudoElement: "::before" });
  });
}


/* -------------------------------------------------------------------------
   Laden
   ------------------------------------------------------------------------- */

/* Platzhalter in Form der Karten, die gleich kommen. Bildschirmleser
   lesen stattdessen "Lädt …" vor. */
function ladeanzeige(anzahlKarten = 1) {
  const karten = Array.from({ length: anzahlKarten }, () =>
    element("div", { klasse: "karte", "aria-hidden": "true" },
      ...["kurz", "lang", "mittel", "lang"].map(laenge => element("span", { klasse: "ladezeile " + laenge }))));
  return element("div", { klasse: "ladeanzeige" + (anzahlKarten > 1 ? " raster" : ""), role: "status" },
    element("span", { klasse: "nur-vorlesen" }, "Lädt …"),
    ...karten);
}

/* Sperrt einen Knopf, solange er arbeitet, und zeigt darin einen Kreisel. */
function knopfArbeitet(knopf, arbeitet) {
  knopf.disabled = arbeitet;
  if (arbeitet) knopf.setAttribute("aria-busy", "true");
  else knopf.removeAttribute("aria-busy");
}
