// Lernstand: merkt sich zu jeder Frage, wie gut sie sitzt, und wählt danach die nächsten Fragen aus.
window.Lernstand = (function () {
  const SCHLUESSEL = "transferpruefung-stand";
  // Wie viel Prozent "sicher" eine Stufe bedeutet, und nach wie vielen Tagen die Frage wiederkommt.
  const SICHERHEIT = [0, 0.15, 0.4, 0.7, 0.9, 1];
  const ABSTAND = [0, 0, 1, 3, 6, 10];
  // Gewicht der Prognose: sehr wahrscheinliche Fragen zählen deutlich mehr als Randthemen.
  const CHANCENGEWICHT = { 1: 0.4, 2: 1.5, 3: 3 };

  const beobachter = [];
  let stand = ladeLokal();
  let speicherort = "lokal";
  let ablage = null;
  let laeuft = false;
  let nochmal = false;
  let wartezeit = null;

  function ladeLokal() {
    try {
      const gelesen = JSON.parse(localStorage.getItem(SCHLUESSEL));
      if (gelesen && gelesen.karten) return { karten: gelesen.karten, themen: gelesen.themen || {}, geloescht: gelesen.geloescht || 0 };
    } catch (fehler) { /* Kein Speicher vorhanden: Die App läuft trotzdem. */ }
    return { karten: {}, themen: {}, geloescht: 0 };
  }

  function speichereLokal() {
    try { localStorage.setItem(SCHLUESSEL, JSON.stringify(stand)); } catch (fehler) { /* siehe oben */ }
  }

  // ---------- Abgleich zwischen Mac und iPhone ----------
  // Pro Frage und pro abgehaktem Thema gewinnt der Eintrag mit dem neueren Zeitstempel.
  // So geht nichts verloren, auch wenn auf beiden Geräten gelernt wurde.
  function fuehreZusammen(fremd) {
    const geloescht = Math.max(stand.geloescht, fremd.geloescht || 0);
    let eigenesIstNeuer = stand.geloescht > (fremd.geloescht || 0);
    function vereine(eigene, fremde) {
      const ergebnis = {};
      for (const id of new Set([...Object.keys(eigene), ...Object.keys(fremde)])) {
        const hier = eigene[id], dort = fremde[id];
        const hierNeuer = !dort || (hier && hier.zeit > dort.zeit);
        const neuer = hierNeuer ? hier : dort;
        if (neuer.zeit <= geloescht) continue;
        ergebnis[id] = neuer;
        if (hierNeuer) eigenesIstNeuer = true;
      }
      return ergebnis;
    }
    stand = { karten: vereine(stand.karten, fremd.karten || {}), themen: vereine(stand.themen, fremd.themen || {}), geloescht: geloescht };
    return eigenesIstNeuer;
  }

  // Die Ablage kommt von konto.js und kennt zwei Befehle: lies() und schreibe(stand, fassung).
  // Ohne Anmeldung gibt es keine Ablage, dann bleibt alles auf diesem Gerät.
  function verbinde(neueAblage) {
    ablage = neueAblage;
    window.addEventListener("online", gleicheAb);
    // Beim Zurückkehren den Stand vom anderen Gerät holen, beim Weggehen den eigenen sofort sichern.
    document.addEventListener("visibilitychange", gleicheAb);
    return gleicheAb();
  }

  function planeSchreiben() {
    clearTimeout(wartezeit);
    wartezeit = setTimeout(gleicheAb, 1200);
  }

  // Holt den gespeicherten Stand, führt beide zusammen und speichert, wenn hier etwas neuer ist.
  async function gleicheAb() {
    if (!ablage) return;
    if (laeuft) { nochmal = true; return; }
    clearTimeout(wartezeit);
    laeuft = true;
    try {
      for (let versuch = 0; versuch < 4; versuch++) {
        const fremd = await ablage.lies();
        // Nach dem Abmelden darf nichts mehr zurück auf das Gerät.
        if (!ablage) break;
        const eigenesIstNeuer = fuehreZusammen(fremd ? fremd.stand : {});
        speichereLokal();
        // false heißt: Ein anderes Gerät war schneller. Dann noch einmal lesen und zusammenführen.
        if (!eigenesIstNeuer || await ablage.schreibe(JSON.parse(JSON.stringify(stand)), fremd ? fremd.fassung : 0)) { speicherort = "ueberall"; break; }
        speicherort = "lokal";
      }
    } catch (fehler) { speicherort = "lokal"; }
    laeuft = false;
    if (nochmal) { nochmal = false; planeSchreiben(); }
    melde();
  }

  // Entfernt den Stand nur von diesem Gerät, der gespeicherte bleibt erhalten.
  function vergiss() {
    clearTimeout(wartezeit);
    ablage = null;
    nochmal = false;
    stand = { karten: {}, themen: {}, geloescht: 0 };
    try { localStorage.removeItem(SCHLUESSEL); } catch (fehler) { /* siehe oben */ }
  }

  function melde() { beobachter.forEach(function (rufe) { rufe(); }); }

  // ---------- Rechnen mit Tagen ----------
  function tagNummer(datum) {
    return Math.round(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()) / 86400000);
  }
  function heute() { return tagNummer(new Date()); }
  function tageBisPruefung() {
    const [jahr, monat, tag] = window.PRUEFUNG.datum.split("-").map(Number);
    return Math.max(0, tagNummer(new Date(jahr, monat - 1, tag)) - heute());
  }

  // ---------- Wie gut sitzt etwas? ----------
  function chance(karte) { return (window.PROGNOSE[karte.id] || { chance: 1 }).chance; }
  function eintrag(id) { const e = stand.karten[id]; return e && !e.leer ? e : null; }
  function fertig(themaId) { const t = stand.themen[themaId]; return Boolean(t && t.fertig); }

  // Ein abgehaktes Thema zählt mindestens als "gut", auch wenn einzelne Karten nie dran waren.
  function sicherheit(karte) {
    const e = eintrag(karte.id);
    return Math.max(e ? SICHERHEIT[e.stufe] : 0, fertig(karte.thema) ? 0.7 : 0);
  }

  function hakeAb(themaId, istFertig) {
    stand.themen[themaId] = { fertig: istFertig, zeit: Date.now() };
    speichereLokal();
    planeSchreiben();
  }

  // Karten, die von selbst drankommen. Randfragen bleiben bewusst draußen.
  function kern(karten) { return karten.filter(function (k) { return chance(k) >= 2; }); }

  // Wahrscheinliche Fragen zählen stärker, deshalb ist das kein einfacher Durchschnitt.
  // Randfragen zählen nur mit, wenn ein Thema gar keine anderen hat.
  function fortschritt(karten) {
    let summe = 0, gewicht = 0;
    for (const karte of kern(karten).length ? kern(karten) : karten) {
      const g = CHANCENGEWICHT[chance(karte)];
      summe += g * sicherheit(karte);
      gewicht += g;
    }
    return gewicht ? summe / gewicht : 0;
  }

  // Schwäche eines Themas: 0 = alles gewusst, 1 = nichts gewusst. Zählt nur beantwortete Fragen.
  function schwaeche(themaId) {
    const beantwortet = window.FRAGEN.filter(function (k) { return k.thema === themaId && eintrag(k.id); });
    if (!beantwortet.length) return 0.4;
    const summe = beantwortet.reduce(function (s, k) { return s + (2 - eintrag(k.id).note) / 2; }, 0);
    // Ein gedachter mittlerer Wert verhindert, dass eine einzige Antwort das Thema kippt.
    return (summe + 0.4) / (beantwortet.length + 1);
  }

  // note: 0 = nicht gewusst, 1 = teils, 2 = sicher. nurErkannt: beim Ankreuzen richtig getippt.
  function bewerte(karte, note, nurErkannt) {
    const alt = eintrag(karte.id);
    const vorher = alt ? alt.stufe : 0;
    let stufe;
    if (note === 0) stufe = 1;
    else if (note === 1) stufe = nurErkannt ? Math.max(2, vorher) : 2;
    else stufe = Math.min(5, Math.max(3, vorher + 1));

    // In schwachen Themen kürzere Pausen, und kurz vor der Prüfung nie länger als die halbe Restzeit.
    const pause = Math.round(ABSTAND[stufe] * (1.2 - 0.7 * schwaeche(karte.thema)));
    const grenze = Math.max(1, Math.floor(tageBisPruefung() / 2));
    const inTagen = stufe <= 1 ? 0 : Math.min(grenze, Math.max(1, pause));
    stand.karten[karte.id] = { stufe: stufe, note: note, faellig: heute() + inTagen, zeit: Date.now(), anzahl: (alt ? alt.anzahl : 0) + 1 };
    speichereLokal();
    planeSchreiben();
    return alt;
  }

  function stelleWiederHer(id, alt) {
    if (alt) stand.karten[id] = Object.assign({}, alt, { zeit: Date.now() });
    // Ein leerer Eintrag mit neuer Zeit sagt auch dem anderen Gerät, dass die Antwort zurückgenommen wurde.
    else stand.karten[id] = { leer: true, zeit: Date.now() };
    speichereLokal();
    planeSchreiben();
  }

  // ---------- Auswahl der nächsten Fragen ----------
  function dringlichkeit(karte) {
    const e = eintrag(karte.id);
    let bedarf;
    if (!e) bedarf = 1.3;
    else if (e.faellig <= heute()) bedarf = 1.4 + 0.25 * (5 - e.stufe) + 0.1 * Math.min(5, heute() - e.faellig);
    else bedarf = 0.08 * (6 - e.stufe);
    return CHANCENGEWICHT[chance(karte)] * bedarf * (0.7 + 1.3 * schwaeche(karte.thema)) * (0.85 + Math.random() * 0.3);
  }

  // art "karten": nur Kernfragen aus Themen, die noch nicht abgehakt sind.
  // art "test": Kernfragen aus allen Themen, auch aus abgehakten. art "thema": wirklich alle.
  function waehle(karten, anzahl, art) {
    const topf = art === "thema" ? karten : kern(karten).filter(function (k) { return art === "test" || !fertig(k.thema); });
    const kandidaten = topf.map(function (k) { return { karte: k, wert: dringlichkeit(k) }; });
    const auswahl = [];
    while (auswahl.length < anzahl && kandidaten.length) {
      kandidaten.sort(function (a, b) { return b.wert - a.wert; });
      const gewaehlt = kandidaten.shift().karte;
      auswahl.push(gewaehlt);
      // Dasselbe Thema rückt etwas nach hinten, damit eine Runde gemischt bleibt.
      kandidaten.forEach(function (k) { if (k.karte.thema === gewaehlt.thema) k.wert *= 0.8; });
    }
    return mische(auswahl);
  }

  function mische(liste) {
    const kopie = liste.slice();
    for (let i = kopie.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [kopie[i], kopie[j]] = [kopie[j], kopie[i]];
    }
    return kopie;
  }

  function loesche() {
    stand = { karten: {}, themen: {}, geloescht: Date.now() };
    speichereLokal();
    planeSchreiben();
    melde();
  }

  return {
    kern, fertig, hakeAb, verbinde, gleicheAb, vergiss, bewerte, stelleWiederHer, waehle, mische, fortschritt, schwaeche, eintrag, chance, loesche, tageBisPruefung,
    speicherort: function () { return speicherort; },
    beobachte: function (rufe) { beobachter.push(rufe); }
  };
})();
