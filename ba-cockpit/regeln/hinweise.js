/* =========================================================================
   Regeln für die Karte "Hakt gerade"

   Sammelt aus allen Bereichen, was liegen geblieben ist. Jede Regel ergibt
   höchstens einen Hinweis, auch wenn sie auf mehrere Einträge zutrifft.
   Sonst füllte eine einzige Regel die ganze Karte. Die Reihenfolge ist
   zugleich die Rangfolge: Passt nicht alles hinein, fällt das Letzte weg.

   Braucht tageZwischen aus regeln/cockpit.js und etappeZustand sowie
   etappenSortieren aus regeln/fahrplan.js. Der Claude-Connector nutzt
   dieselbe Regel für seinen Überblick.
   Getestet in tests/test_ba_hinweise_regeln.js.
   ========================================================================= */

"use strict";

/* So viele Hinweise zeigt die Startseite. */
const HOECHSTENS_HINWEISE = 5;

/* Nach mehr als so vielen Tagen gilt eine ungeklärte Frage als hängend. */
const FRAGE_GEDULD_TAGE = 14;

/* "A", "A, B" oder "A, B und 3 weitere". */
function namenAufzaehlen(namen) {
  if (namen.length <= 2) return namen.join(", ");
  return `${namen.slice(0, 2).join(", ")} und ${namen.length - 2} weitere`;
}

/* Seit wann eine Frage wartet: ab der Anfrage, sonst ab dem Anlegen. */
function frageWartetSeit(frage) {
  return (frage.status === "angefragt" && frage.datum) || String(frage.erstellt_am).slice(0, 10);
}

/* "daten" enthält etappen, fragen, bausteine, quellen, zuordnungen
   (Quelle zu Baustein), gespraeche, kiEintraege und anhang.
   Ergebnis: [{ text, details, ziel }], "ziel" ist die Adresse in der App. */
function haktGerade(daten, heute) {
  const hinweise = [];
  const melden = (namen, einzahl, mehrzahl, ziel) => {
    if (!namen.length) return;
    hinweise.push({ text: namen.length === 1 ? einzahl : `${namen.length} ${mehrzahl}`, details: namenAufzaehlen(namen), ziel });
  };

  melden(
    etappenSortieren(daten.etappen).filter(etappe => etappeZustand(etappe, heute) === "ueberfaellig").map(etappe => etappe.name),
    "Etappe überfällig", "Etappen überfällig", "#/cockpit/fahrplan");

  // Als Nachweis zählt die Datei im digitalen Anhang, nicht der Status.
  const erlaubt = daten.anhang.some(datei => datei.art === "ki_erlaubnis" && datei.abgelegt);
  if (daten.kiEintraege.length && !erlaubt) {
    const anzahl = daten.kiEintraege.length;
    hinweise.push({ text: "KI-Erlaubnis fehlt im Anhang", details: anzahl === 1 ? "1 KI-Eintrag" : `${anzahl} KI-Einträge`, ziel: "#/nachweise/anhang" });
  }

  melden(
    daten.fragen
      .filter(frage => frage.status !== "geklaert" && tageZwischen(frageWartetSeit(frage), heute) > FRAGE_GEDULD_TAGE)
      .map(frage => frage.frage),
    `Frage länger als ${FRAGE_GEDULD_TAGE} Tage offen`, `Fragen länger als ${FRAGE_GEDULD_TAGE} Tage offen`, "#/nachweise/fragen");

  const kernquellen = new Set(daten.quellen.filter(quelle => quelle.status === "kernquelle").map(quelle => quelle.id));
  const versorgt = new Set(daten.zuordnungen.filter(zuordnung => kernquellen.has(zuordnung.quelle_id)).map(zuordnung => zuordnung.baustein_id));
  melden(
    daten.bausteine.filter(baustein => !versorgt.has(baustein.id)).map(baustein => baustein.name),
    "Theoriebaustein ohne Kernquelle", "Theoriebausteine ohne Kernquelle", "#/literatur/pruefung");

  melden(
    daten.quellen
      .filter(quelle => quelle.typ === "internetquelle" && quelle.status !== "aussortiert" && !(quelle.pdf_vorhanden && quelle.abrufdatum))
      .map(quelle => quelle.titel),
    "Internetquelle ohne PDF oder Abrufdatum", "Internetquellen ohne PDF oder Abrufdatum", "#/literatur/pruefung");

  // Ein Gespräch, das erst noch stattfindet, braucht noch kein Protokoll.
  melden(
    daten.gespraeche
      .filter(gespraech => gespraech.protokollart === "keins" && !(gespraech.datum && gespraech.datum > heute))
      .map(gespraech => gespraech.partner),
    "Gespräch ohne Protokoll", "Gespräche ohne Protokoll", "#/empirie/gespraeche");

  return hinweise.slice(0, HOECHSTENS_HINWEISE);
}
