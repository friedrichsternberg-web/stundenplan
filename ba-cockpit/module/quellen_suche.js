/* =========================================================================
   Suche in allen Quellen (oben im Reiter Quellen)

   Durchsucht Titel und Autoren sowie den Text aller hochgeladenen PDFs. Der
   Text liegt in der Datenbank, deshalb sucht sie auch (ba_quellen_suchen).
   Wie die Eingabe verstanden wird, steht in regeln/quellensuche.js.
   ========================================================================= */

"use strict";

const TREFFER_JE_DATEI = 3;

/* Bleibt beim Öffnen eines Treffers erhalten. Auf dem Rückweg stehen die
   Treffer wieder da. */
const quellensuche = { eingabe: "", scrollstand: 0 };

/* "beiSuche(suche)" filtert die Quellenliste, null zeigt wieder alle. */
function quellenSucheBauen(kontext, daten, beiSuche) {
  const feld = element("input", {
    type: "search", placeholder: "In allen Quellen suchen", "aria-label": "In allen Quellen suchen", enterkeyhint: "search", autocomplete: "off",
  });
  feld.value = quellensuche.eingabe;
  const ergebnis = element("div", { klasse: "suchergebnis", "aria-live": "polite" });
  const bereich = element("div", { klasse: "quellensuche" }, feld, ergebnis);

  let zeitgeber = null, nummer = 0;

  async function suchen() {
    clearTimeout(zeitgeber);
    quellensuche.eingabe = feld.value;
    // Mit offener Suche lädt die App nach einer Pause nicht von selbst neu.
    bereich.toggleAttribute("data-eingabe-offen", !!feld.value.trim());
    const eigene = ++nummer;
    const suche = sucheVerstehen(feld.value);
    beiSuche(suche);
    if (!suche) {
      ergebnis.replaceChildren();
      return;
    }
    if (!ergebnis.childElementCount) ergebnis.replaceChildren(ladeanzeige());
    const { data: treffer, error: fehler } = await kontext.datenbank.rpc("ba_quellen_suchen",
      { teile: suche.teile, stelle: suche.stelle, je_datei: TREFFER_JE_DATEI });
    if (eigene !== nummer || !kontext.istNochAktuell()) return;
    ergebnis.replaceChildren(...(fehler
      ? [element("p", { klasse: "karte fehler" }, "Suche fehlgeschlagen. Bitte erneut versuchen.")]
      : ergebnisBauen(suche, treffer)));
    if (quellensuche.scrollstand) window.scrollTo(0, quellensuche.scrollstand);
    quellensuche.scrollstand = 0;
  }

  function ergebnisBauen(suche, treffer) {
    const zusaetze = jahresZusaetze(daten.quellen);
    const gruppen = [];
    for (const quelle of daten.quellen) {
      for (const datei of quelle.dateien || []) {
        const seiten = treffer.filter(zeile => zeile.datei_id === datei.id);
        if (seiten.length) gruppen.push({ quelle, datei, seiten, anzahl: Number(seiten[0].trefferseiten), genau: seiten[0].genau });
      }
    }
    // Zuerst Dateien mit der genauen Wortfolge, dann nach Zahl der Treffer.
    gruppen.sort((erste, zweite) => zweite.genau - erste.genau || zweite.anzahl - erste.anzahl);

    const alleDateien = daten.quellen.flatMap(quelle => quelle.dateien || []);
    const mitText = daten.quellen.filter(quelle => (quelle.dateien || []).some(datei => datei.textseiten)).length;
    const ohneText = alleDateien.filter(datei => !datei.textseiten).length;
    const umfang = [
      `${mitText} von ${daten.quellen.length} Quellen haben eine durchsuchbare PDF`,
      ohneText ? `${ohneText} ${ohneText === 1 ? "Datei" : "Dateien"} ohne lesbaren Text` : "",
    ].filter(Boolean).join(" · ") + ".";

    return [
      ...gruppen.map(gruppe => trefferKarte(gruppe, suche, zusaetze)),
      element("p", { klasse: "leise klein suchumfang" }, (gruppen.length ? "" : "Keine Textstelle gefunden. ") + umfang),
    ];
  }

  function trefferKarte({ quelle, datei, seiten, anzahl }, suche, zusaetze) {
    const oeffnen = { beiKlick: () => { quellensuche.scrollstand = window.scrollY; } };
    return element("section", { klasse: "karte trefferkarte" },
      kartenkopf(quelle.titel, element("span", { klasse: "etikett akzent" }, anzahl === 1 ? "1 Seite" : `${anzahl} Seiten`)),
      element("p", { klasse: "leise klein" }, [quellenKurzname(quelle, zusaetze), (quelle.dateien.length > 1 ? datei.name : "")].filter(Boolean).join(" · ")),
      element("ul", { klasse: "eintragsliste" }, ...seiten.map(zeile => element("li", {},
        element("a", { klasse: "eintragszeile", href: dateiAdresse(datei.id, zeile.seite, feld.value.trim()), ...oeffnen },
          element("span", { klasse: "trefferseite leise klein" }, "PDF-S. " + zeile.seite),
          element("span", { klasse: "treffertext" }, ...ausschnitt(zeile.text, suche).map(teil => teil.treffer ? element("mark", {}, teil.text) : teil.text)),
        )))),
      anzahl > seiten.length
        ? element("a", { klasse: "textlink klein", href: dateiAdresse(datei.id, null, feld.value.trim()), ...oeffnen }, "Alle Treffer in der Datei") : null,
    );
  }

  feld.addEventListener("input", () => {
    clearTimeout(zeitgeber);
    zeitgeber = setTimeout(suchen, 300);
  });
  feld.addEventListener("keydown", ereignis => { if (ereignis.key === "Enter") suchen(); });
  kopierteStelleEinfuegen(feld);
  if (feld.value) suchen();
  return { bereich, erneut: () => { if (feld.value) suchen(); } };
}

/* Ein kopierter Absatz hat Zeilenumbrüche und Worttrennungen. Ein einzeiliges
   Feld würde die Wörter an den Umbrüchen zusammenkleben. */
function kopierteStelleEinfuegen(feld) {
  feld.addEventListener("paste", ereignis => {
    const text = ereignis.clipboardData && ereignis.clipboardData.getData("text/plain");
    if (!text || !text.includes("\n")) return;
    ereignis.preventDefault();
    feld.setRangeText(zeilenVerbinden(text).trim(), feld.selectionStart, feld.selectionEnd, "end");
    feld.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
