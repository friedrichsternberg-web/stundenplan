/* =========================================================================
   Modul Notizen (#/notizen)

   Ein Brett für Gedanken. Am PC: auf eine freie Stelle klicken und
   losschreiben, am Kopf eines Felds ziehen verschiebt es, am rechten Rand
   ziehen ändert die Breite. Am iPhone stehen dieselben Felder untereinander.

   Gespeichert wird von selbst. Leere Felder verschwinden beim Verlassen.
   Raster und Aufräumen stehen in regeln/notizen.js.
   ========================================================================= */

"use strict";

const NOTIZ_FARBNAMEN = { weiss: "Weiß", gelb: "Gelb", gruen: "Grün", blau: "Blau", rosa: "Rosa" };
const NOTIZ_SPALTEN = "id, erstellt_am, text, farbe, x, y, breite";
const NOTIZEN_ALS_BRETT = window.matchMedia("(min-width: 768px)");

const MODUL_NOTIZEN = {
  schluessel: "notizen",
  titel: "Notizen",
  anzeigen: notizenZeigen,
};


/* -------------------------------------------------------------------------
   Speichern

   Was noch nicht in der Datenbank steht, wartet hier: Kennung →
   { neu, felder }. Scheitert ein Versuch, bleibt es liegen und wird nach
   ein paar Sekunden wiederholt. So geht auch ohne Netz nichts verloren,
   solange die Seite offen ist.
   ------------------------------------------------------------------------- */

const notizenOffen = new Map();
let notizenLauf = null;
let notizenZeitgeber = null;
let notizenZiel = null; // { datenbank, hinweisZeigen } der angemeldeten Person
let notizenGescheitert = false;

function notizMerken(kennung, felder, { neu = false, warten = 0 } = {}) {
  const bisher = notizenOffen.get(kennung);
  notizenOffen.set(kennung, { neu: neu || !!bisher?.neu, felder: { ...bisher?.felder, ...felder } });
  clearTimeout(notizenZeitgeber);
  notizenZeitgeber = setTimeout(notizenSpeichern, warten);
}

/* Schreibt alles Wartende. Läuft schon ein Durchgang, hängt sich der Aufruf
   an ihn an; der Durchgang nimmt auch mit, was inzwischen dazukam. */
function notizenSpeichern() {
  clearTimeout(notizenZeitgeber);
  notizenLauf ??= (async () => {
    let erfolg = true;
    while (erfolg && notizenOffen.size && notizenZiel) {
      const ziel = notizenZiel;
      const wartend = [...notizenOffen];
      notizenOffen.clear();
      const ergebnisse = await Promise.all(wartend.map(async ([id, { neu, felder }]) => {
        const tabelle = ziel.datenbank.from("ba_notizen");
        try { return !(await (neu ? tabelle.upsert({ id, ...felder }) : tabelle.update(felder).eq("id", id))).error; }
        catch { return false; }
      }));
      if (ziel !== notizenZiel && !notizenZiel) return; // Inzwischen abgemeldet.
      wartend.forEach(([id, eintrag], stelle) => {
        if (ergebnisse[stelle]) return;
        erfolg = false;
        const neuer = notizenOffen.get(id);
        notizenOffen.set(id, { neu: eintrag.neu, felder: { ...eintrag.felder, ...neuer?.felder } });
      });
    }
    if (!erfolg) {
      if (!notizenGescheitert) notizenZiel?.hinweisZeigen("Notizen noch nicht gespeichert. Die App versucht es weiter.");
      notizenZeitgeber = setTimeout(notizenSpeichern, 5000);
    } else if (notizenGescheitert) {
      notizenZiel?.hinweisZeigen("Notizen gespeichert.", "gut");
    }
    notizenGescheitert = !erfolg;
  })().finally(() => { notizenLauf = null; });
  return notizenLauf;
}

/* Beim Abmelden: Wartendes verwerfen, die nächste Person ist jemand anderes. */
function notizenVergessen() {
  clearTimeout(notizenZeitgeber);
  notizenOffen.clear();
  notizenZiel = null;
  notizenGescheitert = false;
  notizenStelle = { links: 0, oben: 0 };
}

document.addEventListener("visibilitychange", () => { if (document.hidden && notizenOffen.size) notizenSpeichern(); });
window.addEventListener("beforeunload", ereignis => {
  if (!notizenOffen.size && !notizenLauf) return;
  notizenSpeichern();
  ereignis.preventDefault(); // Der Browser fragt nach, bevor er schließt.
});


/* -------------------------------------------------------------------------
   Anzeigen
   ------------------------------------------------------------------------- */

/* Wohin das Brett gescrollt war, damit es beim Neuzeichnen dort bleibt. */
let notizenStelle = { links: 0, oben: 0 };

async function notizenZeigen(bereich, kontext) {
  notizenZiel = { datenbank: kontext.datenbank, hinweisZeigen };
  if (!kontext.aktualisieren) bereich.replaceChildren(ladeanzeige(1));

  // Erst schreiben, dann lesen, sonst käme der alte Text zurück.
  await notizenSpeichern();
  const { data, error: fehler } = await kontext.datenbank.from("ba_notizen").select(NOTIZ_SPALTEN);
  if (!kontext.istNochAktuell()) return;
  if (fehler) {
    if (!kontext.aktualisieren) bereich.replaceChildren(element("p", { klasse: "meldung fehler" }, "Laden fehlgeschlagen."));
    return;
  }

  // Was sich nicht speichern ließ, gilt trotzdem.
  const notizen = new Map(data.map(notiz => [notiz.id, notiz]));
  for (const [id, { neu, felder }] of notizenOffen) {
    if (neu || notizen.has(id)) notizen.set(id, { id, erstellt_am: "", x: null, y: null, ...notizen.get(id), ...felder });
  }

  notizbrettBauen(bereich, notizen, kontext);
}

function notizbrettBauen(bereich, notizen, kontext) {
  const alsBrett = NOTIZEN_ALS_BRETT.matches;
  const kaesten = new Map();
  let oberste = 1;
  let vorAufraeumen = null; // Plätze vor dem Aufräumen, für "Rückgängig"

  const flaeche = element("div", { klasse: "notizflaeche" });
  const leer = element("p", { klasse: "leise notizen-leer" }, alsBrett ? "Irgendwo klicken und losschreiben." : "Noch keine Notizen.");
  const brett = element("div", { klasse: "notizbrett" }, flaeche);
  const knopfOrdnen = element("button", { type: "button", klasse: "zweitrangig", beiKlick: ordnen }, "Aufräumen");
  const knopfNeu = element("button", { type: "button", beiKlick: neueNotiz }, "Neue Notiz");

  bereich.replaceChildren(element("div", { klasse: alsBrett ? "notizen als-brett" : "notizen als-liste" },
    element("div", { klasse: "notizleiste" }, alsBrett ? knopfOrdnen : null, knopfNeu),
    leer, brett));


  /* --- Größe und Lage ------------------------------------------------------- */

  function hinlegen(notiz) {
    const kasten = kaesten.get(notiz.id);
    if (!alsBrett) return;
    kasten.style.left = (notiz.x ?? 0) + "px";
    kasten.style.top = (notiz.y ?? 0) + "px";
    kasten.style.width = notiz.breite + "px";
  }

  /* Rechts und unten bleibt immer Platz für ein weiteres Feld. */
  function flaecheAnpassen() {
    leer.hidden = notizen.size > 0;
    knopfOrdnen.hidden = notizen.size < 2;
    if (!alsBrett) return;
    const gemessen = mitHoehe();
    flaeche.style.width = Math.max(0, ...gemessen.map(notiz => notiz.x + notiz.breite)) + NOTIZ_BREITE + 2 * NOTIZ_RASTER + "px";
    flaeche.style.height = Math.max(0, ...gemessen.map(notiz => notiz.y + notiz.hoehe)) + 10 * NOTIZ_RASTER + "px";
  }

  const mitHoehe = () => [...notizen.values()].map(notiz => ({ ...notiz, hoehe: kaesten.get(notiz.id).offsetHeight }));

  /* Legt Felder an neue Plätze. "gleitend" zeigt den Weg dorthin. */
  function umlegen(plaetze, gleitend) {
    for (const [id, platz] of plaetze) {
      const notiz = notizen.get(id);
      if (!notiz || (notiz.x === platz.x && notiz.y === platz.y)) continue;
      const vorher = { x: notiz.x, y: notiz.y };
      Object.assign(notiz, platz);
      hinlegen(notiz);
      if (!notiz.entwurf) notizMerken(id, platz);
      if (gleitend && !wenigerBewegung.matches) {
        kaesten.get(id).animate(
          [{ transform: `translate(${vorher.x - platz.x}px, ${vorher.y - platz.y}px)` }, { transform: "none" }],
          { duration: 420, easing: "cubic-bezier(.22, .8, .3, 1)" });
      }
    }
    flaecheAnpassen();
  }

  function ordnen() {
    if (vorAufraeumen) {
      umlegen(vorAufraeumen, true);
      rueckgaengigVerwerfen();
      return;
    }
    const vorher = new Map([...notizen.values()].map(({ id, x, y }) => [id, { x, y }]));
    umlegen(notizenAufraeumen(mitHoehe()), true);
    vorAufraeumen = vorher;
    knopfOrdnen.textContent = "Rückgängig";
    brett.scrollTo({ left: 0, top: 0, behavior: wenigerBewegung.matches ? "auto" : "smooth" });
  }

  /* Nach jeder anderen Änderung passen die gemerkten Plätze nicht mehr. */
  function rueckgaengigVerwerfen() {
    vorAufraeumen = null;
    knopfOrdnen.textContent = "Aufräumen";
  }


  /* --- Ein Feld --------------------------------------------------------------- */

  function kastenBauen(notiz) {
    const feld = element("textarea", { rows: "1", "aria-label": "Notiz" });
    feld.value = notiz.text;
    const farbknopf = element("button", { type: "button", klasse: "notizfarbe", beiKlick: farbeWechseln });
    const griff = element("div", { klasse: "notizgriff" },
      alsBrett ? element("button", { type: "button", klasse: "notizzieher", "aria-label": "Verschieben, auch mit den Pfeiltasten" }) : null,
      farbknopf,
      element("button", { type: "button", klasse: "notizweg", "aria-label": "Notiz löschen", beiKlick: () => entfernen() }, "×"));
    const rand = alsBrett ? element("div", { klasse: "notizrand", "aria-hidden": "true" }) : null;
    const kasten = element("article", { klasse: "notiz" }, griff, feld, rand);
    kaesten.set(notiz.id, kasten);

    function farbeZeigen() {
      kasten.dataset.farbe = notiz.farbe;
      farbknopf.setAttribute("aria-label", "Farbe: " + NOTIZ_FARBNAMEN[notiz.farbe]);
    }
    function farbeWechseln() {
      notiz.farbe = NOTIZ_FARBEN[(NOTIZ_FARBEN.indexOf(notiz.farbe) + 1) % NOTIZ_FARBEN.length];
      farbeZeigen();
      sichern({ farbe: notiz.farbe }, 600);
    }
    /* Leere neue Felder kommen erst mit dem ersten Zeichen in die Datenbank. */
    function sichern(felder, warten) {
      if (notiz.entwurf && !notiz.text.trim()) return;
      const { entwurf, erstellt_am, id, ...alles } = notiz;
      notizMerken(id, entwurf ? alles : felder, { neu: !!entwurf, warten });
      delete notiz.entwurf;
    }

    /* Das Textfeld ist immer so hoch wie sein Text. */
    kasten.hoeheAnpassen = () => {
      feld.style.height = "auto";
      feld.style.height = feld.scrollHeight + "px";
    };

    feld.addEventListener("input", () => {
      notiz.text = feld.value;
      kasten.hoeheAnpassen();
      rueckgaengigVerwerfen();
      sichern({ text: notiz.text }, 600);
      flaecheAnpassen();
    });
    feld.addEventListener("keydown", ereignis => { if (ereignis.key === "Escape") feld.blur(); });

    kasten.addEventListener("focusin", () => {
      kasten.style.zIndex = ++oberste;
      // Solange geschrieben wird, zeichnet die App das Brett nicht neu.
      brett.setAttribute("data-eingabe-offen", "");
    });
    kasten.addEventListener("focusout", ereignis => {
      // Wechselt nur das Fenster, bleibt der Cursor im Feld stehen.
      if (kasten.contains(ereignis.relatedTarget) || !document.hasFocus()) return;
      brett.removeAttribute("data-eingabe-offen");
      if (!notiz.text.trim() && notizen.has(notiz.id)) entfernen({ still: true });
      else if (notizenOffen.size) notizenSpeichern();
    });

    async function entfernen({ still = false } = {}) {
      if (!still && notiz.text.trim() && !confirm("Notiz löschen?")) return;
      notizen.delete(notiz.id);
      kaesten.delete(notiz.id);
      brett.removeAttribute("data-eingabe-offen");
      kasten.remove();
      rueckgaengigVerwerfen();
      flaecheAnpassen();
      if (notiz.entwurf) return;

      await notizenSpeichern(); // Damit kein Speichern das Löschen überholt.
      notizenOffen.delete(notiz.id);
      const { error: fehler } = await kontext.datenbank.from("ba_notizen").delete().eq("id", notiz.id);
      if (!fehler || !kontext.istNochAktuell()) return;
      notizen.set(notiz.id, notiz);
      aufnehmen(notiz);
      hinweisZeigen("Nicht gelöscht. Bitte erneut versuchen.");
    }

    if (alsBrett) {
      ziehen(griff, ereignis => {
        const start = flaeche.getBoundingClientRect();
        const abstand = { x: ereignis.clientX - start.left - notiz.x, y: ereignis.clientY - start.top - notiz.y };
        kasten.style.zIndex = ++oberste;
        return lage => {
          const jetzt = flaeche.getBoundingClientRect();
          notiz.x = notizEinrasten(lage.clientX - jetzt.left - abstand.x);
          notiz.y = notizEinrasten(lage.clientY - jetzt.top - abstand.y);
          hinlegen(notiz);
          flaecheAnpassen();
          kasten.scrollIntoView({ block: "nearest", inline: "nearest" });
        };
      }, () => { rueckgaengigVerwerfen(); sichern({ x: notiz.x, y: notiz.y }); });

      ziehen(rand, ereignis => {
        const abstand = ereignis.clientX - notiz.breite;
        return lage => {
          notiz.breite = notizBreite(lage.clientX - abstand);
          hinlegen(notiz);
          kasten.hoeheAnpassen();
          flaecheAnpassen();
        };
      }, () => { rueckgaengigVerwerfen(); sichern({ breite: notiz.breite }); });

      griff.querySelector(".notizzieher").addEventListener("keydown", ereignis => {
        const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ereignis.key] || [];
        if (x === undefined) return;
        ereignis.preventDefault();
        notiz.x = notizEinrasten(notiz.x + x * NOTIZ_RASTER);
        notiz.y = notizEinrasten(notiz.y + y * NOTIZ_RASTER);
        hinlegen(notiz);
        flaecheAnpassen();
        rueckgaengigVerwerfen();
        sichern({ x: notiz.x, y: notiz.y }, 600);
      });
    }

    farbeZeigen();
    return kasten;
  }

  /* Ziehen mit Maus, Finger oder Stift. "beginnen" bekommt das erste Ereignis
     und liefert die Funktion, die bei jeder Bewegung läuft. */
  function ziehen(griff, beginnen, fertig) {
    griff.addEventListener("pointerdown", ereignis => {
      if (ereignis.button !== 0 || ereignis.target.closest(".notizfarbe, .notizweg")) return;
      const bewegen = beginnen(ereignis);
      const start = { x: ereignis.clientX, y: ereignis.clientY };
      let gezogen = false;
      const bewegt = lage => {
        if (!gezogen && Math.hypot(lage.clientX - start.x, lage.clientY - start.y) < 4) return;
        gezogen = true;
        brett.classList.add("zieht");
        bewegen(lage);
      };
      const ende = () => {
        griff.removeEventListener("pointermove", bewegt);
        brett.classList.remove("zieht");
        if (gezogen) fertig();
      };
      griff.setPointerCapture(ereignis.pointerId);
      griff.addEventListener("pointermove", bewegt);
      griff.addEventListener("lostpointercapture", ende, { once: true });
    });
  }

  function aufnehmen(notiz) {
    const kasten = kastenBauen(notiz);
    flaeche.append(kasten);
    hinlegen(notiz);
    kasten.hoeheAnpassen();
    flaecheAnpassen();
    return kasten;
  }


  /* --- Neue Felder -------------------------------------------------------------- */

  function anlegen(x, y) {
    const notiz = { id: crypto.randomUUID(), erstellt_am: "", text: "", farbe: "weiss", x, y, breite: NOTIZ_BREITE, entwurf: true };
    notizen.set(notiz.id, notiz);
    const kasten = aufnehmen(notiz);
    kasten.classList.add("neu");
    kasten.querySelector("textarea").focus({ preventScroll: alsBrett });
    kasten.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  /* Der Knopf legt ein Feld unter alle anderen, am iPhone ohne Platz. */
  function neueNotiz() {
    if (!alsBrett) { anlegen(null, null); return; }
    const platz = notizenPlatzieren([...mitHoehe(), { id: "neu", x: null, y: null, breite: NOTIZ_BREITE, hoehe: 0 }], brett.clientWidth).get("neu");
    anlegen(platz.x, platz.y);
  }

  if (alsBrett) {
    // Klick auf eine freie Stelle legt ein Feld an, Ziehen mit der Maus
    // verschiebt das Brett. Mit dem Finger scrollt es der Browser selbst.
    let verschoben = false;
    flaeche.addEventListener("pointerdown", ereignis => {
      verschoben = false;
      if (ereignis.target !== flaeche || ereignis.pointerType === "touch" || ereignis.button !== 0) return;
      const start = { x: ereignis.clientX, y: ereignis.clientY, links: brett.scrollLeft, oben: brett.scrollTop };
      const bewegt = lage => {
        if (!verschoben && Math.hypot(lage.clientX - start.x, lage.clientY - start.y) < 4) return;
        verschoben = true;
        brett.classList.add("zieht");
        brett.scrollTo(start.links - lage.clientX + start.x, start.oben - lage.clientY + start.y);
      };
      flaeche.setPointerCapture(ereignis.pointerId);
      flaeche.addEventListener("pointermove", bewegt);
      flaeche.addEventListener("lostpointercapture", () => {
        flaeche.removeEventListener("pointermove", bewegt);
        brett.classList.remove("zieht");
      }, { once: true });
    });
    flaeche.addEventListener("click", ereignis => {
      if (ereignis.target !== flaeche || verschoben) return;
      const rahmen = flaeche.getBoundingClientRect();
      // Der Cursor soll dort stehen, wo geklickt wurde, also etwas versetzt.
      anlegen(notizEinrasten(ereignis.clientX - rahmen.left - 14), notizEinrasten(ereignis.clientY - rahmen.top - 38));
    });
    brett.addEventListener("scroll", () => { notizenStelle = { links: brett.scrollLeft, oben: brett.scrollTop }; });
  }


  /* --- Erster Aufbau ------------------------------------------------------------ */

  for (const notiz of notizenReihenfolge([...notizen.values()])) flaeche.append(kastenBauen(notiz));
  for (const notiz of notizen.values()) hinlegen(notiz);
  for (const kasten of kaesten.values()) kasten.hoeheAnpassen();
  if (alsBrett) umlegen(notizenPlatzieren(mitHoehe(), brett.clientWidth), false);
  flaecheAnpassen();
  brett.scrollTo(notizenStelle.links, notizenStelle.oben);

  // Wird die Liste schmaler, etwa beim Drehen, brechen die Texte anders um.
  if (!alsBrett) {
    let breite = brett.offsetWidth;
    new ResizeObserver(() => {
      if (brett.offsetWidth === breite) return;
      breite = brett.offsetWidth;
      for (const kasten of kaesten.values()) kasten.hoeheAnpassen();
    }).observe(brett);
  }
}

/* Wird das Fenster schmal oder wieder breit, wechseln Liste und Brett. */
NOTIZEN_ALS_BRETT.addEventListener("change", () => {
  if (window.location.hash.startsWith("#/notizen")) modulAusAdresseAnzeigen({ aktualisieren: true });
});
