/* =========================================================================
   Modul 4: Literatur-Board

   Wird in Schritt 5 gebaut: Quellen, Zitate, Ampel je Theoriebaustein,
   Kurzbeleg und Literaturverzeichnis nach HWR-Richtlinie, CSV-Import.
   ========================================================================= */

"use strict";

const MODUL_LITERATUR = {
  schluessel: "literatur",
  titel: "Literatur",

  anzeigen(bereich, kontext) {
    bereich.replaceChildren(platzhalter("Schritt 5"));
  },
};
