// Oberfläche: baut die Ansichten Lernen, Prüfung und Themen auf.
{
  const ansicht = document.getElementById("ansicht");
  const leiste = document.getElementById("leiste");
  const RUNDE = "transferpruefung-runde";
  const NOTEN = ["Unklar", "Teils", "Sicher"];
  // Eine Karte dauert mit lautem Antworten und Nachlesen gut eine Minute.
  const LAENGEN = [
    { name: "Kurz", karten: 8, minuten: 10 },
    { name: "Mittel", karten: 15, minuten: 20 },
    { name: "Lang", karten: 30, minuten: 40 }
  ];
  const TESTFRAGEN = 10;
  const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)");

  let bereich = "lernen";
  let teil = "tourismus";
  let runde = null;       // laufende Übungsrunde
  let simulation = null;  // laufende Prüfungssimulation
  let taktgeber = null;

  // ---------- Kleine Helfer ----------
  // Baut ein HTML-Element. Texte landen immer als Text im Element, nie als HTML.
  function bau(name, angaben, ...kinder) {
    const element = document.createElement(name);
    for (const [schluessel, wert] of Object.entries(angaben || {})) {
      if (wert === null || wert === undefined || wert === false) continue;
      if (schluessel === "klick") element.addEventListener("click", wert);
      else if (schluessel === "klasse") element.className = wert;
      else element.setAttribute(schluessel, wert === true ? "" : wert);
    }
    element.append(...kinder.flat().filter(function (k) { return k !== null && k !== undefined && k !== false; }));
    return element;
  }

  function zeichen(pfad) {
    const halter = bau("span");
    halter.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + pfad + '"/></svg>';
    return halter.firstChild;
  }
  const KREUZ = "M6 6l12 12M18 6L6 18";
  const ZURUECK = "M9 14L4 9l5-5M4 9h10a5 5 0 0 1 0 10h-3";
  const PFEIL = "M15 5l-7 7 7 7";
  const HAKEN = "M5 12.5l4.5 4.5L19 7.5";
  const DREHEN = "M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5";

  function zeige(...kinder) {
    ansicht.replaceChildren(...kinder.flat().filter(Boolean));
    window.scrollTo(0, 0);
  }

  function themenVon(teilId) { return window.THEMEN.filter(function (t) { return t.teil === teilId; }); }
  function kartenVon(themaId) { return window.FRAGEN.filter(function (k) { return k.thema === themaId; }); }
  function kartenImTeil(teilId) {
    const kennungen = new Set(themenVon(teilId).map(function (t) { return t.id; }));
    return window.FRAGEN.filter(function (k) { return kennungen.has(k.thema); });
  }
  function themaZu(karte) { return window.THEMEN.find(function (t) { return t.id === karte.thema; }); }
  // Jede prüfende Person hat eine Nummer, zu der in stil.css eine Kartenfarbe gehört.
  function farbe(person) { return [...new Set(window.THEMEN.map(function (t) { return t.person; }))].indexOf(person) + 1; }
  function karteZu(id) { return window.FRAGEN.find(function (k) { return k.id === id; }); }
  function stufeName(wert) { return wert >= 0.7 ? "gut" : wert >= 0.35 ? "mittel" : "schwach"; }

  function balken(wert, einfarbig) {
    const fuellung = bau("i", { klasse: einfarbig ? null : stufeName(wert) });
    fuellung.style.width = Math.round(wert * 100) + "%";
    return bau("div", { klasse: "balken", role: "progressbar", "aria-label": "Fortschritt", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": Math.round(wert * 100) }, fuellung);
  }

  function teilwahl() {
    return bau("div", { klasse: "wahl", role: "group", "aria-label": "Prüfungsteil" }, window.TEILE.map(function (t) {
      return bau("button", { type: "button", "aria-pressed": String(t.id === teil), klick: function () { teil = t.id; zeichne(); } }, t.name);
    }));
  }

  // ---------- Bereich Lernen ----------
  function zeichneLernen() {
    const karten = kartenImTeil(teil);
    const zumAnkreuzen = karten.filter(function (k) { return k.richtig; });
    const themen = themenVon(teil);
    const offen = Lernstand.kern(karten).some(function (k) { return !Lernstand.fertig(k.thema); });

    zeige(
      teilwahl(),
      horizont(Lernstand.tageBisPruefung(), Lernstand.fortschritt(karten)),
      bau("section", {}, bau("h2", {}, "Karteikarten"),
        bau("div", { klasse: "reihe" }, LAENGEN.map(function (laenge, i) {
          return bau("button", { type: "button", klasse: i === 1 ? "laenge haupt" : "laenge", disabled: !offen,
            klick: function () { starteRunde(Lernstand.waehle(karten, laenge.karten)); } },
            bau("strong", {}, laenge.name), bau("span", {}, laenge.karten + " Karten"), bau("span", {}, "ca. " + laenge.minuten + " Min"));
        })),
        offen ? null : bau("p", { klasse: "leise" }, "Alles abgehakt. Im Schnelltest kommen die Themen weiter dran.")),
      bau("button", { type: "button", klasse: "breit", disabled: !zumAnkreuzen.length,
        klick: function () { starteRunde(Lernstand.waehle(zumAnkreuzen, TESTFRAGEN, "test"), "test"); } },
        bau("strong", {}, "Schnelltest"), bau("span", {}, TESTFRAGEN + " Fragen zum Ankreuzen")),
      bau("section", {},
        bau("div", { klasse: "kopfzeile" }, bau("h2", {}, "Infozettel"), bau("span", { klasse: "leise" }, themen.filter(function (t) { return Lernstand.fertig(t.id); }).length + " von " + themen.length + " verstanden")),
        bau("div", { klasse: "liste" }, themen.map(zettelzeile)))
    );
  }

  // Bild auf der Startseite: Je mehr sitzt, desto höher steht die Sonne über dem Meer.
  function horizont(tage, wert) {
    const prozent = Math.round(wert * 100);
    const tag = new Date(window.PRUEFUNG.datum + "T12:00").toLocaleDateString("de-DE", { day: "numeric", month: "long" });
    const welle = " q42.5 -14 85 0" + " t85 0".repeat(11) + " V320 H-170 Z";
    const halter = bau("div", { klasse: "horizont", role: "img", "aria-label": "Noch " + tage + " Tage bis zur Prüfung, " + prozent + " Prozent sicher" });
    halter.innerHTML = '<svg viewBox="0 0 680 300" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">' +
      '<circle class="schein" cx="520" cy="' + (196 - wert * 116) + '" r="78"/><circle class="sonne" cx="520" cy="' + (196 - wert * 116) + '" r="48"/>' +
      '<path class="welle hinten" d="M-170 206' + welle + '"/><path class="welle vorn" d="M-170 236' + welle + '"/></svg>';
    halter.append(
      bau("div", { klasse: "tage" }, bau("strong", {}, String(tage)), bau("span", {}, tage === 1 ? "Tag" : "Tage")),
      bau("div", { klasse: "meer" }, bau("span", {}, tag + ", " + window.PRUEFUNG.uhrzeit), bau("span", {}, prozent + " % sicher")));
    return halter;
  }

  // Zeile auf der Startseite: links der Haken, rechts der Name, der den Infozettel öffnet.
  function zettelzeile(thema) {
    const fertig = Lernstand.fertig(thema.id);
    const geuebt = kartenVon(thema.id).some(function (k) { return Lernstand.eintrag(k.id); });
    const zusatz = fertig ? null : !Lernstand.kern(kartenVon(thema.id)).length ? "nur kurz" : geuebt && Lernstand.schwaeche(thema.id) > 0.5 ? "kommt öfter" : null;
    return bau("div", { klasse: "zettelzeile", "data-farbe": farbe(thema.person) },
      bau("button", { type: "button", klasse: "haken", "data-haken": thema.id, "aria-pressed": String(fertig), "aria-label": thema.name + " verstanden", klick: function () {
        Lernstand.hakeAb(thema.id, !fertig);
        zeichneAnOrt();
      } }, zeichen(HAKEN)),
      bau("button", { type: "button", klasse: "zeile", klick: function () { zeichneThema(thema); } }, bau("span", {}, thema.name), zusatz ? bau("span", { klasse: "leise" }, zusatz) : null));
  }

  function themenzeile(thema) {
    const karten = kartenVon(thema.id);
    return bau("button", { type: "button", klasse: "zeile", "data-farbe": farbe(thema.person), disabled: !karten.length, klick: function () { zeichneThema(thema); } },
      bau("span", {}, thema.name), balken(Lernstand.fortschritt(karten), true));
  }

  // ---------- Übungsrunde ----------
  // art "karten": umdrehen und selbst bewerten. art "test": nur ankreuzen.
  function starteRunde(karten, art) {
    if (!karten.length) return;
    runde = { art: art || "karten", reihe: karten.map(function (k) { return { id: k.id, kreuz: art === "test" }; }), gesamt: karten.length, erledigt: [], erste: {}, letzte: null };
    naechsteFrage();
  }

  function merkeRunde() {
    try {
      if (runde && runde.reihe.length) localStorage.setItem(RUNDE, JSON.stringify({ tag: new Date().toDateString(), runde: runde }));
      else localStorage.removeItem(RUNDE);
    } catch (fehler) { /* Ohne Speicher startet nach dem Neuladen einfach eine neue Runde. */ }
  }

  function holeRunde() {
    try {
      const alt = JSON.parse(localStorage.getItem(RUNDE));
      if (alt && alt.tag === new Date().toDateString() && alt.runde.reihe.every(function (r) { return karteZu(r.id); })) return Object.assign({ art: "karten", erste: {} }, alt.runde);
    } catch (fehler) { /* siehe oben */ }
    return null;
  }

  function kopf() {
    const fertig = runde.erledigt.length;
    return bau("div", { klasse: "oben" },
      bau("button", { type: "button", "aria-label": "Beenden", klick: beende }, zeichen(KREUZ)),
      bau("div", { klasse: "stand" }, balken(fertig / runde.gesamt, true), bau("span", {}, fertig + " von " + runde.gesamt)),
      runde.letzte ? bau("button", { type: "button", "aria-label": "Letzte Bewertung zurücknehmen", klick: nimmZurueck }, zeichen(ZURUECK)) : bau("span"));
  }

  function beende() {
    clearInterval(taktgeber);
    runde = null; simulation = null;
    merkeRunde();
    zeichne();
  }

  function naechsteFrage() {
    merkeRunde();
    document.body.classList.add("konzentriert");
    if (!runde.reihe.length) return zeichneEnde();
    const platz = runde.reihe[0];
    const karte = karteZu(platz.id);
    if (platz.kreuz && karte.richtig) zeichneAnkreuzen(karte); else zeichneKarteikarte(karte);
  }

  // Vorderseite einer Karteikarte in der Farbe der prüfenden Person.
  function vorderseite(karte, text, unten) {
    return bau("div", { klasse: "seite vorn" },
      bau("div", { klasse: "schild" }, bau("span", {}, themaZu(karte).name), bau("span", {}, themaZu(karte).person)),
      bau("h1", { klasse: "frage" }, text),
      bau("div", { klasse: "ecke" }, unten || ""));
  }

  // Wartet auf das Ende einer Bewegung, aber nie länger als nötig. Im Hintergrund hält der Browser
  // Bewegungen an, ohne die Zeitgrenze bliebe die Karte dann hängen.
  function bewege(element, bilder, angaben) {
    if (ruhig.matches) return Promise.resolve();
    const bewegung = element.animate(bilder, angaben);
    const grenze = new Promise(function (fertig) { setTimeout(fertig, angaben.duration + 80); });
    return Promise.race([bewegung.finished.catch(function () {}), grenze]).then(function () { if (!angaben.fill) bewegung.cancel(); });
  }

  function zeichneKarteikarte(karte) {
    const blatt = bau("div", { klasse: "blatt" });
    const stapel = bau("div", { klasse: "stapel", "data-farbe": farbe(themaZu(karte).person), "data-rest": String(Math.min(2, runde.reihe.length - 1)) }, blatt);
    const fuss = bau("div", { klasse: "fuss" });
    let hinten = false;
    let gesehen = false;
    let beschaeftigt = false;

    function fuelle() {
      blatt.replaceChildren(hinten
        ? bau("div", { klasse: "seite hinten" }, bau("h1", { klasse: "frage klein" }, karte.frage), antwortteile(karte))
        : vorderseite(karte, karte.frage, zeichen(DREHEN)));
      fuss.replaceChildren(gesehen
        ? bau("div", { klasse: "reihe" }, NOTEN.map(function (name, note) {
            return bau("button", { type: "button", klasse: "note n" + note, "data-taste": String(note + 1), klick: function () { wirfWeg(note); } }, name);
          }))
        : bau("button", { type: "button", klasse: "haupt", "data-taste": "leer", klick: drehe }, "Umdrehen"));
    }

    // Die Karte dreht sich halb weg, wird neu beschriftet und dreht sich dann ganz herum.
    async function drehe() {
      if (beschaeftigt) return;
      beschaeftigt = true;
      const kippe = function (von, nach, art) {
        return bewege(blatt, [{ transform: "rotateY(" + von + "deg)" }, { transform: "rotateY(" + nach + "deg)" }], { duration: 170, easing: art });
      };
      await kippe(0, 90, "ease-in");
      hinten = !hinten;
      gesehen = true;
      fuelle();
      await kippe(-90, 0, "ease-out");
      beschaeftigt = false;
    }

    // Die Karte fliegt nach links (unklar), nach oben (teils) oder nach rechts (sicher) vom Stapel.
    async function wirfWeg(note) {
      if (beschaeftigt) return;
      beschaeftigt = true;
      const ziel = ["translate(-120%, 4%) rotate(-10deg)", "translate(0, -110%)", "translate(120%, 4%) rotate(10deg)"][note];
      await bewege(blatt, [{ transform: blatt.style.transform || "none", opacity: 1 }, { transform: ziel, opacity: 0 }], { duration: 220, easing: "ease-in", fill: "forwards" });
      // Wurde die Runde währenddessen beendet, zählt die Bewertung nicht mehr.
      if (blatt.isConnected && runde) bewerte(karte, note, false);
    }

    wischen(blatt, { darf: function () { return gesehen && !beschaeftigt; }, tippen: drehe, wirf: wirfWeg });
    fuelle();
    document.body.classList.add("kartenmodus");
    zeige(kopf(), stapel, fuss);
  }

  // Tippen dreht die Karte um. Nach dem Umdrehen bewertet Wischen: links unklar, rechts sicher.
  function wischen(blatt, wenn) {
    let start = null;
    blatt.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest("a")) return;
      start = { x: e.clientX, y: e.clientY, weg: 0, gezogen: false };
    });
    blatt.addEventListener("pointermove", function (e) {
      if (!start) return;
      start.weg = e.clientX - start.x;
      if (Math.abs(start.weg) > 8 || Math.abs(e.clientY - start.y) > 8) start.gezogen = true;
      if (!wenn.darf() || Math.abs(start.weg) < 9) return;
      if (!blatt.hasPointerCapture(e.pointerId)) blatt.setPointerCapture(e.pointerId);
      blatt.style.transform = "translateX(" + start.weg + "px) rotate(" + start.weg / 28 + "deg)";
      blatt.dataset.richtung = start.weg < -90 ? "links" : start.weg > 90 ? "rechts" : "";
    });
    function lass(e) {
      if (!start) return;
      const s = start;
      start = null;
      const richtung = blatt.dataset.richtung;
      blatt.dataset.richtung = "";
      if (e.type === "pointerup" && !s.gezogen) return wenn.tippen();
      if (e.type === "pointerup" && richtung && wenn.darf()) return wenn.wirf(richtung === "links" ? 0 : 2);
      blatt.style.transform = "";
    }
    blatt.addEventListener("pointerup", lass);
    blatt.addEventListener("pointercancel", lass);
  }

  function zeichneAnkreuzen(karte) {
    const moeglich = Lernstand.mische([karte.richtig, ...karte.falsch]);
    const fuss = bau("div", { klasse: "fuss" });
    const mehr = bau("div", { klasse: "karte" });
    const knoepfe = moeglich.map(function (text, i) {
      return bau("button", { type: "button", "data-taste": String(i + 1), klick: function () { pruefe(text); } }, text);
    });

    function pruefe(gewaehlt) {
      const stimmt = gewaehlt === karte.richtig;
      knoepfe.forEach(function (knopf) {
        knopf.disabled = true;
        if (knopf.textContent === karte.richtig) knopf.className = "richtig";
        else knopf.className = knopf.textContent === gewaehlt ? "falsch" : "rest";
      });
      if (karte.frageKreuz) mehr.append(bau("h2", {}, karte.frage));
      mehr.append(antwortteile(karte));
      fuss.append(bau("button", { type: "button", klasse: "haupt", "data-taste": "leer", klick: function () { bewerte(karte, stimmt ? 1 : 0, true); } }, "Weiter"));
    }

    document.body.classList.remove("kartenmodus");
    zeige(
      kopf(),
      bau("div", { klasse: "karte", "data-farbe": farbe(themaZu(karte).person) }, bau("p", { klasse: "marke" }, themaZu(karte).name), bau("h1", { klasse: "frage klein" }, karte.frageKreuz || karte.frage), bau("div", { klasse: "antworten" }, knoepfe), mehr),
      fuss
    );
  }

  // Musterantwort mit Nachfrage, Hinweis, Grund der Prognose und Quelle.
  function antwortteile(karte) {
    const prognose = window.PROGNOSE[karte.id];
    const teile = document.createDocumentFragment();
    teile.append(bau("ul", { klasse: "punkte" }, karte.antwort.map(function (punkt) { return bau("li", {}, punkt); })));
    if (karte.nach) teile.append(bau("div", { klasse: "kasten" }, bau("p", {}, bau("strong", {}, karte.nach[0])), bau("p", {}, karte.nach[1])));
    if (karte.notiz) teile.append(bau("p", { klasse: "leise" }, karte.notiz));
    if (prognose && prognose.chance === 3) teile.append(bau("p", { klasse: "leise" }, "Sehr wahrscheinlich: " + prognose.grund));
    if (karte.quelle) teile.append(bau("p", { klasse: "leise" }, bau("a", { href: karte.quelle[1], target: "_blank", rel: "noopener" }, karte.quelle[0])));
    return teile;
  }

  function bewerte(karte, note, nurErkannt) {
    const vorher = JSON.parse(JSON.stringify({ reihe: runde.reihe, erledigt: runde.erledigt, erste: runde.erste }));
    const platz = runde.reihe.shift();
    const alt = Lernstand.bewerte(karte, note, nurErkannt);
    const test = runde.art === "test";
    runde.letzte = { id: karte.id, alt: alt, vorher: vorher };
    // Für die Auswertung zählt der erste Versuch.
    if (!(karte.id in runde.erste)) runde.erste[karte.id] = nurErkannt && note ? 2 : note;

    if (note === 0) {
      // Unklare Karten kommen nach wenigen anderen wieder, erst zum Ankreuzen, dann wieder als Karte.
      runde.reihe.splice(Math.min(4, runde.reihe.length), 0, { id: karte.id, kreuz: test || !platz.kreuz });
    } else if (nurErkannt && !test && Lernstand.chance(karte) === 3) {
      // Sehr wahrscheinliche Fragen muss man noch in derselben Runde frei beantworten.
      runde.reihe.splice(Math.min(5, runde.reihe.length), 0, { id: karte.id, kreuz: false });
    } else {
      runde.erledigt.push({ id: karte.id, note: note });
    }
    naechsteFrage();
  }

  function nimmZurueck() {
    const letzte = runde.letzte;
    Lernstand.stelleWiederHer(letzte.id, letzte.alt);
    Object.assign(runde, letzte.vorher, { letzte: null });
    naechsteFrage();
  }

  function zeichneEnde() {
    const noten = Object.values(runde.erste);
    const wackelig = Object.keys(runde.erste).filter(function (id) { return runde.erste[id] < 2; }).map(karteZu);
    const themen = [...new Set(runde.erledigt.map(function (e) { return karteZu(e.id).thema; }))]
      .map(function (id) { return window.THEMEN.find(function (t) { return t.id === id; }); })
      .sort(function (a, b) { return Lernstand.schwaeche(b.id) - Lernstand.schwaeche(a.id); });
    const art = runde.art;
    document.body.classList.remove("kartenmodus");
    zeige(
      bau("h1", {}, "Geschafft"),
      bau("div", { klasse: "reihe" }, [2, 1, 0].filter(function (n) { return art !== "test" || n !== 1; }).map(function (n) {
        return bau("div", { klasse: "zahl n" + n }, bau("strong", {}, String(noten.filter(function (x) { return x === n; }).length)), bau("span", {}, art === "test" ? (n ? "Richtig" : "Falsch") : NOTEN[n]));
      })),
      bau("div", { klasse: "liste" }, themen.map(function (t) {
        return bau("div", { klasse: "zeile", "data-farbe": farbe(t.person) }, bau("span", {}, t.name), balken(Lernstand.fortschritt(kartenVon(t.id)), true));
      })),
      bau("div", { klasse: "fuss" },
        bau("button", { type: "button", klasse: "haupt", "data-taste": "leer", klick: beende }, "Fertig"),
        wackelig.length ? bau("button", { type: "button", klick: function () { starteRunde(wackelig); } }, wackelig.length === 1 ? "1 wackelige Karte wiederholen" : wackelig.length + " wackelige Karten wiederholen") : null)
    );
  }

  // ---------- Bereich Prüfung ----------
  function zeichnePruefung() {
    const personen = [...new Set(themenVon(teil).map(function (t) { return t.person; }))];
    const leer = !kartenImTeil(teil).length;
    zeige(
      teilwahl(),
      bau("div", { klasse: "uhrkarte" }, zifferblatt(), bau("div", {}, bau("strong", {}, "10 Minuten"), bau("span", {}, "Fragen und Nachfragen, Antworten am Ende"))),
      bau("div", { klasse: "reihe" }, personen.map(function (person) {
        return bau("button", { type: "button", klasse: "person", "data-farbe": farbe(person), disabled: leer, klick: function () { starteSimulation(person); } },
          bau("strong", {}, person), bau("span", {}, themenVon(teil).filter(function (t) { return t.person === person; }).length + " Themen"));
      })),
      personen.length > 1 ? bau("button", { type: "button", klasse: "haupt", disabled: leer, klick: function () { starteSimulation(null); } }, "Beide im Wechsel") : null
    );
  }

  // Zifferblatt mit zwölf Strichen, das Stück bis zur Zehn-Minuten-Marke ist gefüllt.
  function zifferblatt() {
    const halter = bau("div");
    let striche = "";
    for (let i = 0; i < 12; i++) striche += '<path d="M50 7v' + (i % 3 ? 5 : 9) + '" transform="rotate(' + i * 30 + ' 50 50)"/>';
    halter.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><path class="stueck" d="M50 50V12A38 38 0 0 1 82.9 31Z"/><g>' + striche + '</g><circle cx="50" cy="50" r="3.5"/></svg>';
    return halter.firstChild;
  }

  function starteSimulation(person) {
    const karten = kartenImTeil(teil).filter(function (k) { return Lernstand.chance(k) >= 2 && (!person || themaZu(k).person === person); });
    let fragen;
    if (person) fragen = Lernstand.waehle(karten, 12, "test");
    else {
      // Wie in der echten Prüfung wechseln sich die beiden Prüfenden blockweise ab.
      const gruppen = [...new Set(karten.map(function (k) { return themaZu(k).person; }))].map(function (p) {
        return Lernstand.waehle(karten.filter(function (k) { return themaZu(k).person === p; }), 7, "test");
      });
      fragen = [];
      for (let i = 0; i < 7; i += 2) gruppen.forEach(function (g) { fragen.push(...g.slice(i, i + 2)); });
    }
    simulation = { fragen: fragen, stelle: 0, nachfrage: false, gestellt: [], ende: Date.now() + 10 * 60 * 1000 };
    document.body.classList.add("konzentriert", "kartenmodus");
    zeichneSimulation();
    clearInterval(taktgeber);
    taktgeber = setInterval(aktualisiereUhr, 500);
  }

  function aktualisiereUhr() {
    if (!simulation) return clearInterval(taktgeber);
    const rest = Math.max(0, Math.ceil((simulation.ende - Date.now()) / 1000));
    const uhr = document.getElementById("uhr");
    if (uhr) {
      uhr.textContent = Math.floor(rest / 60) + ":" + String(rest % 60).padStart(2, "0");
      uhr.classList.toggle("knapp", rest <= 60);
    }
    if (rest === 0) beendeSimulation();
  }

  function zeichneSimulation() {
    const karte = simulation.fragen[simulation.stelle];
    if (!karte) return beendeSimulation();
    if (!simulation.gestellt.includes(karte)) simulation.gestellt.push(karte);
    zeige(
      bau("div", { klasse: "oben" }, bau("button", { type: "button", "aria-label": "Abbrechen", klick: beende }, zeichen(KREUZ)), bau("div", { klasse: "uhr", id: "uhr", role: "timer" }), bau("span")),
      bau("div", { klasse: "stapel", "data-farbe": farbe(themaZu(karte).person), "data-rest": "2" }, bau("div", { klasse: "blatt" }, vorderseite(karte, simulation.nachfrage ? karte.nach[0] : karte.frage, simulation.nachfrage ? "Nachfrage" : ""))),
      bau("div", { klasse: "fuss" }, bau("div", { klasse: "reihe" },
        bau("button", { type: "button", klick: beendeSimulation }, "Auswerten"),
        bau("button", { type: "button", klasse: "haupt", "data-taste": "leer", klick: weiterInSimulation }, "Weiter")))
    );
    aktualisiereUhr();
  }

  function weiterInSimulation() {
    const karte = simulation.fragen[simulation.stelle];
    if (karte.nach && !simulation.nachfrage) simulation.nachfrage = true;
    else { simulation.nachfrage = false; simulation.stelle++; }
    zeichneSimulation();
  }

  function beendeSimulation() {
    clearInterval(taktgeber);
    const gestellt = simulation.gestellt;
    const urspruenglich = new Map(gestellt.map(function (k) { return [k.id, Lernstand.eintrag(k.id)]; }));
    simulation = null;
    document.body.classList.remove("kartenmodus");
    zeige(
      bau("h1", {}, "Wie lief es?"),
      bau("div", {}, gestellt.map(function (karte, i) {
        const punkt = bau("i");
        const knoepfe = NOTEN.map(function (name, note) {
          return bau("button", { type: "button", klasse: "note n" + note, "aria-pressed": "false", klick: function () {
            // Wer sich umentscheidet, wird vom alten Stand aus neu bewertet und nicht doppelt gezählt.
            Lernstand.stelleWiederHer(karte.id, urspruenglich.get(karte.id));
            Lernstand.bewerte(karte, note, false);
            knoepfe.forEach(function (k, j) { k.setAttribute("aria-pressed", String(j === note)); });
            punkt.className = ["schwach", "mittel", "gut"][note];
          } }, name);
        });
        return bau("details", { open: i === 0 }, bau("summary", {}, bau("span", {}, karte.frage), punkt), bau("div", {}, antwortteile(karte), bau("div", { klasse: "reihe" }, knoepfe)));
      })),
      bau("div", { klasse: "fuss" }, bau("button", { type: "button", klasse: "haupt", klick: beende }, "Fertig"))
    );
  }

  // ---------- Bereich Themen ----------
  function zeichneThemen() {
    const ergebnis = bau("div", { klasse: "karte" });
    const suche = bau("input", { type: "search", id: "suche", placeholder: "Suchen", "aria-label": "Fragen durchsuchen", autocomplete: "off" });

    function fuelle() {
      const wort = suche.value.trim().toLowerCase();
      if (wort.length > 1) {
        const treffer = kartenImTeil(teil).filter(function (k) { return [k.frage, k.frageKreuz, ...k.antwort].join(" ").toLowerCase().includes(wort); });
        ergebnis.replaceChildren(treffer.length ? nachlesen(treffer) : bau("p", { klasse: "leise" }, "Nichts gefunden"));
        return;
      }
      const personen = [...new Set(themenVon(teil).map(function (t) { return t.person; }))];
      ergebnis.replaceChildren(
        ...personen.map(function (person) {
          return bau("section", { "data-farbe": farbe(person) }, bau("h2", { klasse: "name" }, person), bau("div", { klasse: "liste" }, themenVon(teil).filter(function (t) { return t.person === person; }).map(themenzeile)));
        }),
        bau("div", {},
          bau("p", { klasse: "leise" }, Lernstand.speicherort() === "ueberall" ? "Lernstand auf allen Geräten gespeichert" : "Lernstand nur auf diesem Gerät gespeichert"),
          bau("button", { type: "button", klasse: "schlicht", klick: function () { document.getElementById("dialog-neu").showModal(); } }, "Lernstand löschen"),
          window.Konto ? bau("button", { type: "button", klasse: "schlicht", klick: window.Konto.abmelden }, "Abmelden") : null)
      );
    }
    suche.addEventListener("input", fuelle);
    fuelle();
    zeige(teilwahl(), suche, ergebnis);
  }

  function nachlesen(karten) {
    const sortiert = karten.slice().sort(function (a, b) { return Lernstand.chance(b) - Lernstand.chance(a); });
    return bau("div", {}, sortiert.map(function (karte) {
      const eintrag = Lernstand.eintrag(karte.id);
      const punkt = bau("i", { klasse: eintrag ? ["schwach", "mittel", "gut"][eintrag.note] : null });
      return bau("details", {}, bau("summary", {}, bau("span", {}, karte.frage), punkt), bau("div", {}, antwortteile(karte)));
    }));
  }

  // Infozettel eines Themas, darunter die Karten zum Nachlesen.
  function zeichneThema(thema) {
    const karten = kartenVon(thema.id);
    const kern = Lernstand.kern(karten);
    const rand = karten.filter(function (k) { return !kern.includes(k); });
    const zettel = window.ZETTEL[thema.id];
    const hoehe = window.scrollY;
    const haken = bau("button", { type: "button", klasse: "verstanden", "aria-pressed": String(Lernstand.fertig(thema.id)), klick: function () {
      Lernstand.hakeAb(thema.id, !Lernstand.fertig(thema.id));
      haken.setAttribute("aria-pressed", String(Lernstand.fertig(thema.id)));
    } }, zeichen(HAKEN), "Verstanden");
    document.body.classList.add("konzentriert");
    zeige(
      bau("div", { klasse: "oben" }, bau("button", { type: "button", "aria-label": "Zurück", klick: function () { zeichne(); window.scrollTo(0, hoehe); } }, zeichen(PFEIL))),
      bau("div", { klasse: "titel", "data-farbe": farbe(thema.person) }, bau("span", {}, thema.person), bau("h1", {}, thema.name), zettel ? bau("p", {}, zettel.kern) : null),
      zettel ? bau("dl", { klasse: "zettel", "data-farbe": farbe(thema.person) }, zettel.punkte.map(function (p) { return bau("div", {}, bau("dt", {}, p[0]), bau("dd", {}, p[1])); })) : null,
      kern.length ? bau("section", {}, bau("h2", {}, "Wichtige Karten"), nachlesen(kern)) : null,
      rand.length ? bau("section", {}, bau("h2", {}, "Nur kurz"), nachlesen(rand)) : null,
      bau("div", { klasse: "fuss" }, bau("div", { klasse: "reihe" }, haken,
        bau("button", { type: "button", klasse: "haupt", klick: function () { starteRunde(Lernstand.waehle(kern.length ? kern : karten, karten.length, "thema")); } }, "Karten lernen")))
    );
  }

  // ---------- Steuerung ----------
  function zeichne() {
    document.body.classList.remove("konzentriert", "kartenmodus");
    leiste.querySelectorAll("button").forEach(function (knopf) {
      if (knopf.dataset.ziel === bereich) knopf.setAttribute("aria-current", "page"); else knopf.removeAttribute("aria-current");
    });
    ({ lernen: zeichneLernen, pruefung: zeichnePruefung, themen: zeichneThemen })[bereich]();
  }

  // Zeichnet neu, ohne dass die Seite nach oben springt oder die Tastatur ihre Stelle verliert.
  function zeichneAnOrt() {
    const hoehe = window.scrollY;
    const haken = document.activeElement && document.activeElement.dataset.haken;
    zeichne();
    window.scrollTo(0, hoehe);
    if (haken) ansicht.querySelector('[data-haken="' + haken + '"]').focus({ preventScroll: true });
  }

  leiste.addEventListener("click", function (ereignis) {
    const knopf = ereignis.target.closest("button");
    if (knopf) { bereich = knopf.dataset.ziel; zeichne(); }
  });

  // Tastatur am Mac: Leertaste oder Enter für weiter, 1 bis 4 für Antworten und Bewertung, Pfeile wie Wischen.
  document.addEventListener("keydown", function (ereignis) {
    if (ereignis.metaKey || ereignis.ctrlKey || ereignis.altKey || ereignis.repeat) return;
    if (ereignis.target.closest("input, dialog, summary, button, a")) return;
    const taste = ereignis.key === " " || ereignis.key === "Enter" ? "leer" : ansicht.querySelector(".stapel") ? ({ ArrowLeft: "1", ArrowRight: "3" }[ereignis.key] || ereignis.key) : ereignis.key;
    const knopf = ansicht.querySelector('[data-taste="' + CSS.escape(taste) + '"]:not(:disabled)');
    if (knopf) { ereignis.preventDefault(); knopf.click(); }
  });

  const dialog = document.getElementById("dialog-neu");
  document.getElementById("neu-nein").addEventListener("click", function () { dialog.close(); });
  document.getElementById("neu-ja").addEventListener("click", function () { Lernstand.loesche(); dialog.close(); zeichne(); });
  // Safari kennt closedby noch nicht, deshalb schließt hier ein Tippen neben das Fenster.
  dialog.addEventListener("click", function (ereignis) {
    if (ereignis.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (ereignis.clientX < r.left || ereignis.clientX > r.right || ereignis.clientY < r.top || ereignis.clientY > r.bottom) dialog.close();
  });

  // Kommt ein neuerer Stand vom anderen Gerät, wird nur die Startseite neu gezeichnet, nie eine offene Frage.
  Lernstand.beobachte(function () {
    if (!runde && !simulation && !document.body.classList.contains("konzentriert") && bereich === "lernen") zeichneAnOrt();
  });

  // Am Mac per Doppelklick sind die Karten schon da. Im Netz ruft konto.js das hier nach der Anmeldung auf.
  window.starteApp = function () {
    runde = holeRunde();
    if (runde) naechsteFrage(); else zeichne();
  };
  if (window.FRAGEN) window.starteApp();
}
