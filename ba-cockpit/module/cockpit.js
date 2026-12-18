/* =========================================================================
   Modul 1: Cockpit (Startseite)

   Wird in Schritt 3 gebaut: Countdowns, aktuelle Phase, nächste
   Schritte, Seitenstand und Abgabe-Checkliste.
   ========================================================================= */

"use strict";

const MODUL_COCKPIT = {
  schluessel: "cockpit",
  titel: "Cockpit",

  /* Zeichnet das Modul in den übergebenen Bereich. Der Kontext enthält
     die Datenbankverbindung und die aktuelle Anmeldung. */
  anzeigen(bereich, kontext) {
    bereich.replaceChildren(platzhalter("Schritt 3"));
  },
};
