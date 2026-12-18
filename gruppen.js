/* =========================================================================
   Kursgruppen: welche Gruppe eines parallel gelesenen Moduls du besuchst
   seit 18.12.2026

   EINE Datei für App und Server, wie vorkommen.js. Die App lädt sie als
   <script> vor app.js. Die Supabase-Funktionen "erinnern" (Abendübersicht),
   "kalender" (Abo), "stundenplan-melden" (Push bei Planänderungen) und
   "planer-mcp" (Claude) bekommen sie beim Aufspielen als zweite Datei
   daneben. Deshalb kein "export": das Ergebnis hängt an
   globalThis.Kursgruppen, und das klappt im Browser wie in Deno.

   WORUM ES GEHT

     Manche Module laufen parallel in zwei Gruppen. Beide Termine heißen
     exakt gleich, sie unterscheiden sich nur im Dozentenfeld:
       "11 - Markt / Staat / Globalisierung"  "Gruppe 1, Yollu-Tok"
       "11 - Markt / Staat / Globalisierung"  "Gruppe 2, Knobloch"
     (in Semester 5 hieß das bei Management "Bergmann, TM+SP" und
     "Knoll, TM+HD").

     Die Wahl steht im Raum als Eintrag "einstellung-gruppen" und gilt
     damit auf allen Geräten und auf dem Server. Fällt bei der anderen
     Gruppe etwas aus, kommt dazu keine Meldung, und im Plan steht nur,
     was dich betrifft.

   DER EINTRAG

     { art: "einstellung", wahl: "<Titel>\t<Gruppe>\n<Titel>\t<Gruppe>",
       geaendert: <ms> }

     Die Wahl ist bewusst ein flacher Text und kein Objekt: der Abgleich
     vergleicht Felder als Text (siehe abdruck() in sync.js), und ein
     Objekt sähe dort immer gleich aus.

   WAS ALS FREMD GILT

     Ein Termin ist fremd, wenn für sein Modul eine Gruppe gewählt ist und
     sein Dozentenfeld eine ANDERE Gruppe nennt. Ein Termin ohne
     Gruppenangabe (gemeinsame Vorlesung, Klausur) bleibt immer sichtbar,
     und ohne Wahl ist alles sichtbar.
   ========================================================================= */
(function (wurzel) {
  "use strict";

  const KENNUNG = "einstellung-gruppen";

  /* Die Gruppenangabe im Dozentenfeld: "Gruppe 1" oder ein Kürzel wie
     "TM+SP". Leer, wenn keine drinsteht. */
  function gruppeVon(dozent) {
    const text = String(dozent || "");
    let treffer = text.match(/Gruppe\s*(\d+)/i);
    if (treffer) return "Gruppe " + treffer[1];
    treffer = text.match(/\b([A-ZÄÖÜ]{2,})\+([A-ZÄÖÜ]{2,})\b/);
    if (treffer) return treffer[1] + "+" + treffer[2];
    return "";
  }

  /* Die Module, die in mindestens zwei Gruppen laufen, mit ihren Gruppen:
     [{ titel, gruppen: [{ gruppe, dozent, anzahl }] }], nach Titel. */
  function paralleleModule(termine) {
    const nachTitel = new Map();
    for (const termin of termine || []) {
      if (!termin || typeof termin.titel !== "string") continue;
      const gruppe = gruppeVon(termin.dozent);
      if (!gruppe) continue;
      if (!nachTitel.has(termin.titel)) nachTitel.set(termin.titel, new Map());
      const gruppen = nachTitel.get(termin.titel);
      if (!gruppen.has(gruppe)) {
        // Der Name ohne die Gruppenangabe, für die Anzeige: "Yollu-Tok".
        const name = String(termin.dozent || "")
          .replace(/Gruppe\s*\d+/i, "").replace(/\b[A-ZÄÖÜ]{2,}\+[A-ZÄÖÜ]{2,}\b/, "")
          .replace(/^[\s,;]+|[\s,;]+$/g, "");
        gruppen.set(gruppe, { gruppe: gruppe, dozent: name, anzahl: 0 });
      }
      gruppen.get(gruppe).anzahl++;
    }
    const ergebnis = [];
    for (const [titel, gruppen] of nachTitel) {
      if (gruppen.size < 2) continue;
      ergebnis.push({
        titel: titel,
        gruppen: [...gruppen.values()].sort((a, b) => a.gruppe.localeCompare(b.gruppe, "de")),
      });
    }
    return ergebnis.sort((a, b) => a.titel.localeCompare(b.titel, "de"));
  }

  /* Text aus dem Eintrag -> { Titel: Gruppe }. Ein gelöschter oder
     fehlender Eintrag heißt: keine Wahl. */
  function wahlLesen(eintrag) {
    const wahl = {};
    if (!eintrag || eintrag.geloescht || typeof eintrag.wahl !== "string") return wahl;
    for (const zeile of eintrag.wahl.split("\n")) {
      const teile = zeile.split("\t");
      if (teile.length === 2 && teile[0] && teile[1]) wahl[teile[0]] = teile[1];
    }
    return wahl;
  }

  /* { Titel: Gruppe } -> Text für den Eintrag, sortiert, damit dieselbe
     Wahl auf jedem Gerät derselbe Text ist. */
  function wahlText(wahl) {
    return Object.keys(wahl || {})
      .filter(titel => wahl[titel] && titel.indexOf("\t") < 0 && titel.indexOf("\n") < 0)
      .sort()
      .map(titel => titel + "\t" + wahl[titel])
      .join("\n");
  }

  /* Gehört der Termin zu einer Gruppe, die du nicht besuchst? */
  function fremd(termin, wahl) {
    if (!termin || !wahl) return false;
    const gewaehlt = wahl[termin.titel];
    if (!gewaehlt) return false;
    const gruppe = gruppeVon(termin.dozent);
    return Boolean(gruppe) && gruppe !== gewaehlt;
  }

  /* Die Wahl aus den Einträgen eines Raums. */
  function wahlAusRaum(eintraege) {
    return wahlLesen(eintraege ? eintraege[KENNUNG] : null);
  }

  wurzel.Kursgruppen = {
    KENNUNG: KENNUNG,
    gruppeVon: gruppeVon,
    paralleleModule: paralleleModule,
    wahlLesen: wahlLesen,
    wahlText: wahlText,
    wahlAusRaum: wahlAusRaum,
    fremd: fremd,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
