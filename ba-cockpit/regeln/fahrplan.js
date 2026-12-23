/* =========================================================================
   Regeln für den Fahrplan

   Reine Berechnungen ohne Oberfläche: in welchem Zustand eine Etappe ist,
   wie viele Schritte erledigt sind, worauf die App hinweist und welche
   Schritte als Nächstes dran sind. Die App weist nur hin, sie sperrt nie.

   Braucht tageZwischen und countdownBestimmen aus regeln/cockpit.js.
   Getestet in tests/test_ba_fahrplan_regeln.js.
   ========================================================================= */

"use strict";

/* So viele Schritte zeigt die Übersicht. */
const NAECHSTE_SCHRITTE = 3;


/* -------------------------------------------------------------------------
   Etappen

   Zustand einer Etappe:
   - "abgeschlossen": vom Nutzer selbst abgeschlossen
   - "ueberfaellig":  Ende liegt in der Vergangenheit
   - "laeuft":        heute liegt im Zeitraum. Ohne Beginn läuft sie schon.
   - "geplant":       beginnt erst noch oder hat gar keinen Zeitraum
   ------------------------------------------------------------------------- */

function etappeZustand(etappe, heute) {
  if (etappe.abgeschlossen) return "abgeschlossen";
  if (etappe.ende && etappe.ende < heute) return "ueberfaellig";
  if (!etappe.beginn && !etappe.ende) return "geplant";
  if (etappe.beginn && etappe.beginn > heute) return "geplant";
  return "laeuft";
}

function etappenSortieren(etappen) {
  return [...etappen].sort((erste, zweite) =>
    (erste.reihenfolge || 0) - (zweite.reihenfolge || 0)
    || (erste.erstellt_am || "").localeCompare(zweite.erstellt_am || ""));
}

/* Teilen sich zwei Etappen mindestens einen Tag? Ein fehlender Beginn
   heißt "schon immer", ein fehlendes Ende "offen". Ohne Zeitraum gibt es
   keine Überschneidung. */
function etappenUeberlappen(erste, zweite) {
  if (![erste, zweite].every(etappe => etappe.beginn || etappe.ende)) return false;
  const beginntVorEnde = (eine, andere) => !eine.beginn || !andere.ende || eine.beginn <= andere.ende;
  return beginntVorEnde(erste, zweite) && beginntVorEnde(zweite, erste);
}

/* Namen der Etappen, die gleichzeitig laufen. Abgeschlossene zählen nicht. */
function gleichzeitigeEtappen(etappe, etappen) {
  if (etappe.abgeschlossen) return [];
  return etappenSortieren(etappen)
    .filter(andere => andere.id !== etappe.id && !andere.abgeschlossen && etappenUeberlappen(etappe, andere))
    .map(andere => andere.name);
}

/* Hinweise zu einer Etappe. "schritte" sind die Schritte dieser Etappe,
   "abgabe" ist das Abgabedatum oder null. */
function etappeHinweise(etappe, schritte, abgabe) {
  const hinweise = [];
  const offene = schritte.filter(schritt => !schritt.erledigt);
  const anzahl = zahl => zahl === 1 ? "1 Schritt" : `${zahl} Schritte`;

  if (etappe.abgeschlossen) {
    if (offene.length) hinweise.push(`${anzahl(offene.length)} noch offen`);
    return hinweise;
  }
  if (abgabe && etappe.ende && etappe.ende > abgabe) hinweise.push("Ende liegt nach der Abgabe");
  const zuSpaet = offene.filter(schritt => etappe.ende && schritt.faellig_am && schritt.faellig_am > etappe.ende);
  if (zuSpaet.length) hinweise.push(`${anzahl(zuSpaet.length)} erst nach dem Ende fällig`);
  return hinweise;
}


/* -------------------------------------------------------------------------
   Schritte
   ------------------------------------------------------------------------- */

function schritteZaehlen(schritte) {
  return { erledigt: schritte.filter(schritt => schritt.erledigt).length, gesamt: schritte.length };
}

function schritteSortieren(schritte) {
  return [...schritte].sort((erster, zweiter) =>
    (erster.reihenfolge || 0) - (zweiter.reihenfolge || 0)
    || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || ""));
}

/* Am Tag der Fälligkeit ist ein Schritt noch nicht überfällig. */
function schrittUeberfaellig(schritt, heute) {
  return !schritt.erledigt && !!schritt.faellig_am && schritt.faellig_am < heute;
}

/* Kurzer Text zur Fälligkeit, etwa "überfällig", "heute" oder "in 5 Tagen".
   Leer ohne Datum oder wenn der Schritt erledigt ist. */
function schrittFrist(schritt, heute) {
  if (schritt.erledigt || !schritt.faellig_am) return "";
  if (schrittUeberfaellig(schritt, heute)) return "überfällig";
  return countdownText(countdownBestimmen(heute, { beginn: schritt.faellig_am }));
}

/* Die nächsten Schritte: zuerst alle mit Datum, das früheste vorn. So
   stehen überfällige ganz oben. Danach Schritte ohne Datum, erst eigene
   ohne Etappe, dann die der laufenden und überfälligen Etappen. */
function naechsteSchritte(schritte, etappen, heute, hoechstens = NAECHSTE_SCHRITTE) {
  const offene = schritteSortieren(schritte.filter(schritt => !schritt.erledigt));
  const mitDatum = offene.filter(schritt => schritt.faellig_am)
    .sort((erster, zweiter) => erster.faellig_am.localeCompare(zweiter.faellig_am));
  const ohneDatum = offene.filter(schritt => !schritt.faellig_am);
  const aktive = etappenSortieren(etappen)
    .filter(etappe => ["laeuft", "ueberfaellig"].includes(etappeZustand(etappe, heute)));
  return [
    ...mitDatum,
    ...ohneDatum.filter(schritt => !schritt.etappe_id),
    ...aktive.flatMap(etappe => ohneDatum.filter(schritt => schritt.etappe_id === etappe.id)),
  ].slice(0, hoechstens);
}
