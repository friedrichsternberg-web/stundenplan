/* =========================================================================
   Modul 5: Schreib-Fortschritt

   Wird in Schritt 6 gebaut: Gliederung mit Regelprüfung, Stilcheck,
   Formalia-Checkliste und Selbstcheck nach den HWR-Bewertungsfeldern.
   ========================================================================= */

"use strict";

const MODUL_SCHREIBEN = {
  schluessel: "schreiben",
  titel: "Schreiben",

  anzeigen(bereich, kontext) {
    bereich.replaceChildren(platzhalter("Schritt 6"));
  },
};
