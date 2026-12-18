/* =========================================================================
   Prueft gruppen.js: Erkennen paralleler Gruppen, Wahl lesen und schreiben,
   und welche Termine als fremd gelten.

   Aufruf:  node tests/test_gruppen.js
   ========================================================================= */
"use strict";
require(require("path").join(__dirname, "..", "gruppen.js"));
const G = globalThis.Kursgruppen;

let fehler = 0;
function pruefe(name, bedingung) {
  console.log((bedingung ? "  ok     " : "  FEHLER ") + name);
  if (!bedingung) fehler++;
}

const MARKT = "11 - Markt / Staat / Globalisierung";
const termine = [
  { titel: MARKT, dozent: "Gruppe 1, Yollu-Tok" },
  { titel: MARKT, dozent: "Gruppe 2, Knobloch" },
  { titel: MARKT, dozent: "" },
  { titel: "4 - Management", dozent: "Bergmann, TM+SP" },
  { titel: "4 - Management", dozent: "Knoll, TM+HD" },
  { titel: "Hotelmanagement II", dozent: "Frisch" },
  { titel: "Hotelmanagement II", dozent: "Specht_Jo" },
  { titel: "Einzeln", dozent: "Gruppe 1, Jemand" },
];

console.log("Gruppen erkennen");
pruefe("Gruppe 1", G.gruppeVon("Gruppe 1, Yollu-Tok") === "Gruppe 1");
pruefe("Kuerzel TM+SP", G.gruppeVon("Bergmann, TM+SP") === "TM+SP");
pruefe("ohne Gruppe leer", G.gruppeVon("Frisch") === "" && G.gruppeVon("") === "");

const parallel = G.paralleleModule(termine);
pruefe("zwei Module mit Gruppen", parallel.length === 2);
pruefe("Markt hat Gruppe 1 und 2",
  parallel.some(m => m.titel === MARKT && m.gruppen.map(g => g.gruppe).join() === "Gruppe 1,Gruppe 2"));
pruefe("Dozent ohne Gruppenangabe",
  parallel.find(m => m.titel === MARKT).gruppen[0].dozent === "Yollu-Tok");
pruefe("zwei Dozenten ohne Gruppe sind kein Gruppenmodul",
  !parallel.some(m => m.titel === "Hotelmanagement II"));
pruefe("nur eine Gruppe ist kein Gruppenmodul", !parallel.some(m => m.titel === "Einzeln"));

console.log("Wahl lesen und schreiben");
const wahl = { [MARKT]: "Gruppe 1", "4 - Management": "TM+SP" };
const text = G.wahlText(wahl);
pruefe("Text ist flach", typeof text === "string" && text.indexOf("\t") > 0);
const zurueck = G.wahlLesen({ wahl: text });
pruefe("hin und zurueck gleich", Object.keys(zurueck).length === 2
  && zurueck[MARKT] === "Gruppe 1" && zurueck["4 - Management"] === "TM+SP");
pruefe("Reihenfolge egal", G.wahlText({ "4 - Management": "TM+SP", [MARKT]: "Gruppe 1" }) === text);
pruefe("geloeschter Eintrag heisst keine Wahl", Object.keys(G.wahlLesen({ wahl: text, geloescht: 1 })).length === 0);
pruefe("aus dem Raum", G.wahlAusRaum({ [G.KENNUNG]: { wahl: text } })[MARKT] === "Gruppe 1");
pruefe("leerer Raum", Object.keys(G.wahlAusRaum({})).length === 0);

console.log("Fremd oder nicht");
const fremd = termine.map(t => G.fremd(t, wahl));
pruefe("andere Gruppe fremd", fremd[1] === true && fremd[4] === true);
pruefe("eigene Gruppe nicht fremd", fremd[0] === false && fremd[3] === false);
pruefe("ohne Gruppenangabe nie fremd", fremd[2] === false);
pruefe("Modul ohne Wahl nie fremd", fremd[5] === false && fremd[7] === false);
pruefe("ohne Wahl nichts fremd", termine.every(t => !G.fremd(t, {})));

console.log();
if (fehler) { console.log(fehler + " Fehler"); process.exit(1); }
console.log("Alles in Ordnung.");
