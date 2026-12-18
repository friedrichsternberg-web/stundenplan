/* =========================================================================
   Modul 6: Offene Fragen und Nachweise

   Wird in Schritt 4 gebaut: offene Fragen, KI-Verzeichnis,
   Gesprächsprotokolle und das Register des digitalen Anhangs.
   ========================================================================= */

"use strict";

const MODUL_NACHWEISE = {
  schluessel: "nachweise",
  titel: "Nachweise",

  anzeigen(bereich, kontext) {
    bereich.replaceChildren(platzhalter("Schritt 4"));
  },
};
