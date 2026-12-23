/* =========================================================================
   Baustein Word anzeigen

   Zeichnet die gelesene Word-Datei als Blätter mit Seitenzahl. Das ist eine
   Leseansicht: Text, Überschriften, Listen, Tabellen, Bilder und Fußnoten
   stehen auf derselben Seite wie in Word. Schriftart, Farben und Abstände
   sind vereinheitlicht, deshalb sieht es nicht Zeile für Zeile gleich aus.
   ========================================================================= */

"use strict";

const WORD_AUSRICHTUNG = { center: "mittig", right: "rechts", end: "rechts" };

/* Adressen von Bildern belegen Speicher, bis man sie freigibt. */
let wordBildadressen = [];

function wordBlaetter(dokument) {
  for (const adresse of wordBildadressen) URL.revokeObjectURL(adresse);
  const adressen = wordBildadressen = [];
  let ueberschrift = -1;

  function teilZeichnen(teil, vermerken) {
    switch (teil.art) {
      case "text": {
        let knoten = document.createTextNode(teil.text);
        for (const [feld, tag] of [["fett", "strong"], ["kursiv", "em"], ["unterstrichen", "u"], ["hoch", "sup"], ["tief", "sub"]]) {
          if (teil[feld]) knoten = element(tag, {}, knoten);
        }
        return knoten;
      }
      case "zeile": return element("br");
      case "tab": return element("span", { klasse: "tabulator" }, " ");
      case "fussnote":
        vermerken(teil.nummer);
        return element("sup", { klasse: "fussnotenzeichen" }, String(teil.nummer));
      case "bild": {
        const platz = element("span", { klasse: "bildplatz" });
        if (teil.breite) platz.style.width = teil.breite + "pt";
        if (teil.breite && teil.hoehe) platz.style.aspectRatio = `${teil.breite} / ${teil.hoehe}`;
        dokument.bild(teil.pfad).catch(() => null).then(inhalt => {
          if (!inhalt) { platz.append("Bild lässt sich hier nicht zeigen."); return; }
          const adresse = URL.createObjectURL(inhalt);
          adressen.push(adresse);
          platz.append(element("img", { src: adresse, alt: teil.text }));
        });
        return platz;
      }
      default: return null;
    }
  }

  function absatzZeichnen(block, vermerken) {
    // Überschriften sind ohnehin fett, ein zweites Mal wäre zu viel.
    const teile = block.teile.map(teil => teilZeichnen(block.ebene === null ? teil : { ...teil, fett: false }, vermerken));
    const klassen = [WORD_AUSRICHTUNG[block.ausrichtung], block.fortsetzung && "fortsetzung"];
    const nummer = block.nummer && !block.fortsetzung ? block.nummer : "";

    if (block.ebene !== null) {
      const zaehlt = !block.fortsetzung && wordAbsatzText(block).trim();
      if (zaehlt) ueberschrift++;
      return element("h" + Math.min(6, block.ebene + 2),
        { klasse: klassen.filter(Boolean).join(" "), ...(zaehlt ? { "data-ueberschrift": ueberschrift } : {}) },
        nummer ? nummer + " " : null, ...teile);
    }
    if (block.vorlage === "verzeichnis") {
      // Im Inhaltsverzeichnis trennt der letzte Tabulator Titel und Seite.
      const trenner = block.teile.map(teil => teil.art).lastIndexOf("tab");
      return element("p", { klasse: "verzeichniszeile" },
        element("span", {}, ...(trenner < 0 ? teile : teile.slice(0, trenner))),
        trenner < 0 ? null : element("span", {}, ...teile.slice(trenner + 1)));
    }
    if (nummer) {
      return element("p", { klasse: "listenzeile " + klassen.filter(Boolean).join(" "), style: `margin-left: ${block.einzug * 1.5}em` },
        element("span", { klasse: "listenzeichen" }, nummer), element("span", {}, ...teile));
    }
    if (block.vorlage !== "text") klassen.push("vorlage-" + block.vorlage);
    return element("p", { klasse: klassen.filter(Boolean).join(" ") }, ...teile);
  }

  function blockZeichnen(block, vermerken) {
    if (block.art === "absatz") return absatzZeichnen(block, vermerken);
    return element("div", { klasse: "tabellenrahmen" }, element("table", {},
      ...block.zeilen.map(zeile => element("tr", {},
        ...zeile.map(zelle => element("td", { colspan: zelle.breite, ...(zelle.verdeckt ? { klasse: "verbunden" } : {}) },
          ...zelle.bloecke.map(innen => blockZeichnen(innen, vermerken))))))));
  }

  return dokument.seiten.map((bloecke, stelle) => {
    const noten = [];
    const inhalt = bloecke.map(block => blockZeichnen(block, nummer => noten.push(nummer)));
    return element("section", { klasse: "blatt", "aria-label": `Seite ${stelle + 1}` },
      ...inhalt,
      noten.length ? element("div", { klasse: "fussnoten" }, ...noten.map(nummer =>
        element("div", { klasse: "listenzeile" },
          element("sup", {}, String(nummer)),
          element("div", {}, ...dokument.fussnoten[nummer - 1].map(block => blockZeichnen(block, () => {})))))) : null,
      element("span", { klasse: "blattnummer" }, String(stelle + 1)));
  });
}
