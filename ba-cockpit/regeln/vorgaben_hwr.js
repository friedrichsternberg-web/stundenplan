/* =========================================================================
   Vorgaben der HWR Berlin

   Alle Zahlen und festen Begriffe aus Richtlinie, Leitfaden und
   Gutachtenvorlage stehen hier an einer Stelle. Ändert die Hochschule
   etwas, genügt eine Änderung in dieser Datei.

   Der Claude-Connector (supabase/functions/ba-mcp) läuft auf dem Server
   und kann diese Datei nicht laden. Seitenziel und Bewertungsfelder stehen
   dort noch einmal; ein Test vergleicht beide Stellen.
   ========================================================================= */

"use strict";

/* Umfang: 40 bis 50 Textseiten, keine Abweichung. */
const SEITEN_MINIMUM = 40;
const SEITEN_MAXIMUM = 50;

/* Endspurt sind die letzten 14 Tage, der Abgabetag eingeschlossen. Ab dann
   sind zu wenige Seiten ein Problem. */
const ENDSPURT_TAGE = 14;

/* Gliederung: höchstens vier Ebenen, jeder Punkt mindestens eine Seite,
   Einleitung und Schluss je ein bis zwei Seiten. */
const HOECHSTE_EBENEN = 4;
const PUNKT_MINDESTSEITEN = 1;
const RAHMEN_MINDESTSEITEN = 1;
const RAHMEN_HOECHSTSEITEN = 2;

/* Stil: Sätze mit mehr Wörtern werden markiert. */
const LAENGSTER_SATZ = 35;

/* Literatur: Ab so vielen Jahren Durchschnittsalter erscheint ein Hinweis,
   und so viele Kernquellen braucht ein Theoriebaustein für Grün. */
const HOECHSTES_DURCHSCHNITTSALTER = 5;
const KERNQUELLEN_JE_BAUSTEIN = 3;

/* Die vier Bewertungsfelder des HWR-Gutachtens. */
const BEWERTUNGSFELDER = ["Inhalt", "Struktur und Argumentation", "Empirie und Praxisbezug", "Form"];
