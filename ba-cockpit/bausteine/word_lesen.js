/* =========================================================================
   Baustein Word lesen

   Eine .docx-Datei ist ein ZIP-Archiv mit XML-Dateien. Beides kann der
   Browser selbst, eine Bibliothek ist nicht nötig. wordLesen() macht daraus
   die Blöcke, mit denen regeln/word.js rechnet und die
   bausteine/word_anzeigen.js zeichnet. Geschrieben wird in die Datei nie.

   Aus dem Archiv werden gebraucht:
     word/document.xml    der Text
     word/styles.xml      Formatvorlagen: Was ist eine Überschrift?
     word/numbering.xml   Aufzählungen und nummerierte Überschriften
     word/footnotes.xml   Fußnoten, endnotes.xml Endnoten
     word/_rels/…         welches Bild zu welcher Kennung gehört
     docProps/app.xml     Seiten und Wörter, wie Word sie zählt
     docProps/core.xml    wann zuletzt gespeichert wurde
   ========================================================================= */

"use strict";

/* Fehler, deren Text so in der Oberfläche stehen darf. */
class WordFehler extends Error {}


/* -------------------------------------------------------------------------
   ZIP

   Am Ende des Archivs steht ein Verzeichnis aller Dateien mit ihrer
   Stelle. Der Inhalt ist mit "deflate" gepackt, das entpackt der Browser.
   ------------------------------------------------------------------------- */

function zipOeffnen(puffer) {
  const sicht = new DataView(puffer);
  // Passwortgeschützte Dateien und das alte .doc beginnen mit dieser Zahl.
  if (puffer.byteLength > 8 && sicht.getUint32(0) === 0xd0cf11e0) {
    throw new WordFehler("Die Datei ist mit einem Passwort geschützt oder im alten Format .doc.");
  }

  let ende = puffer.byteLength - 22;
  while (ende >= 0 && sicht.getUint32(ende, true) !== 0x06054b50) ende--;
  if (ende < 0) throw new WordFehler("Das ist keine Word-Datei (.docx).");

  const eintraege = new Map();
  let stelle = sicht.getUint32(ende + 16, true);
  for (let nummer = sicht.getUint16(ende + 10, true); nummer > 0; nummer--) {
    const namenslaenge = sicht.getUint16(stelle + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(puffer, stelle + 46, namenslaenge));
    eintraege.set(name, {
      gepackt: sicht.getUint16(stelle + 10, true) === 8,
      laenge: sicht.getUint32(stelle + 20, true),
      kopf: sicht.getUint32(stelle + 42, true),
    });
    stelle += 46 + namenslaenge + sicht.getUint16(stelle + 30, true) + sicht.getUint16(stelle + 32, true);
  }

  /* Der Inhalt einer Datei als Blob, null wenn es sie nicht gibt. */
  async function lesen(name) {
    const eintrag = eintraege.get(name);
    if (!eintrag) return null;
    const beginn = eintrag.kopf + 30 + sicht.getUint16(eintrag.kopf + 26, true) + sicht.getUint16(eintrag.kopf + 28, true);
    const inhalt = new Blob([new Uint8Array(puffer, beginn, eintrag.laenge)]);
    return eintrag.gepackt ? new Response(inhalt.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob() : inhalt;
  }
  return { lesen };
}


/* -------------------------------------------------------------------------
   XML
   ------------------------------------------------------------------------- */

async function xmlLesen(zip, name) {
  const inhalt = await zip.lesen(name);
  if (!inhalt) return null;
  const xml = new DOMParser().parseFromString(await inhalt.text(), "application/xml");
  return xml.querySelector("parsererror") ? null : xml.documentElement;
}

/* Kinder mit diesem Namen, ohne Rücksicht auf den Vorsatz ("w:p" → "p"). */
const xmlKinder = (knoten, name) => knoten ? [...knoten.children].filter(kind => kind.localName === name) : [];
const xmlKind = (knoten, name) => xmlKinder(knoten, name)[0] || null;
const xmlWert = (knoten, name) => { const kind = xmlKind(knoten, name); return kind ? kind.getAttribute("w:val") : null; };
/* <w:b/> heißt fett, <w:b w:val="0"/> ausdrücklich nicht, fehlend: null. */
function xmlSchalter(knoten, name) {
  const kind = xmlKind(knoten, name);
  return kind ? !["0", "false", "none", "off"].includes(kind.getAttribute("w:val")) : null;
}


/* -------------------------------------------------------------------------
   Formatvorlagen

   Vorlagen bauen aufeinander auf. Was eine nicht selbst festlegt, steht
   in ihrer Grundlage.
   ------------------------------------------------------------------------- */

function wordVorlagen(xml) {
  const vorlagen = new Map(xmlKinder(xml, "style").map(style => [style.getAttribute("w:styleId"), style]));

  /* Sucht den ersten Wert entlang der Kette einer Vorlage. */
  function suchen(kennung, liefern) {
    for (let schritt = 0; kennung && schritt < 20; schritt++) {
      const vorlage = vorlagen.get(kennung);
      if (!vorlage) return null;
      const gefunden = liefern(vorlage);
      if (gefunden !== null && gefunden !== undefined) return gefunden;
      kennung = xmlWert(vorlage, "basedOn");
    }
    return null;
  }
  const name = kennung => vorlagen.has(kennung) ? (xmlWert(vorlagen.get(kennung), "name") || "").toLowerCase() : "";

  return {
    name,
    suchen,
    /* 0 für "Überschrift 1". Word nennt sie in jeder Sprache "heading 1". */
    ebene: kennung => suchen(kennung, vorlage => {
      const ueberschrift = /^(?:heading|überschrift) (\d)$/i.exec(xmlWert(vorlage, "name") || "");
      if (ueberschrift) return Number(ueberschrift[1]) - 1;
      const gliederung = xmlWert(xmlKind(vorlage, "pPr"), "outlineLvl");
      return gliederung === null ? null : Number(gliederung);
    }),
  };
}


/* -------------------------------------------------------------------------
   Nummerierung

   Zählt mit, während das Dokument von oben nach unten gelesen wird, und
   liefert den fertigen Text, etwa "2.1", "a)" oder "•".
   ------------------------------------------------------------------------- */

function wordZahlform(zahl, form) {
  if (/Letter$/.test(form)) {
    const buchstabe = String.fromCharCode(97 + (zahl - 1) % 26).repeat(Math.ceil(zahl / 26));
    return form === "upperLetter" ? buchstabe.toUpperCase() : buchstabe;
  }
  if (/Roman$/.test(form)) {
    let rest = zahl;
    let ergebnis = "";
    for (const [wert, zeichen] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]) {
      while (rest >= wert) { ergebnis += zeichen; rest -= wert; }
    }
    return form === "upperRoman" ? ergebnis.toUpperCase() : ergebnis;
  }
  return String(zahl);
}

function wordNummerierung(xml) {
  const grundformen = new Map(xmlKinder(xml, "abstractNum").map(form =>
    [form.getAttribute("w:abstractNumId"), new Map(xmlKinder(form, "lvl").map(stufe => [Number(stufe.getAttribute("w:ilvl")), stufe]))]));
  const listen = new Map(xmlKinder(xml, "num").map(liste => [liste.getAttribute("w:numId"), xmlWert(liste, "abstractNumId")]));
  const zaehler = new Map();

  return function naechste(liste, stufe) {
    const grundform = listen.get(liste);
    const stufen = grundformen.get(grundform);
    const angaben = stufen && stufen.get(stufe);
    if (!angaben) return "";
    if (xmlWert(angaben, "numFmt") === "bullet") return "•";

    if (!zaehler.has(grundform)) zaehler.set(grundform, []);
    const stand = zaehler.get(grundform);
    const beginn = nummer => Number(xmlWert(stufen.get(nummer), "start") ?? 1);
    stand[stufe] = stand[stufe] === undefined ? beginn(stufe) : stand[stufe] + 1;
    stand.length = stufe + 1; // Tiefere Stufen fangen neu an.
    return (xmlWert(angaben, "lvlText") || "").replace(/%(\d)/g, (ganz, nummer) => {
      const gemeint = Number(nummer) - 1;
      if (!stufen.has(gemeint)) return "";
      return wordZahlform(stand[gemeint] ?? beginn(gemeint), xmlWert(stufen.get(gemeint), "numFmt"));
    }).trim();
  };
}


/* -------------------------------------------------------------------------
   Das Dokument
   ------------------------------------------------------------------------- */

const WORD_BILDARTEN = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp" };
/* Word misst Bilder in EMU, 12700 davon sind ein Punkt. */
const EMU_JE_PUNKT = 12700;

async function wordLesen(puffer) {
  let zip, dokument;
  try {
    zip = zipOeffnen(puffer);
    dokument = await xmlLesen(zip, "word/document.xml");
  } catch (fehler) {
    if (fehler instanceof WordFehler) throw fehler;
    throw new WordFehler("Die Datei ist beschädigt oder wird gerade gespeichert.");
  }
  if (!dokument) throw new WordFehler("Das ist keine Word-Datei (.docx).");

  const [vorlagenXml, nummernXml, fussnotenXml, endnotenXml, app, kern] = await Promise.all(
    ["word/styles.xml", "word/numbering.xml", "word/footnotes.xml", "word/endnotes.xml", "docProps/app.xml", "docProps/core.xml"]
      .map(name => xmlLesen(zip, name)));
  const vorlagen = wordVorlagen(vorlagenXml);
  const naechsteNummer = wordNummerierung(nummernXml);

  const fussnoten = [];

  /* Bilder stehen je Datei in einem eigenen Verzeichnis. */
  async function bildpfade(name) {
    const xml = await xmlLesen(zip, `word/_rels/${name}.xml.rels`);
    return new Map(xmlKinder(xml, "Relationship").map(eintrag => {
      const ziel = eintrag.getAttribute("Target");
      return [eintrag.getAttribute("Id"), ziel.startsWith("/") ? ziel.slice(1) : "word/" + ziel];
    }));
  }

  /* Liest die Blöcke aus einem Knoten. "pfade" gehört zur selben Datei. */
  function bloeckeLesen(knoten, pfade) {
    const bloecke = [];
    for (const kind of knoten.children) {
      if (kind.localName === "p") bloecke.push(absatzLesen(kind, pfade));
      else if (kind.localName === "tbl") bloecke.push(tabelleLesen(kind, pfade));
      // Inhaltssteuerelemente umschließen etwa das Inhaltsverzeichnis.
      else if (["sdt", "sdtContent", "ins", "customXml", "moveTo"].includes(kind.localName)) bloecke.push(...bloeckeLesen(kind, pfade));
      else if (kind.localName === "AlternateContent") bloecke.push(...bloeckeLesen(xmlKind(kind, "Choice") || kind, pfade));
    }
    return bloecke;
  }

  function tabelleLesen(tabelle, pfade) {
    const zeilen = xmlKinder(tabelle, "tr").map(zeile => xmlKinder(zeile, "tc").map(zelle => {
      const angaben = xmlKind(zelle, "tcPr");
      const senkrecht = xmlKind(angaben, "vMerge");
      return {
        breite: Number(xmlWert(angaben, "gridSpan")) || 1,
        // Verbundene Zellen: Nur die oberste hat Inhalt.
        verdeckt: !!senkrecht && senkrecht.getAttribute("w:val") !== "restart",
        bloecke: bloeckeLesen(zelle, pfade),
      };
    }));
    return { art: "tabelle", zeilen };
  }

  function absatzLesen(absatz, pfade) {
    const angaben = xmlKind(absatz, "pPr");
    const vorlage = xmlWert(angaben, "pStyle");
    const name = vorlagen.name(vorlage);
    const eigene = xmlWert(angaben, "outlineLvl");
    const roh = eigene === null ? vorlagen.ebene(vorlage) : Number(eigene);
    const verzeichnis = /^(toc|table of figures|verzeichnis) ?\d*$/.test(name);
    const teile = [];
    laufteileLesen(absatz, { vorlage, pfade }, teile);

    // Ebene 9 heißt in Word "Textkörper". Der Absatz selbst geht der Vorlage vor.
    const ebene = roh !== null && roh < 9 && !verzeichnis ? roh : null;
    const listenangabe = xmlKind(angaben, "numPr");
    const ausVorlage = feld => vorlagen.suchen(vorlage, style => xmlWert(xmlKind(xmlKind(style, "pPr"), "numPr"), feld));
    const liste = xmlWert(listenangabe, "numId") ?? ausVorlage("numId");
    const stufe = Number(xmlWert(listenangabe, "ilvl") ?? ausVorlage("ilvl") ?? 0);

    return {
      art: "absatz",
      id: absatz.getAttribute("w14:paraId"),
      ebene,
      vorlage: ebene !== null ? "ueberschrift" : verzeichnis ? "verzeichnis"
        : /^(caption|beschriftung)$/.test(name) ? "beschriftung"
        : /^(title|titel|subtitle|untertitel|toc heading|inhaltsverzeichnisüberschrift)$/.test(name) ? "titel" : "text",
      nummer: liste && liste !== "0" ? naechsteNummer(liste, stufe) : "",
      einzug: liste && liste !== "0" ? stufe : 0,
      ausrichtung: xmlWert(angaben, "jc") ?? vorlagen.suchen(vorlage, style => xmlWert(xmlKind(style, "pPr"), "jc")),
      neueSeite: (xmlSchalter(angaben, "pageBreakBefore") ?? vorlagen.suchen(vorlage, style => xmlSchalter(xmlKind(style, "pPr"), "pageBreakBefore"))) === true,
      teile,
    };
  }

  /* Geht durch alles, was in einem Absatz steht. Gelöschtes aus der
     Überarbeitungsansicht ("del") und Feldbefehle bleiben draußen. */
  function laufteileLesen(knoten, umgebung, teile) {
    for (const kind of knoten.children) {
      if (kind.localName === "r" && kind.prefix !== "m") laufLesen(kind, umgebung, teile);
      else if (["hyperlink", "ins", "smartTag", "sdt", "sdtContent", "fldSimple", "moveTo", "dir", "bdo"].includes(kind.localName)) laufteileLesen(kind, umgebung, teile);
      else if (["oMath", "oMathPara"].includes(kind.localName)) {
        // Formeln erscheinen als einfacher Text, ohne Bruchstriche.
        teile.push({ art: "text", text: [...kind.getElementsByTagName("m:t")].map(text => text.textContent).join(""), kursiv: true });
      }
    }
  }

  function laufLesen(lauf, umgebung, teile) {
    const angaben = xmlKind(lauf, "rPr");
    const eigene = xmlWert(angaben, "rStyle");
    const schalter = feld => (xmlSchalter(angaben, feld)
      ?? vorlagen.suchen(eigene, style => xmlSchalter(xmlKind(style, "rPr"), feld))
      ?? vorlagen.suchen(umgebung.vorlage, style => xmlSchalter(xmlKind(style, "rPr"), feld))) === true;
    if (xmlSchalter(angaben, "vanish")) return;
    const hoehe = xmlWert(angaben, "vertAlign");
    const form = { fett: schalter("b"), kursiv: schalter("i"), unterstrichen: xmlSchalter(angaben, "u") === true,
      hoch: hoehe === "superscript", tief: hoehe === "subscript" };

    const inhalteLesen = eltern => {
      for (const kind of eltern.children) {
        switch (kind.localName) {
          case "t": teile.push({ art: "text", text: kind.textContent, ...form }); break;
          case "noBreakHyphen": teile.push({ art: "text", text: "\u2011", ...form }); break;
          case "tab": case "ptab": teile.push({ art: "tab" }); break;
          case "cr": teile.push({ art: "zeile" }); break;
          case "br": {
            const art = kind.getAttribute("w:type");
            if (art !== "column") teile.push({ art: art === "page" ? "seitenumbruch" : "zeile" });
            break;
          }
          case "lastRenderedPageBreak": teile.push({ art: "seite" }); break;
          case "footnoteReference": fussnoteMerken(kind, "footnote", teile); break;
          case "endnoteReference": fussnoteMerken(kind, "endnote", teile); break;
          case "drawing": case "pict": case "object": zeichnungLesen(kind, umgebung, teile); break;
          // Neuere Formen stehen doppelt in der Datei, die zweite Fassung ist für alte Programme.
          case "AlternateContent": inhalteLesen(xmlKind(kind, "Choice") || kind); break;
        }
      }
    };
    inhalteLesen(lauf);
  }

  function zeichnungLesen(zeichnung, umgebung, teile) {
    const nach = name => [...zeichnung.getElementsByTagName("*")].filter(knoten => knoten.localName === name);
    const groesse = nach("extent")[0];
    const beschreibung = nach("docPr")[0];
    for (const bild of [...nach("blip"), ...nach("imagedata")]) {
      const pfad = umgebung.pfade.get(bild.getAttribute("r:embed") || bild.getAttribute("r:id"));
      if (pfad) {
        teile.push({
          art: "bild", pfad, text: beschreibung ? beschreibung.getAttribute("descr") || "" : "",
          breite: groesse ? Number(groesse.getAttribute("cx")) / EMU_JE_PUNKT : null,
          hoehe: groesse ? Number(groesse.getAttribute("cy")) / EMU_JE_PUNKT : null,
        });
      }
    }
    // Textfelder, etwa auf dem Deckblatt, erscheinen als eigene Zeilen.
    for (const feld of nach("txbxContent")) {
      for (const absatz of xmlKinder(feld, "p")) {
        teile.push({ art: "zeile" });
        laufteileLesen(absatz, { ...umgebung, vorlage: null }, teile);
      }
    }
  }

  const fussnotenQuellen = { footnote: fussnotenXml, endnote: endnotenXml };
  function fussnoteMerken(verweis, art, teile) {
    const kennung = verweis.getAttribute("w:id");
    const quelle = xmlKinder(fussnotenQuellen[art], art).find(note => note.getAttribute("w:id") === kennung);
    if (!quelle) return;
    const nummer = fussnoten.length + 1;
    fussnoten.push([]);
    fussnoten[nummer - 1] = bloeckeLesen(quelle, new Map());
    teile.push({ art: "fussnote", nummer });
  }

  const pfade = await bildpfade("document");
  const bloecke = bloeckeLesen(xmlKind(dokument, "body"), pfade);

  const zahl = name => Number(xmlKind(app, name)?.textContent) || null;
  const gespeichert = new Date(xmlKind(kern, "modified")?.textContent || "");
  const seitenGesamt = zahl("Pages");
  const seiten = wordSeiten(bloecke);

  return {
    seiten,
    fussnoten,
    kapitel: wordKapitel(seiten, seitenGesamt, wordSeitenGenau(bloecke)),
    seitenGesamt,
    woerter: zahl("Words"),
    gespeichertAm: Number.isNaN(gespeichert.getTime()) ? null : gespeichert,
    /* Ein Bild als Blob, null bei Formaten, die kein Browser kennt (EMF, WMF). */
    async bild(pfad) {
      const typ = WORD_BILDARTEN[pfad.split(".").pop().toLowerCase()];
      const inhalt = typ ? await zip.lesen(pfad) : null;
      return inhalt ? new Blob([inhalt], { type: typ }) : null;
    },
  };
}
