/* =========================================================================
   Regeln für das Modul Empirie

   Auswahlwerte, Sortierung und der Stand der Erhebungstage je Auslastung.
   Getestet in tests/test_ba_empirie_regeln.js.
   ========================================================================= */

"use strict";

/* Die Werte in der Datenbank und wie sie angezeigt werden. */
const AUSLASTUNGEN = [
  ["niedrig", "niedrig"],
  ["mittel", "mittel"],
  ["hoch", "hoch"],
];

const ERHEBUNG_STATUS = [
  ["geplant", "geplant"],
  ["erledigt", "erledigt"],
  ["ausgefallen", "ausgefallen"],
];

/* Die Reihenfolge gilt auch in der Liste: Oben steht, was noch zu tun ist. */
const DATENZUGANG_STATUS = [
  ["offen", "offen"],
  ["angefragt", "angefragt"],
  ["abgelehnt", "abgelehnt"],
  ["freigegeben", "freigegeben"],
];

/* Der Vergleich in der Arbeit braucht Tage mit niedriger, mittlerer und hoher
   Auslastung. Ausgefallene Tage zählen nicht mit.
   Ergebnis je Auslastung: { auslastung, erledigt, gesamt }. */
function tageJeAuslastung(tage) {
  return AUSLASTUNGEN.map(([auslastung]) => {
    const gruppe = tage.filter(tag => tag.auslastung === auslastung && tag.status !== "ausgefallen");
    return { auslastung, erledigt: gruppe.filter(tag => tag.status === "erledigt").length, gesamt: gruppe.length };
  });
}

function erhebungstageSortieren(tage) {
  return [...tage].sort((erster, zweiter) =>
    erster.datum.localeCompare(zweiter.datum) || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || ""));
}

/* Etiketten nur, wo etwas anders ist als erwartet oder noch zu tun:
   Ein geplanter Tag in der Zukunft bekommt keins. */
function erhebungstagHinweise(tag, heute) {
  if (tag.status === "ausgefallen") return [["ausgefallen", "fehlt"]];
  if (tag.status === "erledigt") return tag.daten_gesichert ? [["erledigt", "gut"]] : [["nicht gesichert", "warnung"]];
  return tag.datum < heute ? [["noch offen", "warnung"]] : [];
}

function datenzugangSortieren(eintraege) {
  const rang = status => DATENZUGANG_STATUS.findIndex(([wert]) => wert === status);
  return [...eintraege].sort((erster, zweiter) =>
    rang(erster.status) - rang(zweiter.status) || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || ""));
}

/* Eine Aufnahme braucht die Einwilligung des Gesprächspartners. */
const einwilligungFehlt = gespraech => !!gespraech.audio_vorhanden && !gespraech.einwilligung;
