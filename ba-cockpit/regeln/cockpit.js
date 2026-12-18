/* =========================================================================
   Regeln für das Cockpit

   Reine Berechnungen ohne Oberfläche und ohne Datenbank: Tage bis zu
   einem Termin, aktuelle Phase, Seitensumme und Stand des digitalen
   Anhangs. Weil diese Funktionen nur Daten bekommen und Daten
   zurückgeben, lassen sie sich mit festen Beispielen testen
   (tests/test_ba_cockpit_regeln.js).

   Alle Datumsangaben sind Texte im Format JJJJ-MM-TT, genau wie die
   Datenbank sie liefert. Gerechnet wird mit ganzen Kalendertagen, damit
   die Zeitumstellung im März und Oktober keinen Tag verschluckt.
   ========================================================================= */

"use strict";

/* Ziel laut HWR-Richtlinie: 40 bis 50 Textseiten, keine Abweichung. */
const SEITEN_MINIMUM = 40;
const SEITEN_MAXIMUM = 50;

/* Endspurt sind die letzten 14 Tage, der Abgabetag eingeschlossen. */
const ENDSPURT_TAGE = 14;

const PHASEN = ["Vorbereitung", "Bearbeitung", "Schreibphase", "Endspurt", "Abgegeben"];


/* -------------------------------------------------------------------------
   Datum
   ------------------------------------------------------------------------- */

/* Das heutige Datum als Text, nach der Uhr des Geräts. */
function heuteAlsText(jetzt = new Date()) {
  const zweistellig = zahl => String(zahl).padStart(2, "0");
  return `${jetzt.getFullYear()}-${zweistellig(jetzt.getMonth() + 1)}-${zweistellig(jetzt.getDate())}`;
}

/* Wandelt "2027-07-05" in eine Tageszahl um. Weltzeit (UTC) statt
   Ortszeit, damit jeder Tag genau 24 Stunden hat. */
function tagesnummer(datumText) {
  const [jahr, monat, tag] = datumText.split("-").map(Number);
  return Date.UTC(jahr, monat - 1, tag) / 86400000;
}

/* Wie viele Tage von einem Datum bis zu einem anderen? Negativ, wenn
   das zweite Datum schon vorbei ist. */
function tageZwischen(vonText, bisText) {
  return tagesnummer(bisText) - tagesnummer(vonText);
}


/* -------------------------------------------------------------------------
   Countdown für einen Termin

   Ergebnis ist ein Zustand und die Zahl der Tage:
   - "offen":        noch kein Datum eingetragen
   - "bevorstehend": liegt in der Zukunft
   - "heute":        ist heute (bei Zeiträumen: beginnt heute)
   - "laeuft":       Zeitraum hat begonnen und ist noch nicht vorbei
   - "vorbei":       liegt in der Vergangenheit
   ------------------------------------------------------------------------- */

function countdownBestimmen(heute, termin) {
  if (!termin.beginn) return { zustand: "offen", tage: null };

  const tageBisBeginn = tageZwischen(heute, termin.beginn);
  const letzterTag = termin.ende || termin.beginn;
  const tageBisEnde = tageZwischen(heute, letzterTag);

  if (tageBisBeginn > 0) return { zustand: "bevorstehend", tage: tageBisBeginn };
  if (tageBisBeginn === 0) return { zustand: "heute", tage: 0 };
  if (tageBisEnde >= 0) return { zustand: "laeuft", tage: tageBisEnde };
  return { zustand: "vorbei", tage: -tageBisEnde };
}

function countdownText(countdown) {
  switch (countdown.zustand) {
    case "offen": return "festlegen";
    case "heute": return "heute";
    case "laeuft": return "läuft";
    case "vorbei": return "vorbei";
    default: return countdown.tage === 1 ? "morgen" : `in ${countdown.tage} Tagen`;
  }
}

/* Reihenfolge in der Liste: erst Laufendes und Kommendes nach Datum,
   dann Termine ohne Datum, zuletzt Vergangenes. */
function termineSortieren(heute, termine) {
  const gruppe = termin => {
    const zustand = countdownBestimmen(heute, termin).zustand;
    if (zustand === "offen") return 1;
    if (zustand === "vorbei") return 2;
    return 0;
  };
  return [...termine].sort((erster, zweiter) =>
    gruppe(erster) - gruppe(zweiter)
    || (erster.beginn || "").localeCompare(zweiter.beginn || "")
    || (erster.reihenfolge || 0) - (zweiter.reihenfolge || 0),
  );
}


/* -------------------------------------------------------------------------
   Phase

   Die festen Termine werden über ihren Schlüssel gefunden, nicht über
   die Bezeichnung, damit Umbenennen nichts kaputt macht.
   Ergebnis ist die Stelle in PHASEN (0 bis 4).
   ------------------------------------------------------------------------- */

function phaseBestimmen(heute, termine) {
  const datumVon = schluessel => {
    const termin = termine.find(eintrag => eintrag.schluessel === schluessel);
    return termin ? termin.beginn : null;
  };
  const abgabe = datumVon("abgabe");
  const schreibbeginn = datumVon("schreibmonat");
  const themenvergabe = datumVon("themenvergabe");

  if (abgabe) {
    const tageBisAbgabe = tageZwischen(heute, abgabe);
    if (tageBisAbgabe < 0) return 4;
    if (tageBisAbgabe < ENDSPURT_TAGE) return 3;
  }
  if (schreibbeginn && tageZwischen(schreibbeginn, heute) >= 0) return 2;
  if (themenvergabe && tageZwischen(themenvergabe, heute) >= 0) return 1;
  return 0;
}


/* -------------------------------------------------------------------------
   Seitenstand

   Gezählt werden nur die untersten Gliederungspunkte, also die ohne
   Unterpunkte. Ein Kapitel mit Unterkapiteln hat so viele Seiten wie
   seine Unterkapitel zusammen; nichts wird doppelt gezählt.
   Abbildungen und Tabellen stecken in den Ist-Seiten mit drin.
   ------------------------------------------------------------------------- */

function seitenSumme(gliederung) {
  const hatUnterpunkte = new Set(gliederung.map(punkt => punkt.parent_id).filter(Boolean));
  const summe = gliederung
    .filter(punkt => !hatUnterpunkte.has(punkt.id))
    .reduce((bisher, punkt) => bisher + Number(punkt.ist_seiten || 0), 0);
  // Auf eine Nachkommastelle runden, damit 0,1 + 0,2 nicht 0,30000000004 ergibt.
  return Math.round(summe * 10) / 10;
}

function seitenImZielbereich(summe) {
  return summe >= SEITEN_MINIMUM && summe <= SEITEN_MAXIMUM;
}


/* -------------------------------------------------------------------------
   Digitaler Anhang

   Vollständig heißt: Es gibt mindestens eine Datei im Register, und
   alle sind als abgelegt abgehakt.
   ------------------------------------------------------------------------- */

function anhangStand(dateien) {
  const abgelegt = dateien.filter(datei => datei.abgelegt).length;
  return {
    gesamt: dateien.length,
    abgelegt,
    vollstaendig: dateien.length > 0 && abgelegt === dateien.length,
  };
}
