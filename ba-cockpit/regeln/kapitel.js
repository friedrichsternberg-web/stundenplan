/* =========================================================================
   Regeln für die Kapitelseite

   Was gehört zu einem Kapitel? Immer auch das, was bei seinen
   Unterpunkten steht. Braucht gliederungBaum aus regeln/schreiben.js.
   Getestet in tests/test_ba_kapitel_regeln.js.
   ========================================================================= */

"use strict";

/* Alle Kapitel für Auswahlfelder: [[Kennung, "2.1 Crowding"], …]. */
function kapitelAuswahl(punkte) {
  return gliederungBaum(punkte).map(({ punkt, nummer }) => [punkt.id, `${nummer} ${punkt.titel}`]);
}

/* "2.1 Crowding" zu einer Kennung, leer ohne oder mit unbekannter Kennung. */
function kapitelName(punkte, kennung) {
  return bezeichnungVon(kapitelAuswahl(punkte), kennung);
}

/* Die Kennungen eines Kapitels und aller seiner Unterpunkte. */
function kapitelMitUnterpunkten(punkte, kennung) {
  const gefunden = new Set([kennung]);
  // Die Menge wächst während der Schleife, neue Punkte kommen mit dran.
  for (const eltern of gefunden) {
    for (const punkt of punkte) if (punkt.parent_id === eltern) gefunden.add(punkt.id);
  }
  return gefunden;
}

/* Quellen eines Kapitels: alle, die es als Hauptkapitel haben, und alle,
   aus denen dort ein Zitat steht. "kennungen" ist die Menge von oben. */
function quellenImKapitel(quellen, zitate, kennungen) {
  const zitiert = new Set(zitate.filter(zitat => kennungen.has(zitat.kapitel_id)).map(zitat => zitat.quelle_id));
  return quellen.filter(quelle => kennungen.has(quelle.kapitel_id) || zitiert.has(quelle.id));
}

/* Wie viele Quellen und Zitate hat ein Kapitel? Jede Quelle zählt einmal. */
function kapitelZaehlen(punkte, quellen, zitate, kennung) {
  const kennungen = kapitelMitUnterpunkten(punkte, kennung);
  return {
    quellen: quellenImKapitel(quellen, zitate, kennungen).length,
    zitate: zitate.filter(zitat => kennungen.has(zitat.kapitel_id)).length,
  };
}
