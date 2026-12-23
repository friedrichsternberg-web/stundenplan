/* =========================================================================
   Regeln für die PDF-Dateien der Quellen und die Suche darin

   - Text einer PDF-Seite zusammensetzen
   - Suchtext: vereinfachte Fassung, in der gesucht wird
   - Fundstellen im Text und der Ausschnitt drumherum
   - Vorschlag, zu welcher Quelle eine Datei gehört

   Getestet in tests/test_ba_quellensuche_regeln.js.
   ========================================================================= */

"use strict";

/* Mehr nimmt der Speicher nicht an, siehe datenbank/009_quellen_dateien.sql. */
const HOECHSTE_DATEIGROESSE = 50 * 1024 * 1024;

/* Wörter bis zu dieser Länge gelten nur als ganzes Wort. Sonst fände "KI"
   jedes "Kino". Längere finden auch zusammengesetzte Wörter: "Auslastung"
   trifft "Kapazitätsauslastung". */
const KURZES_WORT = 3;


/* -------------------------------------------------------------------------
   Text einer Seite

   pdf.js liefert viele kleine Textstücke, hasEOL markiert das Zeilenende.
   Zeichen, die die Datenbank nicht annimmt, werden eins zu eins ersetzt.
   So passt jede Stelle im Text weiter zu ihrem Textstück.
   ------------------------------------------------------------------------- */

function seitentext(stuecke) {
  return stuecke
    .filter(stueck => stueck.str !== undefined)
    .map(stueck => stueck.str + (stueck.hasEOL ? "\n" : ""))
    .join("")
    .replace(/\u0000/g, " ")
    .replace(/\p{Cs}/gu, "\uFFFD");
}


/* -------------------------------------------------------------------------
   Suchtext

   Klein geschrieben, ä als ae und ß als ss, Akzente weg, Satzzeichen und
   Umbrüche als ein Leerzeichen, Worttrennungen am Zeilenende aufgelöst. Vorn
   und hinten steht ein Leerzeichen, damit ganze Wörter erkennbar sind.

   "von" und "bis" nennen zu jedem Zeichen seine Stelle im Original. Damit
   lassen sich Treffer dort markieren.
   ------------------------------------------------------------------------- */

const UMLAUT_ERSATZ = { ä: "ae", ö: "oe", ü: "ue", ß: "ss", æ: "ae", œ: "oe", ø: "o" };

/* Eine Trennung am Zeilenende: Danach geht es klein weiter. Bei "Besucher-
   und Parkzahlen" gehört der Strich dagegen zum Wort. */
const TRENNUNG = /^[-\u2010\u2011\u00AC\u00AD][^\S\n]*\n\s*(?=\p{Ll})(?!(?:und|oder|bzw|sowie|and|or)(?!\p{L}))/u;
const UNSICHTBAR = /[\u00AD\u200B-\u200D\u2060\uFEFF]/;

function suchtextMitStellen(text) {
  let such = " ";
  const von = [0], bis = [0];
  const anhaengen = (zeichen, beginn, ende) => {
    such += zeichen;
    for (let i = 0; i < zeichen.length; i++) { von.push(beginn); bis.push(ende); }
  };

  let stelle = 0;
  while (stelle < text.length) {
    // Der häufigste Fall zuerst, sonst dauern ganze Bücher spürbar länger.
    if (/[a-z0-9]/i.test(text[stelle]) && text[stelle + 1] !== "\u0308") {
      anhaengen(text[stelle].toLowerCase(), stelle, ++stelle);
      continue;
    }

    const trennung = /[-\u2010\u2011\u00AC\u00AD]/.test(text[stelle]) && /\p{L}/u.test(text[stelle - 1] || "")
      ? TRENNUNG.exec(text.slice(stelle, stelle + 40)) : null;
    if (trennung) { stelle += trennung[0].length; continue; }
    if (UNSICHTBAR.test(text[stelle])) { stelle++; continue; }

    // Manche PDFs setzen den Umlaut aus Buchstabe und Punkten zusammen, mal
    // mit den Punkten dahinter, mal davor.
    const zerlegt = /^(?:([aou])\u0308|\u00A8 ?([aou]))/i.exec(text.slice(stelle, stelle + 3));
    if (zerlegt) {
      anhaengen((zerlegt[1] || zerlegt[2]).toLowerCase() + "e", stelle, stelle + zerlegt[0].length);
      stelle += zerlegt[0].length;
      continue;
    }

    const zeichen = String.fromCodePoint(text.codePointAt(stelle));
    const ende = stelle + zeichen.length;
    const klein = zeichen.toLowerCase();
    const einfach = UMLAUT_ERSATZ[klein] || klein.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    if (/^[\p{L}\p{N}]+$/u.test(einfach)) anhaengen(einfach, stelle, ende);
    else if (!/^\p{M}$/u.test(zeichen) && !such.endsWith(" ")) anhaengen(" ", stelle, ende);
    stelle = ende;
  }
  if (!such.endsWith(" ")) anhaengen(" ", text.length, text.length);
  return { such, von, bis };
}

const suchtext = text => suchtextMitStellen(String(text || "")).such;

/* Macht aus kopiertem Text eine Zeile: Trennungen weg, Umbrüche als
   Leerzeichen. Für eingefügte Textstellen und für Ausschnitte. "von" und
   "bis" begrenzen auf einen Teil. Eine Trennung an dessen Rand fällt auch weg. */
function zeilenVerbinden(text, von = 0, bis = text.length) {
  let ergebnis = "";
  for (let stelle = von; stelle < bis;) {
    const trennung = /\p{L}/u.test(text[stelle - 1] || "") ? TRENNUNG.exec(text.slice(stelle, stelle + 40)) : null;
    if (trennung) stelle += trennung[0].length;
    else ergebnis += text[stelle++];
  }
  return ergebnis.replace(/\s+/g, " ");
}


/* -------------------------------------------------------------------------
   Sucheingabe

   Alle Wörter müssen auf derselben Seite vorkommen. Stehen sie dort genau so
   hintereinander, zählt das als die gesuchte Stelle. Text in
   Anführungszeichen muss immer genau so vorkommen.
   null heißt: zu wenig zum Suchen.
   ------------------------------------------------------------------------- */

function sucheVerstehen(eingabe) {
  const alsTeil = wort => wort.length <= KURZES_WORT ? ` ${wort} ` : wort;
  const teile = [];
  const rest = String(eingabe || "").replace(/["„“”»«]([^"„“”»«]+)["„“”»«]/g, (_, stelle) => {
    const einfach = suchtext(stelle).trim();
    if (einfach) teile.push(alsTeil(einfach));
    return " ";
  });
  const genaue = teile.length;
  const woerter = suchtext(rest).split(" ").filter(Boolean);
  teile.push(...woerter.map(alsTeil));

  const verschiedene = [...new Set(teile)];
  if (!verschiedene.some(teil => teil.trim().length >= 2)) return null;
  return { teile: verschiedene, stelle: !genaue && woerter.length > 1 ? woerter.join(" ") : null };
}

/* Kommen alle Teile in diesem Text vor? */
function suchePasst(suche, text) {
  const such = suchtext(text);
  return suche.teile.every(teil => such.includes(teil));
}


/* -------------------------------------------------------------------------
   Fundstellen und Ausschnitt
   ------------------------------------------------------------------------- */

/* Alle Fundstellen als [{ von, bis, teil }] im Originaltext, nach Stelle
   sortiert und ohne Überschneidung. Steht die ganze Wortfolge da, zählt nur
   sie, sonst jedes Wort für sich. */
function fundstellen(text, suche) {
  const { such, von, bis } = suchtextMitStellen(text);
  const gesucht = suche.stelle && such.includes(suche.stelle) ? [suche.stelle] : suche.teile;
  const gefunden = [];
  gesucht.forEach((teil, nummer) => {
    const kern = teil.trim();
    const versatz = teil.indexOf(kern);
    // Zwei ganze Wörter hintereinander teilen sich das Leerzeichen.
    for (let stelle = such.indexOf(teil); stelle >= 0; stelle = such.indexOf(teil, stelle + versatz + kern.length)) {
      const anfang = stelle + versatz;
      gefunden.push({ von: von[anfang], bis: bis[anfang + kern.length - 1], teil: nummer });
    }
  });
  gefunden.sort((erste, zweite) => erste.von - zweite.von || zweite.bis - erste.bis);
  const ergebnis = [];
  for (const fund of gefunden) {
    const letzter = ergebnis[ergebnis.length - 1];
    if (letzter && fund.von < letzter.bis) letzter.bis = Math.max(letzter.bis, fund.bis);
    else ergebnis.push({ ...fund });
  }
  return ergebnis;
}

/* Der Text rund um die beste Fundstelle als [{ text, treffer }]. Die beste
   ist die, in deren Nähe die meisten verschiedenen Suchwörter stehen. */
function ausschnitt(text, suche, laenge = 200) {
  const funde = fundstellen(text, suche);
  if (!funde.length) return [];
  const vorlauf = Math.round(laenge * .3);
  const inReichweite = fund => new Set(funde.filter(anderer => anderer.von >= fund.von && anderer.bis <= fund.von + laenge - vorlauf).map(anderer => anderer.teil)).size;
  const beste = funde.reduce((bisher, fund) => inReichweite(fund) > inReichweite(bisher) ? fund : bisher);

  // An Wortgrenzen beginnen und enden.
  let anfang = Math.max(0, beste.von - vorlauf);
  if (anfang > 0) anfang = Math.min(beste.von, anfang + Math.max(0, text.slice(anfang, beste.von).search(/\s/) + 1));
  let ende = Math.min(text.length, Math.max(beste.bis, anfang + laenge));
  if (ende < text.length) {
    const letztesLeerzeichen = text.slice(beste.bis, ende).search(/\s\S*$/);
    if (letztesLeerzeichen >= 0) ende = beste.bis + letztesLeerzeichen;
  }

  const teile = [];
  const hinzufuegen = (von, bis, treffer) => { if (bis > von) teile.push({ text: zeilenVerbinden(text, von, bis), treffer }); };
  let stelle = anfang;
  for (const fund of funde) {
    if (fund.von < stelle || fund.bis > ende) continue;
    hinzufuegen(stelle, fund.von, false);
    hinzufuegen(fund.von, fund.bis, true);
    stelle = fund.bis;
  }
  hinzufuegen(stelle, ende, false);
  if (anfang > 0) teile.unshift({ text: "… ", treffer: false });
  if (ende < text.length) teile.push({ text: " …", treffer: false });
  return teile;
}


/* -------------------------------------------------------------------------
   Dateien zuordnen
   ------------------------------------------------------------------------- */

/* Der Titel aus den Angaben der PDF, wenn er brauchbar ist. Oft steht dort
   nur ein Dateiname oder der Name des Programms. Dann gilt der Dateiname. */
function titelAusPdf(angabe, dateiname) {
  const titel = String(angabe || "").replace(/\s+/g, " ").trim();
  const brauchbar = titel.length >= 10 && titel.includes(" ")
    && !/^(microsoft word|powerpoint|untitled|unbenannt)/i.test(titel) && !/\.(docx?|pdf|tex|indd|dvi|qxd)$/i.test(titel);
  return brauchbar ? titel : dateiname.replace(/\.pdf$/i, "").replace(/_+/g, " ").trim() || "Ohne Titel";
}

/* Welche Quelle passt zu dieser Datei? Verglichen werden Dateiname und erste
   Seite mit Titel, Autor und Jahr. Ohne eindeutigen Favoriten null. */
function quelleVorschlagen(dateiname, ersteSeite, quellen) {
  const name = suchtext(dateiname.replace(/\.pdf$/i, "")), seite = suchtext(ersteSeite);
  const punkte = quelle => {
    const titel = suchtext(quelle.titel), haupttitel = suchtext(String(quelle.titel).split(/[:.–]/)[0]);
    const kommtVor = gesucht => gesucht.trim().length >= 8 && (name.includes(gesucht) || seite.includes(gesucht));
    if (kommtVor(titel)) return 4;
    if (haupttitel.trim().includes(" ") && kommtVor(haupttitel)) return 3;
    const [person] = quelle.autoren || [];
    if (person && quelle.jahr && name.includes(suchtext(person.nachname)) && name.includes(` ${quelle.jahr} `)) return 2;
    const woerter = titel.split(" ").filter(wort => wort.length > KURZES_WORT);
    const treffer = woerter.filter(wort => name.includes(` ${wort} `)).length;
    return treffer >= 2 && treffer / woerter.length >= .6 ? 1 : 0;
  };
  const bewertet = quellen.map(quelle => ({ quelle, punkte: punkte(quelle) }));
  const beste = Math.max(0, ...bewertet.map(eintrag => eintrag.punkte));
  const favoriten = bewertet.filter(eintrag => eintrag.punkte === beste);
  return beste > 0 && favoriten.length === 1 ? favoriten[0].quelle : null;
}

/* 3565158 → "3,4 MB" */
function groesseText(bytes) {
  const mb = bytes / 1024 / 1024;
  return mb >= 1 ? mb.toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
}
