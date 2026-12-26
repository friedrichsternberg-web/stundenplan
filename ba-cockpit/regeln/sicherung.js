/* =========================================================================
   Regeln für die Datensicherung

   Welche Tabellen in die Sicherung gehören und wie die Datei aussieht.
   Der Test liest die SQL-Dateien und meldet sich, wenn eine neue
   ba_-Tabelle hier fehlt (tests/test_ba_sicherung_regeln.js).

   ba_mcp_codes und ba_mcp_tokens fehlen mit Absicht: Darin stehen nur die
   Schlüssel der Claude-Verbindung, keine Einträge. Auch ba_quellen_texte
   fehlt: Der Text entsteht aus den PDFs und wäre bei vielen Quellen zu groß.
   Die PDFs selbst sind nicht in der Sicherung.
   ========================================================================= */

"use strict";

/* Tabelle und die Spalten, nach denen beim Laden sortiert wird. Eine feste
   Reihenfolge ist nötig, weil große Tabellen in Stücken geladen werden. */
const SICHERUNG_TABELLEN = [
  ["ba_termine", ["id"]],
  ["ba_etappen", ["id"]],
  ["ba_schritte", ["id"]],
  ["ba_checkpunkte", ["id"]],
  ["ba_gliederung", ["id"]],
  ["ba_word_stand", ["user_id"]],
  ["ba_fuellwoerter", ["id"]],
  ["ba_quellen", ["id"]],
  ["ba_quellen_dateien", ["id"]],
  ["ba_bausteine", ["id"]],
  ["ba_quellen_bausteine", ["quelle_id", "baustein_id"]],
  ["ba_zitate", ["id"]],
  ["ba_fragen", ["id"]],
  ["ba_ki_erlaubnis", ["user_id"]],
  ["ba_ki_protokoll", ["id"]],
  ["ba_erhebungstage", ["id"]],
  ["ba_gespraeche", ["id"]],
  ["ba_datenzugang", ["id"]],
  ["ba_anhang", ["id"]],
  ["ba_boards", ["id"]],
  ["ba_notizen", ["id"]],
];

function sicherungDateiname(heute) {
  return `BA-Cockpit_Sicherung_${heute}.json`;
}

/* tabellen ist ein Objekt { Tabellenname: [Zeilen] }. */
function sicherungInhalt(tabellen, zeitpunkt) {
  return JSON.stringify({ app: "BA-Cockpit", gesichert_am: zeitpunkt, tabellen }, null, 2);
}
