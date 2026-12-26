/* =========================================================================
   BA-Cockpit – Hilfsfunktionen, die alle Module benutzen

   Diese Datei wird als erste geladen. Alles, was hier steht, können die
   Moduldateien und app.js direkt verwenden.
   ========================================================================= */

"use strict";

/* Ordnet die Kurznamen in element() den Ereignissen des Browsers zu. */
const EREIGNIS_NAMEN = {
  beiKlick: "click",
  beiAbsenden: "submit",
  beiAenderung: "change",
  beiEingabe: "input",
};

/* Baut ein Seitenelement samt Inhalt, zum Beispiel
   element("p", { klasse: "leise" }, "Text").

   Texte werden immer als reiner Text eingesetzt, nie als HTML. So kann
   ein Eintrag mit spitzen Klammern die Seite nicht verändern. */
function element(tagName, eigenschaften = {}, ...kinder) {
  const neuesElement = document.createElement(tagName);
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (name in EREIGNIS_NAMEN) {
      neuesElement.addEventListener(EREIGNIS_NAMEN[name], wert);
    } else if (name === "klasse") {
      neuesElement.className = wert;
    } else {
      neuesElement.setAttribute(name, wert);
    }
  }
  for (const kind of kinder) {
    if (kind === null || kind === undefined || kind === false) continue;
    neuesElement.append(typeof kind === "string" ? document.createTextNode(kind) : kind);
  }
  return neuesElement;
}


/* Überschrift einer Karte, rechts daneben optional ein Zusatz. */
function kartenkopf(titel, zusatz) {
  return element("div", { klasse: "kartenkopf" },
    element("h2", {}, titel),
    zusatz || null,
  );
}


/* Reiter innerhalb eines Moduls, etwa Fragen, KI, Gespräche, Anhang.
   Jeder Reiter ist ein Link auf #/modul/reiter, damit Zurück-Taste und
   Neuladen funktionieren. */
function reiterleiste(modul, reiter, gewaehlt) {
  const leiste = element("nav", { klasse: "reiterleiste", "aria-label": "Bereiche" },
    ...reiter.map(([schluessel, anzeige]) =>
      element("a", Object.assign(
        { href: `#/${modul}/${schluessel}` },
        schluessel === gewaehlt ? { "aria-current": "page" } : {},
      ), element("span", {}, anzeige))),
  );
  reiterGleitenLassen(modul, leiste);
  return leiste;
}


/* -------------------------------------------------------------------------
   Symbole

   Einfache Strichzeichnungen im Format 24 × 24. Jedes Symbol besteht aus
   einem oder mehreren Linienzügen. Die Farbe kommt aus dem CSS
   (currentColor), deshalb passen sie sich Dunkelmodus und aktivem
   Reiter von selbst an.
   ------------------------------------------------------------------------- */

const SYMBOL_LINIEN = {
  // Zahnrad
  einstellungen: [
    "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
    "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6",
  ],
  // Lupe
  suche: ["M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14", "M16.2 16.2L20.5 20.5"],
  // Tacho
  cockpit: ["M3.5 17a8.5 8.5 0 1 1 17 0", "M12 17l4.5-5.5", "M12 17h.01"],
  // Aufgeschlagenes Buch
  literatur: [
    "M12 6.5C10.5 5 8 4.5 4 4.5v14c4 0 6.5.5 8 2",
    "M12 6.5c1.5-1.5 4-2 8-2v14c-4 0-6.5.5-8 2",
    "M12 6.5v14",
  ],
  // Stift
  schreiben: ["M4 20h4L19.5 8.5a2.1 2.1 0 0 0-4-4L4 16z", "M14 6l4 4"],
  // Klemmbrett mit Säulen
  empirie: [
    "M9 5H7a2 2 0 0 0-2 2v11.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2",
    "M9 5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v.5a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z",
    "M9 16.5V14", "M12 16.5v-6", "M15 16.5v-4",
  ],
  // Ordner mit Haken
  nachweise: [
    "M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z",
    "M9 13l2 2 4-4",
  ],
  // Zettel mit umgeknickter Ecke
  notizen: ["M5.5 4h13A1.5 1.5 0 0 1 20 5.5V14l-6 6H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4z", "M20 14h-4.5a1.5 1.5 0 0 0-1.5 1.5V20", "M8 9h8", "M8 13h4"],
};

function symbol(name) {
  const SVG_NAMENSRAUM = "http://www.w3.org/2000/svg";
  const grafik = document.createElementNS(SVG_NAMENSRAUM, "svg");
  grafik.setAttribute("viewBox", "0 0 24 24");
  grafik.setAttribute("aria-hidden", "true");
  for (const linienzug of SYMBOL_LINIEN[name]) {
    const pfad = document.createElementNS(SVG_NAMENSRAUM, "path");
    pfad.setAttribute("d", linienzug);
    grafik.append(pfad);
  }
  return grafik;
}


/* Platzhalter für Module, die noch nicht gebaut sind. */
function platzhalter(schritt) {
  return element("p", { klasse: "leise platzhalter" }, "Folgt in " + schritt + ".");
}


/* -------------------------------------------------------------------------
   Datum anzeigen

   Die Datenbank liefert "2027-07-05", angezeigt wird "Mo., 05.07.2027".
   Gerechnet wird in Weltzeit (UTC), damit das Datum nicht je nach
   Zeitzone um einen Tag verrutscht.
   ------------------------------------------------------------------------- */

function datumAlsUtc(datumText) {
  const [jahr, monat, tag] = datumText.split("-").map(Number);
  return new Date(Date.UTC(jahr, monat - 1, tag));
}

const DATUM_MIT_WOCHENTAG = new Intl.DateTimeFormat("de-DE", {
  weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});
const DATUM_OHNE_JAHR = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", timeZone: "UTC",
});
const DATUM_KURZ = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});

/* Ein Tag: "Mo., 05.07.2027". Ein Zeitraum: "13.09.–30.09.2027". */
function datumAnzeigen(beginn, ende) {
  if (!beginn) return "";
  if (!ende || ende === beginn) return DATUM_MIT_WOCHENTAG.format(datumAlsUtc(beginn));
  const gleichesJahr = beginn.slice(0, 4) === ende.slice(0, 4);
  const anfang = gleichesJahr
    // Je nach Browser endet "13.09" mit oder ohne Punkt; danach steht genau einer.
    ? DATUM_OHNE_JAHR.format(datumAlsUtc(beginn)).replace(/\.?$/, ".")
    : DATUM_KURZ.format(datumAlsUtc(beginn));
  return anfang + "–" + DATUM_KURZ.format(datumAlsUtc(ende));
}


/* Farbe zum Seitenstand aus regeln/seiten.js. */
const SEITEN_STAND_KLASSE = { gut: "gut", fehler: "fehler", neutral: "leise" };

/* Farbe zum Status eines Kapitels. */
const GLIEDERUNG_STATUS_KLASSE = { offen: "fehlt", entwurf: "warnung", ueberarbeitet: "akzent", fertig: "gut" };

/* Seitenzahl mit Komma: 2.5 → "2,5". */
const seitenzahl = wert => wert === null || wert === undefined ? "–" : String(Number(wert)).replace(".", ",");


/* Dünner Balken. "anteil" liegt zwischen 0 und 1, mehr füllt ihn ganz. */
function fortschrittsbalken(anteil) {
  return element("span", { klasse: "fortschritt" },
    element("span", { style: `width: ${Math.min(1, anteil) * 100}%` }));
}


/* Ein Knopf, der Text in die Zwischenablage legt und kurz "Kopiert" zeigt. */
function kopierKnopf(beschriftung, textLiefern, htmlLiefern) {
  const knopf = element("button", { type: "button", klasse: "zweitrangig" }, beschriftung);
  knopf.addEventListener("click", () => {
    const text = textLiefern();
    let kopieren;
    try {
      kopieren = htmlLiefern && window.ClipboardItem && navigator.clipboard.write
        ? navigator.clipboard.write([new ClipboardItem({
            "text/html": new Blob([htmlLiefern()], { type: "text/html" }),
            "text/plain": new Blob([text], { type: "text/plain" }),
          })])
        : navigator.clipboard.writeText(text);
    } catch (fehler) {
      kopieren = Promise.reject(fehler);
    }
    kopieren
      .then(() => { knopf.textContent = "Kopiert"; })
      .catch(() => { knopf.textContent = "Fehlgeschlagen"; })
      .finally(() => setTimeout(() => { knopf.textContent = beschriftung; }, 2000));
  });
  return knopf;
}


/* Bietet einen Text als Datei zum Herunterladen an. Dafür entsteht kurz
   ein unsichtbarer Link, den der Browser "anklickt". */
function dateiHerunterladen(dateiname, inhalt, dateityp) {
  const adresse = URL.createObjectURL(new Blob([inhalt], { type: dateityp }));
  const link = element("a", { href: adresse, download: dateiname, hidden: "" });
  document.body.append(link);
  link.click();
  link.remove();
  // Erst später freigeben: Safari liest die Datei nach dem Klick noch.
  setTimeout(() => URL.revokeObjectURL(adresse), 60000);
}
