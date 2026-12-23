/* =========================================================================
   Reiter Word (#/schreiben/word)

   Links die verknüpfte Datei und ihre Kapitel, rechts die Leseansicht.
   Mit Kennung (#/schreiben/word/<Kennung>) springt sie zu diesem Kapitel.
   Lesen und Abgleich stehen in bausteine/word_datei.js.
   ========================================================================= */

"use strict";

async function wordZeigen(inhalt, kontext) {
  const [{ data: stand }] = await Promise.all([wordStandLaden(kontext.datenbank), word.bereit]);
  if (!kontext.istNochAktuell()) return;

  /* Führt etwas aus, zeigt den Kreisel und danach den neuen Stand. */
  function knopf(beschriftung, tun, klasse = "") {
    const neuer = element("button", { type: "button", klasse }, beschriftung);
    neuer.addEventListener("click", async () => {
      knopfArbeitet(neuer, true);
      try { await tun(); }
      catch (fehler) {
        if (word) word.fehler = fehler instanceof WordFehler ? fehler.message : "Datei lässt sich nicht lesen.";
      }
      if (kontext.istNochAktuell()) wordZeigen(inhalt, kontext);
    });
    return neuer;
  }

  const { eintrag, dokument, abgleich } = word;
  const zeile = (...teile) => teile.filter(Boolean).join(" · ");
  const meldung = word.fehler ? element("p", { klasse: "meldung fehler", role: "alert" }, word.fehler) : null;

  /* Der Link startet Word. Fehlt die Adresse der Datei, fragt er danach. */
  const oeffnen = element("div", { klasse: "wordoeffnen" });
  function oeffnenZeichnen({ bearbeiten = false } = {}) {
    if (!stand) return;
    if (!bearbeiten) {
      oeffnen.replaceChildren(element("div", { klasse: "knopfzeile" },
        stand.adresse
          ? element("a", { klasse: "knopf", href: wordStartlink(stand.adresse) }, "In Word öffnen")
          : element("button", { type: "button", beiKlick: () => oeffnenZeichnen({ bearbeiten: true }) }, "In Word öffnen"),
        stand.adresse
          ? element("button", { type: "button", klasse: "zweitrangig", beiKlick: () => oeffnenZeichnen({ bearbeiten: true }) }, "Pfad ändern") : null));
      return;
    }
    const feld = element("input", { type: "text", inputmode: "url", autocomplete: "off", "aria-label": "Pfad aus Word", placeholder: "https://…" });
    feld.value = stand.adresse || "";
    const fehlerzeile = element("p", { klasse: "meldung fehler", role: "alert" });
    const formular = element("form", { klasse: "wordadresse", "data-eingabe-offen": "" },
      element("p", { klasse: "klein" }, "Einmalig: in Word auf Datei › Informationen › Pfad kopieren, dann hier einfügen. Die Datei muss in OneDrive liegen."),
      feld, fehlerzeile,
      element("div", { klasse: "knopfzeile" },
        element("button", { type: "submit" }, "Speichern"),
        element("button", { type: "button", klasse: "zweitrangig", beiKlick: () => oeffnenZeichnen() }, "Abbrechen")));
    formular.addEventListener("submit", async ereignis => {
      ereignis.preventDefault();
      const { adresse, fehler } = wordAdressePruefen(feld.value);
      fehlerzeile.textContent = fehler || "";
      if (fehler) return;
      if (!await wordAdresseSpeichern(adresse)) { fehlerzeile.textContent = "Nicht gespeichert. Bitte erneut versuchen."; return; }
      stand.adresse = adresse;
      oeffnenZeichnen();
    });
    oeffnen.replaceChildren(formular);
    feld.focus();
  }
  oeffnenZeichnen();

  if (!dokument) {
    inhalt.replaceChildren(element("section", { klasse: "karte wordstart" },
      kartenkopf("Word"),
      stand ? element("p", {}, stand.dateiname, element("br"),
        element("span", { klasse: "leise klein" }, zeile(wordStandText(stand.gespeichert_am), stand.seiten && `${stand.seiten} Seiten`))) : null,
      element("p", { klasse: "leise" }, stand
        ? "Zum Lesen die Datei auf diesem Gerät öffnen. Sie bleibt hier und wird nicht hochgeladen."
        : "Zeigt deine Arbeit hier an und füllt Gliederung und Ist-Seiten. Die Datei bleibt auf diesem Gerät und wird nicht verändert."),
      meldung,
      element("div", { klasse: "knopfzeile" }, knopf("Word-Datei auswählen", wordAuswaehlen, stand ? "zweitrangig" : "")),
      oeffnen));
    return;
  }

  const blaetter = element("div", { klasse: "blaetter" }, ...wordBlaetter(dokument));
  function springen(stelle, weich) {
    const ziel = blaetter.querySelector(`[data-ueberschrift="${stelle}"]`);
    if (ziel) ziel.scrollIntoView({ block: "start", behavior: weich && !wenigerBewegung.matches ? "smooth" : "auto" });
  }

  const gespeichertAm = dokument.gespeichertAm || new Date(eintrag.geaendert);
  const angaben = element("section", { klasse: "karte" },
    kartenkopf("Word", element("span", { klasse: "leise klein" }, wordStandText(gespeichertAm))),
    element("p", { klasse: "dateiname" }, eintrag.name),
    element("p", { klasse: "leise klein" }, zeile(
      `${dokument.seitenGesamt || dokument.seiten.length} Seiten`,
      dokument.woerter && `${dokument.woerter.toLocaleString("de-DE")} Wörter`)),
    oeffnen,
    meldung,
    word.freigabeFehlt ? element("div", { klasse: "wordhinweis" },
      element("p", { klasse: "klein" }, "Der Browser braucht wieder deine Erlaubnis. Mit „Bei jedem Besuch zulassen“ fragt er nicht mehr."),
      knopf("Neuesten Stand laden", wordFreigeben)) : null,
    word.veraltet ? element("p", { klasse: "hinweistext" }, `Ältere Fassung. Die Gliederung bleibt auf dem Stand von ${wordStandText(stand.gespeichert_am).slice(6)}.`) : null,
    !dokument.kapitel.length ? element("p", { klasse: "hinweistext" }, "Keine Überschriften gefunden. In Word die Formatvorlagen „Überschrift 1“, „Überschrift 2“ … verwenden.") : null,
    abgleich ? element("div", { klasse: "wordhinweis" },
      element("p", {}, `${abgleich.zuordnung.size} Kapitel gefunden, ${abgleich.neu.length} neu. In die Gliederung übernehmen?`),
      element("p", { klasse: "leise klein" }, "Danach bleiben Titel, Reihenfolge und Ist-Seiten von selbst aktuell. Soll-Seiten und Status gehören dir."),
      knopf("Übernehmen", () => wordAbgleichen({ bestaetigt: true }))) : null,
    word.fehlt.length && !word.veraltet ? element("div", { klasse: "wordhinweis" },
      element("p", { klasse: "leise klein" }, "Nicht in Word:"),
      element("ul", {}, ...word.fehlt.map(punkt => element("li", {},
        element("a", { klasse: "textlink", href: "#/schreiben/kapitel/" + punkt.id }, punkt.titel))))) : null,
    element("div", { klasse: "knopfzeile" },
      eintrag.verweis ? null : knopf("Neu öffnen", wordAuswaehlen, "zweitrangig"),
      eintrag.verweis ? knopf("Andere Datei", wordAuswaehlen, "zweitrangig") : null,
      knopf("Entfernen", wordVergessen, "zweitrangig")),
  );

  const kapitelListe = element("details", { klasse: "karte aufklappen wordkapitel" },
    element("summary", {}, kartenkopf("Kapitel")),
    element("ul", {}, ...dokument.kapitel.map(kapitel => element("li", {},
      element("button", {
        type: "button", klasse: "eintragszeile", style: `padding-left: ${kapitel.ebene * 16}px`,
        beiKlick: () => springen(kapitel.stelle, true),
      },
        element("span", { klasse: kapitel.ebene ? "" : "stark" }, `${kapitel.nummer} ${kapitel.titel}`.trim()),
        kapitel.haupttext && kapitel.seiten !== null ? element("span", { klasse: "leise klein" }, seitenzahl(kapitel.seiten) + " S.") : null)))));
  kapitelListe.open = window.matchMedia("(min-width: 1100px)").matches;

  inhalt.replaceChildren(element("div", { klasse: "seitenspalte wordansicht" },
    element("div", { klasse: "wordseite" }, angaben, dokument.kapitel.length ? kapitelListe : null),
    blaetter));

  // Von einer Kapitelseite gekommen: zu diesem Kapitel springen.
  if (!kontext.eintrag || kontext.aktualisieren) return;
  kontext.aktualisieren = true; // Beim Neuzeichnen nicht noch einmal springen.
  const { data: punkt } = await kontext.datenbank.from("ba_gliederung").select("titel, word_id").eq("id", kontext.eintrag).maybeSingle();
  if (!punkt || !kontext.istNochAktuell()) return;
  const ziel = dokument.kapitel.find(kapitel => kapitel.id !== null && kapitel.id === punkt.word_id)
    || dokument.kapitel.find(kapitel => wordVergleichstitel(kapitel.titel) === wordVergleichstitel(punkt.titel));
  if (ziel) springen(ziel.stelle, false);
}
