/* =========================================================================
   PDF lesen (#/literatur/datei/<Kennung>/<Seite>/<Suche>)

   Zeigt eine PDF im Tool, auch auf dem iPhone. Über jeder Seite liegt ihr
   Text unsichtbar, deshalb lässt er sich markieren und kopieren, und
   Fundstellen lassen sich hervorheben.

   Gezeichnet werden nur die Seiten in der Nähe des Bildschirms. Weiter
   entfernte geben ihren Speicher wieder frei, sonst stürzt das iPhone bei
   langen Dateien ab.
   ========================================================================= */

"use strict";

const PDF_ZOOMSTUFEN = [.5, .67, .8, 1, 1.25, 1.5, 2, 3];
/* Mehr Bildpunkte je Seite verträgt Safari auf dem iPhone nicht. */
const PDF_HOECHSTE_BILDPUNKTE = 12e6;

/* Räumt die offene PDF auf. app.js ruft das bei jedem Seitenwechsel auf. */
let pdfAufraeumen = null;
function pdfSchliessen() {
  if (pdfAufraeumen) pdfAufraeumen();
  pdfAufraeumen = null;
}

async function pdfZeigen(bereich, kontext) {
  const kennung = kontext.eintrag;
  const [startSeite, startSuche = ""] = kontext.weiteres;
  const zurueck = element("a", { klasse: "textlink zurueck", href: "#/literatur/quellen" }, "‹ Quellen");
  const stand = element("p", { klasse: "leise", role: "status" }, "Lädt …");
  bereich.replaceChildren(zurueck, stand);

  let abgebrochen = false, dokument = null;
  pdfAufraeumen = () => {
    abgebrochen = true;
    if (dokument) dokument.loadingTask.destroy();
  };

  const { data: datei, error: fehler } = await kontext.datenbank.from("ba_quellen_dateien").select(DATEI_SPALTEN).eq("id", kennung).maybeSingle();
  if (abgebrochen) return;
  if (!datei) {
    bereich.replaceChildren(zurueck, element("p", { klasse: "karte " + (fehler ? "fehler" : "leise") }, fehler ? "Laden fehlgeschlagen." : "Diese Datei gibt es nicht mehr."));
    return;
  }

  let inhaltDatei, pdfjs, blaetter;
  const quelleGeladen = kontext.datenbank.from("ba_quellen").select("titel").eq("id", datei.quelle_id).maybeSingle();
  try {
    [inhaltDatei, pdfjs] = await Promise.all([dateiLaden(kontext, kennung), pdfjsLaden()]);
    if (abgebrochen) return;
    dokument = await pdfOeffnen(inhaltDatei);
    // Alle Seitengrößen vorab, damit beim Springen nichts verrutscht.
    blaetter = await Promise.all(Array.from({ length: dokument.numPages }, (_, stelle) => dokument.getPage(stelle + 1)));
  } catch (fehlschlag) {
    if (abgebrochen) return;
    bereich.replaceChildren(zurueck, element("section", { klasse: "karte" },
      element("p", { klasse: "fehler" }, fehlerText(fehlschlag)),
      element("button", { type: "button", beiKlick: () => { pdfSchliessen(); pdfZeigen(bereich, kontext); } }, "Erneut versuchen")));
    return;
  }
  const { data: quelle } = await quelleGeladen;
  if (abgebrochen) {
    dokument.loadingTask.destroy();
    return;
  }


  /* --- Die Seiten ----------------------------------------------------------- */

  const seiten = blaetter.map((blatt, stelle) => {
    const { width, height } = blatt.getViewport({ scale: 1 });
    return {
      nummer: stelle + 1, blatt, breite: width,
      element: element("div", { klasse: "pdfseite", "data-seite": String(stelle + 1), style: `aspect-ratio: ${width} / ${height}` }),
      gezeichnetMit: 0, fertig: Promise.resolve(), stuecke: null, textfelder: null,
    };
  });
  const stapel = element("div", { klasse: "pdfstapel" }, ...seiten.map(seite => seite.element));
  const rahmen = element("div", { klasse: "pdfrahmen" }, stapel);
  const inDerNaehe = new Set();
  let zoom = 1, seitenbreite = 0;

  function zeichnen(seite) {
    if (seite.gezeichnetMit === seitenbreite) return seite.fertig;
    freigeben(seite);
    seite.gezeichnetMit = seitenbreite;
    const { width, height } = seite.element.getBoundingClientRect();
    const masstab = width / seite.breite;
    const schaerfe = Math.min(window.devicePixelRatio || 1, Math.sqrt(PDF_HOECHSTE_BILDPUNKTE / (width * height)));
    const bild = element("canvas", { width: String(Math.round(width * schaerfe)), height: String(Math.round(height * schaerfe)), "aria-hidden": "true" });
    const textebene = element("div", { klasse: "textLayer" });
    seite.element.style.setProperty("--total-scale-factor", masstab);
    seite.zeichnung = seite.blatt.render({ canvas: bild, viewport: seite.blatt.getViewport({ scale: masstab * schaerfe }) });
    const eigene = seite.zeichnung;
    // Wer die Seite gleich wieder verlässt, bricht das Zeichnen ab. Das ist
    // kein Fehler, auch wenn hier noch niemand darauf wartet.
    eigene.promise.catch(() => {});

    seite.fertig = (async () => {
      try {
        const inhalt = await seite.blatt.getTextContent();
        const ebene = new pdfjs.TextLayer({ textContentSource: inhalt, container: textebene, viewport: seite.blatt.getViewport({ scale: masstab }) });
        await ebene.render();
        if (abgebrochen || seite.zeichnung !== eigene) return;
        seite.stuecke = inhalt.items.filter(stueck => stueck.str !== undefined);
        seite.textfelder = ebene.textDivs;
        seite.element.append(textebene);
        markieren(seite);
        await eigene.promise;
        // Zuletzt gezeichnetes Bild erst weg, wenn das neue fertig ist.
        if (seite.zeichnung === eigene) {
          seite.element.querySelectorAll("canvas").forEach(altes => { altes.width = altes.height = 0; altes.remove(); });
          seite.element.prepend(bild);
        }
      } catch (fehlschlag) {
        if (!abgebrochen && seite.zeichnung === eigene && fehlschlag.name !== "RenderingCancelledException") {
          seite.element.replaceChildren(element("p", { klasse: "pdffehler" }, "Seite lässt sich nicht anzeigen."));
        }
      }
    })();
    return seite.fertig;
  }

  function freigeben(seite, ganz = false) {
    if (seite.zeichnung) seite.zeichnung.cancel();
    seite.zeichnung = seite.stuecke = seite.textfelder = null;
    seite.gezeichnetMit = 0;
    seite.element.querySelectorAll(".textLayer").forEach(ebene => ebene.remove());
    if (!ganz) return;
    // Erst die Größe auf 0 gibt in Safari den Speicher frei.
    for (const bild of seite.element.querySelectorAll("canvas")) { bild.width = bild.height = 0; bild.remove(); }
    seite.blatt.cleanup();
  }

  const beobachter = new IntersectionObserver(eintraege => {
    for (const { target, isIntersecting } of eintraege) {
      const seite = seiten[Number(target.dataset.seite) - 1];
      if (isIntersecting) { inDerNaehe.add(seite); zeichnen(seite); }
      else if (inDerNaehe.delete(seite)) freigeben(seite, true);
    }
    // Nach einem weiten Sprung steht erst jetzt fest, welche Seite zu sehen ist.
    seiteAnzeigen();
  }, { rootMargin: "900px 0px" });

  /* Die Seite, die gerade in der oberen Bildschirmhälfte steht. */
  function aktuelleSeite() {
    const linie = window.innerHeight * .45;
    let aktuelle = seiten[0];
    for (const seite of inDerNaehe) {
      if (seite.element.getBoundingClientRect().top <= linie && (seite.nummer > aktuelle.nummer || aktuelle.element.getBoundingClientRect().top > linie)) aktuelle = seite;
    }
    return aktuelle;
  }

  const kopfabstand = () => leiste.getBoundingClientRect().bottom + 12;
  const zurSeite = (seite, anteil = 0) => {
    const { top, height } = seite.element.getBoundingClientRect();
    window.scrollTo(0, window.scrollY + top + height * anteil - kopfabstand());
  };

  /* Neue Größe, aber dieselbe Stelle im Blick. */
  function anordnen() {
    const neueBreite = Math.round(Math.min(rahmen.clientWidth, 900) * zoom);
    if (!rahmen.isConnected || neueBreite <= 0 || neueBreite === seitenbreite) return;
    const seite = aktuelleSeite();
    const { top, height } = seite.element.getBoundingClientRect();
    const anteil = height ? (kopfabstand() - top) / height : 0;
    const schonGezeigt = seitenbreite > 0;
    seitenbreite = neueBreite;
    stapel.style.setProperty("--seitenbreite", seitenbreite + "px");
    if (schonGezeigt && (seite.nummer > 1 || anteil > 0)) zurSeite(seite, anteil);
    rahmen.scrollLeft = (rahmen.scrollWidth - rahmen.clientWidth) / 2;
    for (const nahe of inDerNaehe) zeichnen(nahe);
  }


  /* --- Suche in dieser Datei -------------------------------------------------- */

  // "stelle" ist der letzte Treffer vor oder an der Leseposition. Hervorgehoben
  // ist er erst, wenn die Ansicht dorthin gesprungen ist.
  let suche = null, treffer = [], stelle = -1, angesprungen = false, suchnummer = 0;

  /* Hebt die Fundstellen einer gezeichneten Seite hervor. */
  function markieren(seite) {
    if (!seite.textfelder) return;
    const funde = suche ? fundstellen(seitentext(seite.stuecke), suche) : [];
    const aktiver = angesprungen ? treffer[stelle] : null;
    let beginn = 0;
    seite.stuecke.forEach((stueck, nummer) => {
      const feld = seite.textfelder[nummer], ende = beginn + stueck.str.length;
      const eigene = funde.map((fund, i) => ({ ...fund, i })).filter(fund => fund.von < ende && fund.bis > beginn);
      if (feld && (eigene.length || feld.firstElementChild)) {
        const teile = [];
        let von = 0;
        for (const fund of eigene) {
          const anfang = Math.max(0, fund.von - beginn), schluss = Math.min(stueck.str.length, fund.bis - beginn);
          teile.push(stueck.str.slice(von, anfang), element("mark",
            aktiver && aktiver.seite === seite.nummer && aktiver.nr === fund.i ? { klasse: "aktiv" } : {}, stueck.str.slice(anfang, schluss)));
          von = schluss;
        }
        feld.replaceChildren(...teile, stueck.str.slice(von));
      }
      beginn = ende + (stueck.hasEOL ? 1 : 0);
    });
  }

  /* Springt zum ersten Treffer ab der Seite. Mit "nurHier" nur, wenn er auf
     dieser Seite steht. So bleibt nach dem Neuladen die Stelle zum Lesen. */
  async function suchen(eingabe, abSeite = aktuelleSeite().nummer, nurHier = false) {
    const eigene = ++suchnummer;
    suche = sucheVerstehen(eingabe);
    treffer = [];
    stelle = -1;
    angesprungen = false;
    if (suche) {
      const { data: zeilen, error: suchfehler } = await kontext.datenbank.rpc("ba_quellen_suchen",
        { teile: suche.teile, stelle: suche.stelle, nur_datei: kennung, je_datei: seiten.length });
      if (abgebrochen || eigene !== suchnummer) return;
      if (suchfehler) {
        trefferzahl.textContent = "Fehler";
        return;
      }
      treffer = zeilen
        .sort((erste, zweite) => erste.seite - zweite.seite)
        .flatMap(zeile => fundstellen(zeile.text, suche).map((_, nr) => ({ seite: zeile.seite, nr })));
    }
    for (const seite of inDerNaehe) markieren(seite);
    const davor = treffer.filter(eintrag => eintrag.seite < abSeite).length;
    if (treffer.length && nurHier && (treffer[davor] || {}).seite !== abSeite) {
      stelle = davor - 1;
      trefferzahl.textContent = treffer.length + " Treffer";
      knopfVor.hidden = knopfZurueck.hidden = false;
      return;
    }
    await zumTreffer(davor);
  }

  async function zumTreffer(neueStelle) {
    const anzahl = treffer.length;
    trefferzahl.textContent = suche ? (anzahl ? "" : "0 Treffer") : "";
    for (const knopf of [knopfVor, knopfZurueck]) knopf.hidden = !anzahl;
    if (!anzahl) return;
    stelle = (neueStelle + anzahl) % anzahl;
    angesprungen = true;
    trefferzahl.textContent = `${stelle + 1} / ${anzahl}`;
    const eigeneNummer = suchnummer, eigeneStelle = stelle;
    const seite = seiten[treffer[stelle].seite - 1];
    const { top, bottom } = seite.element.getBoundingClientRect();
    if (bottom < kopfabstand() || top > window.innerHeight) zurSeite(seite);
    await zeichnen(seite);
    if (abgebrochen) return;
    if (eigeneNummer !== suchnummer || eigeneStelle !== stelle) {
      // Überholt: Es geht schon zu einem anderen Treffer. Kam diese Seite nie
      // ins Bild, räumt sie sonst niemand auf.
      const ziel = treffer[stelle];
      if (!inDerNaehe.has(seite) && !(ziel && ziel.seite === seite.nummer)) freigeben(seite, true);
      return;
    }
    for (const nahe of new Set([...inDerNaehe, seite])) markieren(nahe);
    const marke = seite.element.querySelector("mark.aktiv");
    if (marke) marke.scrollIntoView({ block: "center", inline: "nearest" });
  }


  /* --- Die Leiste -------------------------------------------------------------- */

  const seitenfeld = element("input", { type: "text", inputmode: "numeric", "aria-label": "Seite", enterkeyhint: "go" });
  seitenfeld.addEventListener("change", () => {
    const nummer = Math.round(Number(seitenfeld.value));
    if (nummer >= 1) zurSeite(seiten[Math.min(nummer, seiten.length) - 1]);
    seiteAnzeigen(true);
  });
  seitenfeld.addEventListener("keydown", ereignis => { if (ereignis.key === "Enter") seitenfeld.blur(); });

  const symbolKnopf = (zeichen, beschriftung, beiKlick) =>
    element("button", { type: "button", klasse: "symbolknopf", "aria-label": beschriftung, title: beschriftung, beiKlick }, zeichen);
  const zoomen = richtung => {
    const naechste = richtung > 0 ? PDF_ZOOMSTUFEN.find(stufe => stufe > zoom) : PDF_ZOOMSTUFEN.findLast(stufe => stufe < zoom);
    if (naechste) { zoom = naechste; anordnen(); }
  };

  const suchfeld = element("input", { type: "search", "aria-label": "In dieser Datei suchen", enterkeyhint: "search", autocomplete: "off",
    placeholder: datei.textseiten ? "Suchen" : datei.textseiten === 0 ? "Scan ohne Text" : "Text nicht eingelesen" });
  suchfeld.disabled = !datei.textseiten;
  suchfeld.value = datei.textseiten ? startSuche : "";
  kopierteStelleEinfuegen(suchfeld);
  let zeitgeber = null;
  suchfeld.addEventListener("input", () => {
    clearTimeout(zeitgeber);
    zeitgeber = setTimeout(() => { zeitgeber = null; suchen(suchfeld.value); }, 300);
  });
  suchfeld.addEventListener("keydown", ereignis => {
    if (ereignis.key !== "Enter") return;
    ereignis.preventDefault();
    if (zeitgeber) { clearTimeout(zeitgeber); zeitgeber = null; suchen(suchfeld.value); }
    else if (treffer.length) (ereignis.shiftKey ? knopfZurueck : knopfVor).click();
  });
  const trefferzahl = element("span", { klasse: "leise klein trefferzahl", role: "status" });
  const knopfZurueck = symbolKnopf("↑", "Voriger Treffer", () => zumTreffer(angesprungen ? stelle - 1 : stelle));
  const knopfVor = symbolKnopf("↓", "Nächster Treffer", () => zumTreffer(stelle + 1));
  knopfZurueck.hidden = knopfVor.hidden = true;

  const leiste = element("div", { klasse: "pdfleiste" },
    // Bleibt beim Scrollen erreichbar.
    element("span", { klasse: "pdfseitenwahl" },
      element("a", { klasse: "symbolknopf pdfzurueck", href: "#/literatur/quellen", "aria-label": "Zurück zu den Quellen" }, "‹"),
      seitenfeld, element("span", { klasse: "leise" }, "/ " + seiten.length)),
    element("span", { klasse: "pdfzoom" }, symbolKnopf("−", "Kleiner", () => zoomen(-1)), symbolKnopf("+", "Größer", () => zoomen(1))),
    element("span", { klasse: "pdfsuche" }, suchfeld, trefferzahl, knopfZurueck, knopfVor));

  /* Zeigt die Seitenzahl und merkt sie sich in der Adresse, damit nach dem
     Neuladen dieselbe Stelle erscheint. */
  let angezeigt = 0;
  function seiteAnzeigen(erzwingen) {
    const { nummer } = aktuelleSeite();
    if ((nummer === angezeigt && !erzwingen) || (document.activeElement === seitenfeld && !erzwingen)) return;
    angezeigt = nummer;
    seitenfeld.value = String(nummer);
    // Steht schon eine andere Seite in der Adresse, gehört sie der.
    if (!window.location.hash.startsWith(dateiAdresse(kennung))) return;
    history.replaceState(null, "", dateiAdresse(kennung, nummer, suchfeld.value.trim()));
  }


  /* --- Alles zusammen ------------------------------------------------------------ */

  // data-eingabe-offen: Beim Lesen lädt die App die Seite nicht von selbst neu.
  bereich.replaceChildren(
    element("div", { klasse: "pdfkopf" }, element("p", { klasse: "pdftitel" }, quelle ? quelle.titel : datei.name),
      element("button", { type: "button", klasse: "zweitrangig klein-knopf", beiKlick: () => dateiHerunterladen(datei.name, inhaltDatei, "application/pdf") }, "Herunterladen")),
    element("div", { klasse: "pdfansicht", "data-eingabe-offen": "" }, leiste, rahmen));

  let geplant = false;
  const beimScrollen = () => {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => { geplant = false; if (!abgebrochen) seiteAnzeigen(); });
  };
  // Strg+F sucht in der ganzen Datei. Der Browser fände nur die Seiten, die
  // gerade gezeichnet sind.
  const beiTaste = ereignis => {
    if ((ereignis.ctrlKey || ereignis.metaKey) && ereignis.key.toLowerCase() === "f" && !suchfeld.disabled && document.activeElement !== suchfeld) {
      ereignis.preventDefault();
      suchfeld.select();
    }
  };
  const groessenwaechter = new ResizeObserver(anordnen);
  pdfAufraeumen = () => {
    abgebrochen = true;
    clearTimeout(zeitgeber);
    beobachter.disconnect();
    groessenwaechter.disconnect();
    window.removeEventListener("scroll", beimScrollen);
    document.removeEventListener("keydown", beiTaste);
    for (const seite of inDerNaehe) freigeben(seite, true);
    dokument.loadingTask.destroy();
  };
  window.addEventListener("scroll", beimScrollen, { passive: true });
  document.addEventListener("keydown", beiTaste);

  anordnen();
  groessenwaechter.observe(rahmen);
  for (const seite of seiten) beobachter.observe(seite.element);

  const erste = seiten[Math.min(Math.max(1, Math.round(Number(startSeite)) || 1), seiten.length) - 1];
  if (erste.nummer > 1) zurSeite(erste);
  angezeigt = erste.nummer;
  seitenfeld.value = String(erste.nummer);
  if (suchfeld.value) suchen(suchfeld.value, erste.nummer, !!startSeite);

  // Eine PDF, die Claude hinzugefügt hat, wird beim ersten Öffnen eingelesen.
  if (datei.textseiten === null) {
    suchfeld.placeholder = "Wird eingelesen …";
    try {
      await dateiTexteSpeichern(kontext, datei, await pdfTexteLesen(dokument));
    } catch { /* Bleibt offen und geht über "Einlesen" bei den Quellen. */ }
    if (abgebrochen) return;
    suchfeld.disabled = !datei.textseiten;
    suchfeld.placeholder = datei.textseiten ? "Suchen" : datei.textseiten === 0 ? "Scan ohne Text" : "Text nicht eingelesen";
  }
}
