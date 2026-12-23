/* =========================================================================
   Regeln für die Seitenzahlen der Gliederung

   Cockpit und Schreiben rechnen beide mit dieser Datei, damit überall
   dieselbe Summe steht. Der Claude-Connector rechnet nach derselben Regel.

   Die Regel für ein Kapitel mit Unterpunkten:
   - Haben Unterpunkte eigene Werte, zählt ihre Summe.
   - Hat kein Unterpunkt einen Wert, zählt der Wert des Kapitels selbst.
   Das gilt über alle Ebenen, für Soll und für Ist. Null Seiten und ein
   leeres Feld gelten beide als "kein Wert".

   Getestet in tests/test_ba_seiten_regeln.js.
   ========================================================================= */

"use strict";

/* Auf eine Nachkommastelle runden, damit 0,1 + 0,2 nicht 0,30000000004 ergibt. */
function seitenRunden(wert) {
  return Math.round(wert * 10) / 10;
}

/* Rechnet für jeden Punkt aus, wie viele Seiten er hat.
   feld ist "soll_seiten" oder "ist_seiten". Ergebnis:
   - summe:     alle Hauptkapitel zusammen
   - jePunkt:   Kennung → { wert, eigener, ausUnterpunkten, weichtAb } */
function gliederungSeiten(punkte, feld) {
  const kennungen = new Set(punkte.map(punkt => punkt.id));
  const kinderVon = new Map();
  const hauptkapitel = [];
  for (const punkt of punkte) {
    if (punkt.parent_id && kennungen.has(punkt.parent_id)) {
      if (!kinderVon.has(punkt.parent_id)) kinderVon.set(punkt.parent_id, []);
      kinderVon.get(punkt.parent_id).push(punkt);
    } else {
      hauptkapitel.push(punkt);
    }
  }

  const jePunkt = new Map();
  function rechnen(punkt) {
    const eigener = Number(punkt[feld]) || 0;
    const kinder = kinderVon.get(punkt.id) || [];
    const kinderSumme = seitenRunden(kinder.reduce((summe, kind) => summe + rechnen(kind), 0));
    const ausUnterpunkten = kinderSumme > 0;
    const wert = ausUnterpunkten ? kinderSumme : eigener;
    jePunkt.set(punkt.id, {
      wert,
      eigener,
      ausUnterpunkten,
      weichtAb: ausUnterpunkten && eigener > 0 && seitenRunden(eigener) !== kinderSumme,
    });
    return wert;
  }

  const summe = seitenRunden(hauptkapitel.reduce((bisher, punkt) => bisher + rechnen(punkt), 0));
  return { summe, jePunkt };
}

/* Nur die Gesamtsumme. */
function gliederungSumme(punkte, feld) {
  return gliederungSeiten(punkte, feld).summe;
}

/* Wie wird der Seitenstand angezeigt?
   - "gut":     im Zielbereich
   - "fehler":  zu viele Seiten, oder zu wenige kurz vor der Abgabe
   - "neutral": noch zu wenige, aber es ist Zeit
   tageBisAbgabe ist null, wenn kein Abgabedatum eingetragen ist. */
function seitenStand(summe, tageBisAbgabe) {
  if (summe > SEITEN_MAXIMUM) return "fehler";
  if (summe >= SEITEN_MINIMUM) return "gut";
  return tageBisAbgabe !== null && tageBisAbgabe < ENDSPURT_TAGE ? "fehler" : "neutral";
}
