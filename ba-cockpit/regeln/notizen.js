/* =========================================================================
   Regeln für das Notizbrett: Raster, Reihenfolge und Aufräumen

   Ein Feld ist { id, x, y, breite, hoehe, erstellt_am }. Die Höhe misst die
   Oberfläche, weil sie vom Text abhängt. x und y sind leer, solange ein
   Feld keinen Platz hat.
   ========================================================================= */

"use strict";

const NOTIZ_RASTER = 20;
const NOTIZ_BREITE = 280;
const NOTIZ_BREITE_MIN = 160;
const NOTIZ_BREITE_MAX = 800;
const NOTIZ_FARBEN = ["weiss", "gelb", "gruen", "blau", "rosa"];

/* Der nächste Punkt auf dem Raster, nie links oder oberhalb des Bretts. */
const notizEinrasten = wert => Math.max(0, Math.round(wert / NOTIZ_RASTER) * NOTIZ_RASTER);
const notizBreite = wert => Math.min(NOTIZ_BREITE_MAX, Math.max(NOTIZ_BREITE_MIN, notizEinrasten(wert)));
const notizHatPlatz = notiz => notiz.x !== null && notiz.y !== null;

/* Lesereihenfolge für die Liste am iPhone: von oben nach unten, bei gleicher
   Höhe von links nach rechts. Felder ohne Platz kommen zuletzt. */
function notizenReihenfolge(notizen) {
  return [...notizen].sort((erste, zweite) =>
    notizHatPlatz(zweite) - notizHatPlatz(erste)
    || (notizHatPlatz(erste) ? erste.y - zweite.y || erste.x - zweite.x : 0)
    || (erste.erstellt_am || "").localeCompare(zweite.erstellt_am || ""));
}

/* Rückt alle Felder in saubere Spalten: Was ungefähr untereinander liegt,
   bleibt untereinander, in derselben Reihenfolge und ohne Überlappung.
   So bleibt erkennbar, was man wo hingelegt hat.
   Ergebnis: Kennung → { x, y }. */
function notizenAufraeumen(notizen) {
  const spalten = [];
  for (const notiz of notizen.filter(notizHatPlatz).sort((erste, zweite) => erste.x - zweite.x)) {
    const spalte = spalten[spalten.length - 1];
    if (spalte && notiz.x < spalte.x + spalte.felder[0].breite / 2) spalte.felder.push(notiz);
    else spalten.push({ x: notiz.x, felder: [notiz] });
  }

  const plaetze = new Map();
  let x = NOTIZ_RASTER;
  for (const { felder } of spalten) {
    let y = NOTIZ_RASTER;
    for (const notiz of felder.sort((erste, zweite) => erste.y - zweite.y)) {
      plaetze.set(notiz.id, { x, y });
      y = notizDanach(y + notiz.hoehe);
    }
    x = notizDanach(x + Math.max(...felder.map(notiz => notiz.breite)));
  }
  return plaetze;
}

/* Die nächste Rasterlinie, die mindestens eine Rasterbreite Abstand lässt. */
const notizDanach = kante => Math.ceil(kante / NOTIZ_RASTER) * NOTIZ_RASTER + NOTIZ_RASTER;

/* Gibt Feldern ohne Platz einen: in Reihen unter allem, was schon liegt.
   "brettbreite" ist der sichtbare Platz. Ergebnis: Kennung → { x, y }. */
function notizenPlatzieren(notizen, brettbreite) {
  const plaetze = new Map();
  let y = Math.max(NOTIZ_RASTER, ...notizen.filter(notizHatPlatz).map(notiz => notizDanach(notiz.y + notiz.hoehe)));
  let x = NOTIZ_RASTER;
  let reihenhoehe = 0;
  for (const notiz of notizenReihenfolge(notizen.filter(notiz => !notizHatPlatz(notiz)))) {
    if (x > NOTIZ_RASTER && x + notiz.breite > brettbreite) {
      x = NOTIZ_RASTER;
      y = notizDanach(y + reihenhoehe);
      reihenhoehe = 0;
    }
    plaetze.set(notiz.id, { x, y });
    x = notizDanach(x + notiz.breite);
    reihenhoehe = Math.max(reihenhoehe, notiz.hoehe);
  }
  return plaetze;
}
