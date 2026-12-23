/* =========================================================================
   Hell oder dunkel

   Die Auswahl im Zahnrad kennt drei Werte: "auto" richtet sich nach dem
   Gerät, "hell" und "dunkel" gelten fest. Gemerkt wird sie im Browser,
   also für jedes Gerät einzeln.

   Diese Datei steht als einzige im Kopf der Seite. So ist die Farbe
   gesetzt, bevor etwas zu sehen ist, und die Seite blitzt im Dunkeln
   nicht erst weiß auf.
   ========================================================================= */

"use strict";

const FARBSCHEMA_SPEICHERPLATZ = "ba-farbschema";
const FARBSCHEMATA = [["auto", "Auto"], ["hell", "Hell"], ["dunkel", "Dunkel"]];
/* Wer am Gerät "Bewegung reduzieren" eingestellt hat, bekommt keine Animationen. */
const wenigerBewegung = window.matchMedia("(prefers-reduced-motion: reduce)");
const geraetIstDunkel = window.matchMedia("(prefers-color-scheme: dark)");

/* Manche Browser sperren den Speicher, etwa im privaten Modus. Dann gilt
   die Auswahl, bis die Seite neu geladen wird. */
let gewaehltesFarbschema = "auto";
try {
  const gemerkt = localStorage.getItem(FARBSCHEMA_SPEICHERPLATZ);
  if (FARBSCHEMATA.some(([schluessel]) => schluessel === gemerkt)) gewaehltesFarbschema = gemerkt;
} catch { /* Es bleibt bei "auto". */ }

/* style.css liest das Ergebnis am Attribut data-farben ab. Die Farbe der
   Browserleiste auf dem iPhone steht in einem eigenen meta-Element. */
function farbschemaAnwenden() {
  const dunkel = gewaehltesFarbschema === "dunkel" || (gewaehltesFarbschema === "auto" && geraetIstDunkel.matches);
  document.documentElement.dataset.farben = dunkel ? "dunkel" : "hell";
  document.querySelector('meta[name="theme-color"]').content = dunkel ? "#0d111c" : "#e9effb";
}

function farbschemaWaehlen(schluessel) {
  gewaehltesFarbschema = schluessel;
  try { localStorage.setItem(FARBSCHEMA_SPEICHERPLATZ, schluessel); } catch { /* Gilt dann nur bis zum Neuladen. */ }

  // Wo der Browser es kann, blendet die alte Farbe weich in die neue über.
  if (document.startViewTransition && !wenigerBewegung.matches) document.startViewTransition(farbschemaAnwenden);
  else farbschemaAnwenden();
}

geraetIstDunkel.addEventListener("change", farbschemaAnwenden);
farbschemaAnwenden();
