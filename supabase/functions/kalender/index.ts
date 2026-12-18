/* =========================================================================
   Liefert Friedrichs Kalender: Stundenplan der HWR plus eigene Termine
   plus offene Aufgaben - in EINER Datei zum Abonnieren.

   Aufruf:  /functions/v1/kalender?code=<Geraetecode>
            /functions/v1/kalender?code=<Geraetecode>&plan=0

   Mit plan=0 bleibt der Stundenplan draussen - fuer den Fall, dass die
   HWR-Datei schon separat abonniert ist und sonst alles doppelt stuende.

   Aufspielen: diese Datei als index.ts, daneben gruppen.js aus dem
   Hauptordner des Projekts (wie bei planer-mcp mit vorkommen.js).

   WARUM DER STUNDENPLAN HIER MIT HINEIN GEHOERT

     Anfangs lieferte diese Funktion nur die eigenen Termine. Das war ein
     Fehler im Zuschnitt: wer einen Planer abonniert, erwartet darin
     seinen Tag - und nicht die Haelfte davon.

     Die HWR-Termine werden nicht neu berechnet, sondern aus der fertigen
     Datei uebernommen, die abgleich.py ohnehin schreibt. Dort sind der
     Faecherfilter und die Zeitkorrekturen schon angewandt und seit
     Monaten geprueft. Eine zweite Herleitung waere eine zweite Stelle, an
     der dasselbe anders herauskommen kann.

   KURSGRUPPEN (seit 18.12.2026)

     Die einzige Ausnahme davon: die Gruppe, die in der App gewaehlt ist
     (Eintrag "einstellung-gruppen" im Raum, siehe gruppen.js). Die kennt
     abgleich.py nicht, denn sie liegt im Raum und nicht im Repository.
     Termine einer anderen Gruppe desselben Moduls fallen hier heraus.
     Erkannt werden sie an Titel (SUMMARY) und Dozent (DESCRIPTION), so wie
     kalender_schreiben() in abgleich.py sie schreibt.

   WARUM EIN FEHLER HIER LAUT SEIN MUSS

     Ein Abonnement ist kein gewoehnlicher Abruf: die Kalender App
     ersetzt bei jedem Mal ihren gesamten Inhalt durch das, was
     zurueckkommt. Liefert diese Funktion also einmal einen Kalender ohne
     Vorlesungen, weil der Abruf der Plandatei gerade nicht klappte,
     verschwinden alle Vorlesungen aus dem Kalender - bis zum naechsten
     erfolgreichen Abruf, und der kann Stunden spaeter sein.

     Deshalb: erst ein zweiter Versuch, und wenn auch der scheitert, ein
     ehrlicher Fehler statt einer halben Datei. Die Kalender App behaelt
     dann, was sie hat. Ein "Abo nicht erreichbar" ist unangenehm, ein
     stillschweigend geleerter Stundenplan ist schlimmer.
   ========================================================================= */

import "./gruppen.js";

// deno-lint-ignore no-explicit-any
const GRUPPEN = (globalThis as any).Kursgruppen;

const URL_BASIS = Deno.env.get("SUPABASE_URL")!;
const DIENST_SCHLUESSEL = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const PLAN_ICS =
  "https://friedrichsternberg-web.github.io/stundenplan/daten/meine-termine.ics";

const ZEITZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Berlin",
  "X-LIC-LOCATION:Europe/Berlin",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0200",
  "TZNAME:CEST",
  "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0100",
  "TZNAME:CET",
  "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

function maskieren(text: string): string {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

// Gegenstueck zu maskieren(), fuer das Lesen aus der Plandatei.
function entmaskieren(text: string): string {
  return String(text ?? "").replace(/\\([\\;,nN])/g, (_, z) => (z === "n" || z === "N") ? "\n" : z);
}

/* Zeilen auf 75 Oktett kuerzen, Rest eingerueckt weiter.

   Gezaehlt werden Bytes, nicht Zeichen - ein Umlaut braucht zwei. Wer
   nach Zeichen faltet, zerschneidet irgendwann einen mittendrin, und die
   Datei ist unlesbar. */
function falten(zeile: string): string {
  const bytes = new TextEncoder().encode(zeile);
  if (bytes.length <= 75) return zeile;

  const teile: string[] = [];
  let rest = zeile;
  let grenze = 75;
  while (rest.length > 0) {
    let stueck = rest;
    while (new TextEncoder().encode(stueck).length > grenze) {
      stueck = stueck.slice(0, -1);
    }
    teile.push(stueck);
    rest = rest.slice(stueck.length);
    grenze = 74;
  }
  return teile.join("\r\n ");
}

function alsZeitstempel(datumZeit: string): string {
  return datumZeit.slice(0, 10).replace(/-/g, "")
       + "T" + datumZeit.slice(11, 16).replace(":", "") + "00";
}

function alsDatum(datumZeit: string): string {
  return datumZeit.slice(0, 10).replace(/-/g, "");
}

function tagDazu(datum: string, tage: number): string {
  const d = new Date(datum.slice(0, 10) + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

/* Holt die VEVENT-Bloecke aus der Stundenplandatei, je Termin ein Block
   aus seinen (gefalteten) Zeilen.

   Wirft, wenn es nicht klappt - siehe die Begruendung ganz oben. Zwei
   Versuche, weil ein einzelner Aussetzer beim Abruf haeufiger ist als
   eine echte Stoerung; beim Ausprobieren kam genau einmal eine leere
   Antwort, waehrend fuenf weitere Abrufe sauber durchliefen. */
async function planTermine(): Promise<string[][]> {
  let letzterFehler = "";

  for (let versuch = 1; versuch <= 2; versuch++) {
    try {
      const antwort = await fetch(PLAN_ICS + "?t=" + Date.now(), {
        signal: AbortSignal.timeout(12000),
      });
      if (!antwort.ok) {
        letzterFehler = "HTTP " + antwort.status;
        continue;
      }
      const roh = await antwort.text();

      const bloecke: string[][] = [];
      let block: string[] | null = null;
      for (const zeile of roh.split(/\r?\n/)) {
        if (zeile === "BEGIN:VEVENT") block = [];
        if (block) block.push(zeile);
        if (zeile === "END:VEVENT" && block) { bloecke.push(block); block = null; }
      }

      /* Eine Plandatei ohne einen einzigen Termin ist kein gueltiges
         Ergebnis, sondern ein Zeichen dafuer, dass etwas schieflief -
         Friedrich hat immer Vorlesungen. */
      if (bloecke.length === 0) {
        letzterFehler = "Plandatei enthielt keinen Termin";
        continue;
      }
      return bloecke;
    } catch (ausnahme) {
      letzterFehler = String((ausnahme as Error).message ?? ausnahme);
    }
  }

  throw new Error("Stundenplan nicht abrufbar: " + letzterFehler);
}

/* Titel und Dozent eines Blocks, so wie abgleich.py sie schreibt:
   SUMMARY ist "<Titel>" oder "<Titel> · <Anmerkung>", in DESCRIPTION
   steht eine Zeile "Dozent: ...". */
function blockLesen(block: string[]): { summary: string; dozent: string } {
  const entfaltet = block.join("\r\n").replace(/\r\n[ \t]/g, "").split("\r\n");
  let summary = "", dozent = "";
  for (const zeile of entfaltet) {
    if (zeile.startsWith("SUMMARY:")) summary = entmaskieren(zeile.slice(8));
    if (zeile.startsWith("DESCRIPTION:")) {
      const treffer = entmaskieren(zeile.slice(12)).match(/^Dozent: (.*)$/m);
      if (treffer) dozent = treffer[1];
    }
  }
  return { summary, dozent };
}

/* Gehoert der Block zu einer abgewaehlten Gruppe? Nur Module mit Wahl
   kommen in Frage; der Titel muss vorn im SUMMARY stehen. */
function fremderBlock(block: string[], wahl: Record<string, string>): boolean {
  const titel = Object.keys(wahl);
  if (!titel.length || !GRUPPEN) return false;
  const { summary, dozent } = blockLesen(block);
  const modul = titel.find(t => summary === t || summary.startsWith(t + " · "));
  return Boolean(modul) && GRUPPEN.fremd({ titel: modul, dozent }, wahl);
}

Deno.serve(async (anfrage) => {
  const adresse = new URL(anfrage.url);
  const code = (adresse.searchParams.get("code") || "")
    .toUpperCase().replace(/[^A-Z0-9]/g, "");
  const mitPlan = adresse.searchParams.get("plan") !== "0";

  if (code.length < 20) {
    return new Response("Kein oder zu kurzer Code.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  let antwort: Response;
  let planBloecke: string[][];
  try {
    [antwort, planBloecke] = await Promise.all([
      fetch(`${URL_BASIS}/rest/v1/rpc/dashboard_lesen`, {
        method: "POST",
        headers: {
          apikey: DIENST_SCHLUESSEL,
          Authorization: `Bearer ${DIENST_SCHLUESSEL}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ schluessel: code }),
      }),
      mitPlan ? planTermine() : Promise.resolve([] as string[][]),
    ]);
  } catch (ausnahme) {
    // Lieber ein ehrlicher Fehler als ein halber Kalender.
    return new Response(String((ausnahme as Error).message ?? ausnahme), {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (!antwort.ok) {
    return new Response("Ablage nicht erreichbar.", { status: 502 });
  }

  const stand = await antwort.json();
  const eintraege = (stand?.inhalt?.eintraege ?? {}) as Record<string, Record<string, unknown>>;

  const wahl = GRUPPEN ? GRUPPEN.wahlAusRaum(eintraege) : {};
  const planZeilen = planBloecke.filter(b => !fremderBlock(b, wahl)).flat();
  const ausgeblendet = planBloecke.length - planZeilen.filter(z => z === "BEGIN:VEVENT").length;

  const jetzt = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const kopf: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Friedrich//Uni-Dashboard//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Uni-Dashboard",
    "X-WR-TIMEZONE:Europe/Berlin",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...ZEITZONE,
  ];

  const eigene: string[] = [];
  let anzahlTermine = 0;
  let anzahlAufgaben = 0;

  for (const [kennung, eintrag] of Object.entries(eintraege)) {
    if (!eintrag || eintrag.geloescht) continue;

    const geaendert = Number(eintrag.geaendert) || 0;
    const stempel = geaendert
      ? new Date(geaendert).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z"
      : jetzt;

    // --- Eigener Termin ------------------------------------------------
    if (eintrag.art === "termin") {
      const titel = String(eintrag.titel ?? "").trim();
      const start = String(eintrag.start ?? "");
      if (!titel || start.length < 16) continue;
      const ende = String(eintrag.ende ?? "") || start;

      eigene.push("BEGIN:VEVENT");
      eigene.push(`UID:${kennung}@uni-dashboard`);
      eigene.push(`DTSTAMP:${jetzt}`);
      eigene.push(`LAST-MODIFIED:${stempel}`);

      if (eintrag.ganztags) {
        /* Das Ende ist AUSSCHLIESSEND: ein Termin am 25. endet am 26. Wer
           denselben Tag einsetzt, bekommt einen Termin ohne Dauer, den
           manche Kalender gar nicht anzeigen. */
        eigene.push(`DTSTART;VALUE=DATE:${alsDatum(start)}`);
        eigene.push(`DTEND;VALUE=DATE:${alsDatum(tagDazu(ende, 1))}`);
      } else {
        eigene.push(`DTSTART;TZID=Europe/Berlin:${alsZeitstempel(start)}`);
        eigene.push(`DTEND;TZID=Europe/Berlin:${alsZeitstempel(ende)}`);
      }

      eigene.push(`SUMMARY:${maskieren((eintrag.wichtig ? "★ " : "") + titel)}`);
      if (eintrag.ort) eigene.push(`LOCATION:${maskieren(String(eintrag.ort))}`);
      if (eintrag.notiz) eigene.push(`DESCRIPTION:${maskieren(String(eintrag.notiz))}`);
      eigene.push("END:VEVENT");
      anzahlTermine++;
      continue;
    }

    /* --- Offene Aufgabe als ganztaegiger Eintrag ------------------------

       Erledigtes kommt bewusst nicht mit: im Kalender steht, was noch
       ansteht. Hakt man eine Aufgabe ab, verschwindet sie beim naechsten
       Abruf von selbst. */
    if (eintrag.art === "aufgabe") {
      const text = String(eintrag.text ?? "").trim();
      const datum = String(eintrag.datum ?? "");
      if (!text || datum.length < 10 || eintrag.erledigt) continue;

      eigene.push("BEGIN:VEVENT");
      eigene.push(`UID:${kennung}@uni-dashboard`);
      eigene.push(`DTSTAMP:${jetzt}`);
      eigene.push(`LAST-MODIFIED:${stempel}`);
      eigene.push(`DTSTART;VALUE=DATE:${alsDatum(datum)}`);
      eigene.push(`DTEND;VALUE=DATE:${alsDatum(tagDazu(datum, 1))}`);
      eigene.push(`SUMMARY:${maskieren((eintrag.wichtig ? "★ " : "☐ ") + text)}`);
      eigene.push("END:VEVENT");
      anzahlAufgaben++;
      continue;
    }
  }

  /* Nur die eigenen Zeilen werden gefaltet. Die aus der Stundenplandatei
     sind es bereits - sie noch einmal durch die Faltung zu schicken waere
     zwar folgenlos, aber es hiesse, sich auf Glueck zu verlassen. */
  const datei = kopf.map(falten)
    .concat(eigene.map(falten))
    .concat(planZeilen)
    .concat(["END:VCALENDAR"])
    .join("\r\n") + "\r\n";

  const planAnzahl = planZeilen.filter(z => z === "BEGIN:VEVENT").length;

  return new Response(datei, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="uni-dashboard.ics"',
      "Cache-Control": "max-age=300",
      "X-Termine": String(anzahlTermine),
      "X-Aufgaben": String(anzahlAufgaben),
      "X-Stundenplan": String(planAnzahl),
      "X-Andere-Gruppe": String(ausgeblendet),
      "Access-Control-Allow-Origin": "*",
    },
  });
});
