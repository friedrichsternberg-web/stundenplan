/* =========================================================================
   BA-Cockpit-Connector für Claude (MCP über Streamable HTTP)  ·  29.12.2026

   Friedrich fügt diese Adresse in claude.ai als eigenen Connector hinzu:

     https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/ba-mcp

   Danach kann Claude im BA-Cockpit lesen und eintragen: offene Fragen,
   KI-Verzeichnis, Erhebungstage, Gespräche, Datenzugang, Anhang, Termine,
   Etappen, Schritte, Quellen, Zitate, Gliederung, Bausteine, Checklisten,
   Notizen und Boards. PDFs zu Quellen kann er hinzufügen, umhängen und
   löschen, und er sucht darin nach Textstellen. Claude schreibt keine Texte
   für die Arbeit; der Connector legt nur Einträge an, die Friedrich nennt.

   ANMELDUNG (OAuth 2.1, wie Claude es verlangt, Vorbild: planer-mcp)

     1. Claude fragt ohne Schlüssel an und bekommt 401 mit Verweis auf
        /.well-known/oauth-protected-resource.
     2. Claude registriert sich (/register). Die Kennung enthält nur die
        Rücksprungadressen; zugelassen sind allein die von Claude.
     3. /authorize leitet weiter auf ba-cockpit/verbinden.html. Dort meldet
        sich Friedrich mit seinem BA-Cockpit-Konto an und tippt "Verbinden".
     4. verbinden.html schickt seine Sitzung an /verbinden. Diese Funktion
        fragt Supabase, wem die Sitzung gehört, und gibt einen einmaligen
        Code an Claude zurück.
     5. Claude tauscht den Code bei /token gegen Schlüssel (PKCE S256).

   Gespeichert werden nur Prüfsummen (SHA-256) von Codes und Schlüsseln.

   DATEN

     Die Funktion arbeitet mit dem Dienstschlüssel, der die Zeilensperre
     (Row Level Security) umgeht. Deshalb filtert jede Anfrage selbst
     streng nach der user_id aus dem Schlüssel, und jeder Verweis auf eine
     andere Zeile (Quelle, Gliederungspunkt, Baustein) wird vorher geprüft.
   ========================================================================= */

const BASIS = "https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/ba-mcp";
const VERBINDEN_SEITE = "https://friedrichsternberg-web.github.io/stundenplan/ba-cockpit/verbinden.html";

const URL_BASIS = Deno.env.get("SUPABASE_URL")!;
const DIENST_SCHLUESSEL = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OEFFENTLICHER_SCHLUESSEL = Deno.env.get("SUPABASE_ANON_KEY") || "sb_publishable_d7pxVkeMCqwhFsLrupDovA_ag2SmffE";

const PROTOKOLLE = ["2025-11-25", "2025-06-18", "2025-03-26"];
const CODE_SEKUNDEN = 10 * 60;               // Anmeldecode: 10 Minuten
const ZUGRIFF_SEKUNDEN = 30 * 24 * 3600;     // Zugriffsschlüssel: 30 Tage
const ERNEUERN_SEKUNDEN = 365 * 24 * 3600;   // Erneuerungsschlüssel: 1 Jahr

/* Nur Claude (und für Tests localhost) darf Rücksprungadressen nennen.
   Sonst könnte jemand eine eigene Adresse eintragen und den Code abfangen. */
function rueckspringenErlaubt(uri: string): boolean {
  return /^https:\/\/(claude\.ai|claude\.com)\/api\/mcp\/auth_callback$/.test(uri)
    || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri);
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "www-authenticate, mcp-session-id",
};

function json(inhalt: unknown, status = 200, kopf: Record<string, string> = {}) {
  return new Response(JSON.stringify(inhalt), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store", ...kopf },
  });
}


/* --- Kleinkram ----------------------------------------------------------- */

function zufall(laenge: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(laenge));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Base64Url(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  let bin = "";
  for (const b of d) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlKodieren(text: string): string {
  return btoa(unescape(encodeURIComponent(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlLesen(text: string): string {
  const auffuellen = "=".repeat((4 - text.length % 4) % 4);
  return decodeURIComponent(escape(atob(text.replace(/-/g, "+").replace(/_/g, "/") + auffuellen)));
}

/* Das heutige Datum in Berlin als "2026-12-18". */
function heuteBerlin(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).slice(0, 10);
}
const WOCHENTAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
function tagText(tag: string): string {
  const d = new Date(tag + "T12:00:00Z");
  return WOCHENTAGE[d.getUTCDay()] + " " + tag.slice(8, 10) + "." + tag.slice(5, 7) + "." + tag.slice(0, 4);
}
function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(bis + "T12:00:00Z") - Date.parse(von + "T12:00:00Z")) / 86400000);
}

const ISTUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISTTAG = /^\d{4}-\d{2}-\d{2}$/;


/* --- Zugriff auf die Datenbank (PostgREST mit Dienstschlüssel) ---------- */

async function rest(methode: string, pfad: string, koerper?: unknown, prefer = "return=representation") {
  const antwort = await fetch(`${URL_BASIS}/rest/v1/${pfad}`, {
    method: methode,
    headers: {
      apikey: DIENST_SCHLUESSEL,
      Authorization: `Bearer ${DIENST_SCHLUESSEL}`,
      "Content-Type": "application/json",
      Prefer: prefer,
    },
    body: koerper === undefined ? undefined : JSON.stringify(koerper),
  });
  const roh = await antwort.text();
  if (!antwort.ok) {
    // Prüfregeln der Datenbank (CHECK) verständlich zurückgeben.
    let meldung = roh.slice(0, 300);
    try { const f = JSON.parse(roh); meldung = f.message || meldung; } catch { /* roh lassen */ }
    throw new Error("Datenbank: " + meldung);
  }
  return roh ? JSON.parse(roh) : null;
}

/* Liest alle Zeilen einer Tabelle, die dem Nutzer gehören. */
function zeilenLesen(tabelle: string, nutzer: string, zusatz = "") {
  return rest("GET", `${tabelle}?user_id=eq.${nutzer}&select=*${zusatz}`) as Promise<Record<string, unknown>[]>;
}


/* --- Regeln aus der App ----------------------------------------------------

   Wörtlich übernommen aus den Dateien fahrplan.js, literatur.js und
   hinweise.js in ba-cockpit/regeln/, die der Server nicht laden kann.
   Nur die Typangaben sind dazugekommen. Die Tests zu Fahrplan, Literatur
   und Hinweisen schlagen fehl, sobald beide Fassungen auseinanderlaufen. */

const NAECHSTE_SCHRITTE = 3;
const OHNE_TITEL = "o.T.";
const HOECHSTENS_HINWEISE = 5;
const FRAGE_GEDULD_TAGE = 14;

function etappeZustand(etappe: any, heute: any) {
  if (etappe.abgeschlossen) return "abgeschlossen";
  if (etappe.ende && etappe.ende < heute) return "ueberfaellig";
  if (!etappe.beginn && !etappe.ende) return "geplant";
  if (etappe.beginn && etappe.beginn > heute) return "geplant";
  return "laeuft";
}

function etappenSortieren(etappen: any[]) {
  return [...etappen].sort((erste, zweite) =>
    (erste.reihenfolge || 0) - (zweite.reihenfolge || 0)
    || (erste.erstellt_am || "").localeCompare(zweite.erstellt_am || ""));
}

function schritteSortieren(schritte: any[]) {
  return [...schritte].sort((erster, zweiter) =>
    (erster.reihenfolge || 0) - (zweiter.reihenfolge || 0)
    || (erster.erstellt_am || "").localeCompare(zweiter.erstellt_am || ""));
}

function schrittUeberfaellig(schritt: any, heute: any) {
  return !schritt.erledigt && !!schritt.faellig_am && schritt.faellig_am < heute;
}

function naechsteSchritte(schritte: any[], etappen: any[], heute: any, hoechstens: any = NAECHSTE_SCHRITTE) {
  const offene = schritteSortieren(schritte.filter(schritt => !schritt.erledigt));
  const mitDatum = offene.filter(schritt => schritt.faellig_am)
    .sort((erster, zweiter) => erster.faellig_am.localeCompare(zweiter.faellig_am));
  const ohneDatum = offene.filter(schritt => !schritt.faellig_am);
  const aktive = etappenSortieren(etappen)
    .filter(etappe => ["laeuft", "ueberfaellig"].includes(etappeZustand(etappe, heute)));
  return [
    ...mitDatum,
    ...ohneDatum.filter(schritt => !schritt.etappe_id),
    ...aktive.flatMap(etappe => ohneDatum.filter(schritt => schritt.etappe_id === etappe.id)),
  ].slice(0, hoechstens);
}

function doiKern(doi: any) {
  return String(doi || "").trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim();
}

function titelVergleichbar(titel: any) {
  return String(titel || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function istDieselbeQuelle(erste: any, zweite: any) {
  const ersteDoi = doiKern(erste.doi).toLowerCase();
  const zweiteDoi = doiKern(zweite.doi).toLowerCase();
  if (ersteDoi && zweiteDoi) return ersteDoi === zweiteDoi;
  // Zwei Quellen ohne Titel sind nicht automatisch dieselbe.
  if (erste.titel === OHNE_TITEL || zweite.titel === OHNE_TITEL) return false;
  return titelVergleichbar(erste.titel) === titelVergleichbar(zweite.titel)
    && (erste.jahr || null) === (zweite.jahr || null);
}

function fehlendeAngaben(quelle: any) {
  const fehlt = [];
  if (!quelle.titel || quelle.titel === OHNE_TITEL) fehlt.push("Titel");
  // Internetseiten haben oft keinen Verfasser, dafür brauchen sie Adresse und Abrufdatum.
  if (!(quelle.autoren || []).length && quelle.typ !== "internetquelle") fehlt.push("Autor");
  if (!quelle.jahr) fehlt.push("Jahr");
  if (quelle.typ === "zeitschriftenartikel" && !quelle.zeitschrift) fehlt.push("Zeitschrift");
  if (quelle.typ === "sammelwerksbeitrag" && !quelle.sammelwerk) fehlt.push("Sammelwerk");
  if (["buch", "sammelwerksbeitrag", "dissertation"].includes(quelle.typ) && !quelle.ort) fehlt.push("Ort");
  if (quelle.typ === "internetquelle" && !quelle.url) fehlt.push("URL");
  if (quelle.typ === "internetquelle" && !quelle.abrufdatum) fehlt.push("Abrufdatum");
  return fehlt;
}

function namenAufzaehlen(namen: any) {
  if (namen.length <= 2) return namen.join(", ");
  return `${namen.slice(0, 2).join(", ")} und ${namen.length - 2} weitere`;
}

function frageWartetSeit(frage: any) {
  return (frage.status === "angefragt" && frage.datum) || String(frage.erstellt_am).slice(0, 10);
}

function haktGerade(daten: Record<string, any[]>, heute: any) {
  const hinweise: any[] = [];
  const melden = (namen: any[], einzahl: any, mehrzahl: any, ziel: any) => {
    if (!namen.length) return;
    hinweise.push({ text: namen.length === 1 ? einzahl : `${namen.length} ${mehrzahl}`, details: namenAufzaehlen(namen), ziel });
  };

  melden(
    etappenSortieren(daten.etappen).filter(etappe => etappeZustand(etappe, heute) === "ueberfaellig").map(etappe => etappe.name),
    "Etappe überfällig", "Etappen überfällig", "#/cockpit/fahrplan");

  // Als Nachweis zählt die Datei im digitalen Anhang, nicht der Status.
  const erlaubt = daten.anhang.some(datei => datei.art === "ki_erlaubnis" && datei.abgelegt);
  if (daten.kiEintraege.length && !erlaubt) {
    const anzahl = daten.kiEintraege.length;
    hinweise.push({ text: "KI-Erlaubnis fehlt im Anhang", details: anzahl === 1 ? "1 KI-Eintrag" : `${anzahl} KI-Einträge`, ziel: "#/nachweise/anhang" });
  }

  melden(
    daten.fragen
      .filter(frage => frage.status !== "geklaert" && tageZwischen(frageWartetSeit(frage), heute) > FRAGE_GEDULD_TAGE)
      .map(frage => frage.frage),
    `Frage länger als ${FRAGE_GEDULD_TAGE} Tage offen`, `Fragen länger als ${FRAGE_GEDULD_TAGE} Tage offen`, "#/nachweise/fragen");

  const kernquellen = new Set(daten.quellen.filter(quelle => quelle.status === "kernquelle").map(quelle => quelle.id));
  const versorgt = new Set(daten.zuordnungen.filter(zuordnung => kernquellen.has(zuordnung.quelle_id)).map(zuordnung => zuordnung.baustein_id));
  melden(
    daten.bausteine.filter(baustein => !versorgt.has(baustein.id)).map(baustein => baustein.name),
    "Theoriebaustein ohne Kernquelle", "Theoriebausteine ohne Kernquelle", "#/literatur/pruefung");

  melden(
    daten.quellen
      .filter(quelle => quelle.typ === "internetquelle" && quelle.status !== "aussortiert" && !(quelle.pdf_vorhanden && quelle.abrufdatum))
      .map(quelle => quelle.titel),
    "Internetquelle ohne PDF oder Abrufdatum", "Internetquellen ohne PDF oder Abrufdatum", "#/literatur/pruefung");

  // Ein Gespräch, das erst noch stattfindet, braucht noch kein Protokoll.
  melden(
    daten.gespraeche
      .filter(gespraech => gespraech.protokollart === "keins" && !(gespraech.datum && gespraech.datum > heute))
      .map(gespraech => gespraech.partner),
    "Gespräch ohne Protokoll", "Gespräche ohne Protokoll", "#/empirie/gespraeche");

  return hinweise.slice(0, HOECHSTENS_HINWEISE);
}


/* --- Die Bereiche ---------------------------------------------------------

   Jeder Bereich beschreibt eine Tabelle: welche Felder Claude setzen darf,
   welcher Art sie sind und wie eine Zeile in der Liste aussieht. Aus dieser
   Beschreibung entstehen die Werkzeuge, ihre Eingabeschemata und die
   Prüfung der Eingaben. */

type Feld = {
  art: "text" | "lang" | "datum" | "zahl" | "ganz" | "haken" | "wahl" | "personen" | "bezug" | "namen";
  text: string;           // Beschreibung für Claude
  werte?: string[];       // bei "wahl"
  bezug?: string;         // bei "bezug": Bereich, auf den verwiesen wird
  pflicht?: boolean;
  speichern?: false;      // nicht direkt in die Tabelle (z. B. Bausteine einer Quelle)
};

type Bereich = {
  tabelle: string;
  name: string;           // Einzahl für Meldungen
  werkzeug?: string;      // Name des Anlege-Werkzeugs (PDFs haben eigene)
  beschreibung: string;
  felder: Record<string, Feld>;
  zeile: (z: Record<string, unknown>, d: Daten) => string;
  sortieren?: string;
  anhaengen?: "reihenfolge" | "position";   // neue Einträge ans Ende
  pruefen?: (werte: Record<string, unknown>, alt: Record<string, unknown> | null) => void;
  ergaenzen?: (werte: Record<string, unknown>, alt: Record<string, unknown> | null) => void;   // abgeleitete Spalten
  literatur?: true;       // Quellen und Zitate: Zahlen aus der Literatur sind erlaubt
};

/* Zusatzwissen, das manche Zeilen für ihre Anzeige brauchen: Quellen,
   Etappen und Boards nach Kennung, Kapitel als "2.1 Titel" und die Schritte. */
type Daten = {
  quellen: Map<string, Record<string, unknown>>;
  etappen: Map<string, Record<string, unknown>>;
  boards: Map<string, Record<string, unknown>>;
  anhang: Map<string, Record<string, unknown>>;
  kapitel: Map<string, string>;
  schritte: Record<string, unknown>[];
};

/* Vorgaben der HWR. Dieselben Werte stehen in
   ba-cockpit/regeln/vorgaben_hwr.js, die der Server nicht laden kann.
   tests/test_ba_seiten_regeln.js vergleicht beide Stellen. */
const SEITEN_MINIMUM = 40;
const SEITEN_MAXIMUM = 50;
const KI_ERLAUBNIS_STATUS = ["offen", "angefragt", "erteilt", "abgelehnt"];
const BEWERTUNGSFELDER = ["Inhalt", "Struktur und Argumentation", "Empirie und Praxisbezug", "Form"];

const personenKurz = (personen: unknown) => {
  const liste = Array.isArray(personen) ? personen as { nachname?: string }[] : [];
  if (!liste.length) return "o.V.";
  if (liste.length === 1) return String(liste[0].nachname || "");
  if (liste.length === 2) return `${liste[0].nachname}/${liste[1].nachname}`;
  return `${liste[0].nachname} u.a.`;
};
const belegKurz = (q: Record<string, unknown> | undefined) =>
  q ? `${personenKurz(q.autoren)} (${q.jahr ?? "o.J."})` : "unbekannte Quelle";
const seiten = (von: unknown, bis: unknown) => von ? `S. ${von}${bis && bis !== von ? "-" + bis : ""}` : "";
const teile = (...stuecke: unknown[]) => stuecke.filter(s => s !== null && s !== undefined && s !== "" && s !== false).join(" · ");
const kapitelText = (z: Record<string, unknown>, d: Daten) => z.kapitel_id ? "Kapitel: " + (d.kapitel.get(String(z.kapitel_id)) ?? "?") : "";
const datum = (t: unknown) => typeof t === "string" && ISTTAG.test(t) ? tagText(t) : "";

const zeitraum = (von: unknown, bis: unknown) =>
  von && bis ? `${datum(von)} bis ${datum(bis)}` : von ? `ab ${datum(von)}` : bis ? `bis ${datum(bis)}` : "ohne Zeitraum";

/* Ein Ende vor dem Beginn lehnt auch die Datenbank ab, aber unverständlich. */
function zeitraumPruefen(werte: Record<string, unknown>, alt: Record<string, unknown> | null) {
  const beginn = "beginn" in werte ? werte.beginn : alt?.beginn;
  const ende = "ende" in werte ? werte.ende : alt?.ende;
  if (beginn && ende && String(ende) < String(beginn)) throw new Error("Ende liegt vor Beginn.");
}

const ETAPPE_ZUSTAND: Record<string, string> = {
  abgeschlossen: "abgeschlossen", ueberfaellig: "ÜBERFÄLLIG", laeuft: "läuft", geplant: "geplant",
};

const BEREICHE: Record<string, Bereich> = {
  frage: {
    tabelle: "ba_fragen", name: "Frage", werkzeug: "frage_anlegen",
    beschreibung: "Offene Frage an die Praxis oder an den Betreuer. Unternehmenszahlen von Karls nur als Stichwort, nie als Zahl.",
    felder: {
      frage: { art: "text", text: "Die Frage, kurz", pflicht: true },
      ansprechpartner: { art: "text", text: "Wen fragen" },
      thema: { art: "text", text: "Stichwort zum Thema" },
      status: { art: "wahl", werte: ["offen", "angefragt", "geklaert"], text: "Stand, Vorgabe offen" },
      datum: { art: "datum", text: "Wann gefragt oder geklärt (YYYY-MM-DD)" },
      kapitel_id: { art: "bezug", bezug: "gliederung", text: "Kennung des Kapitels, zu dem die Frage gehört" },
      ergebnis: { art: "lang", text: "Antwort als Stichwort, keine Zahlen von Karls" },
    },
    zeile: (z, d) => teile(z.frage, z.status, z.ansprechpartner, z.thema, datum(z.datum), kapitelText(z, d), z.ergebnis ? "Ergebnis: " + z.ergebnis : ""),
    sortieren: "&order=erstellt_am",
  },
  ki: {
    tabelle: "ba_ki_protokoll", name: "KI-Eintrag", werkzeug: "ki_eintrag_anlegen",
    beschreibung: "Eintrag im KI-Verzeichnis (HWR: KI nur für Recherche, Rechtschreibung, Formatierung und nur mit Erlaubnis des Gutachters).",
    felder: {
      werkzeug: { art: "text", text: "Name des KI-Werkzeugs, z. B. Claude", pflicht: true },
      version: { art: "text", text: "Version oder Modell" },
      datum: { art: "datum", text: "Datum der Nutzung, Vorgabe heute" },
      einsatzform: { art: "wahl", werte: ["recherche", "rechtschreibung", "formatierung"], text: "Wofür", pflicht: true },
      betroffene_teile: { art: "text", text: "Welche Kapitel oder Teile betroffen sind" },
      prompt: { art: "lang", text: "Die Eingabe (Prompt)" },
      output_kurz: { art: "lang", text: "Ergebnis in Kurzform" },
      eigene_pruefung: { art: "lang", text: "Wie das Ergebnis geprüft wurde" },
      anhang_id: { art: "bezug", bezug: "anhang", text: "Datei mit dem Chatverlauf: Kennung aus lesen (anhang)" },
    },
    zeile: (z, d) => teile(datum(z.datum), z.werkzeug, z.version, z.einsatzform, z.betroffene_teile,
      z.anhang_id ? "Chatverlauf: " + (d.anhang.get(String(z.anhang_id))?.dateiname ?? "?") : ""),
    sortieren: "&order=datum,erstellt_am",
  },
  gespraech: {
    tabelle: "ba_gespraeche", name: "Gespräch", werkzeug: "gespraech_anlegen",
    beschreibung: "Gespräch mit einem Experten oder im Betrieb (für Protokoll und Anhang).",
    felder: {
      partner: { art: "text", text: "Gesprächspartner oder Funktion", pflicht: true },
      vertraulich: { art: "haken", text: "Name vertraulich" },
      unternehmen: { art: "text", text: "Unternehmen" },
      datum: { art: "datum", text: "Datum (YYYY-MM-DD)" },
      art: { art: "wahl", werte: ["persoenlich", "telefonisch"], text: "Wie geführt" },
      protokollart: { art: "wahl", werte: ["keins", "inhaltsprotokoll", "wortprotokoll"], text: "Art des Protokolls" },
      einwilligung: { art: "haken", text: "Einwilligung zur Aufnahme liegt vor" },
      audio_vorhanden: { art: "haken", text: "Aufnahme vorhanden" },
      im_anhang: { art: "haken", text: "Protokoll im Anhang abgelegt" },
    },
    zeile: z => teile(z.partner, z.vertraulich ? "vertraulich" : "", z.unternehmen, datum(z.datum), z.art, z.protokollart,
      z.audio_vorhanden && !z.einwilligung ? "AUDIO OHNE EINWILLIGUNG" : "", z.im_anhang ? "im Anhang" : ""),
    sortieren: "&order=datum,erstellt_am",
  },
  erhebungstag: {
    tabelle: "ba_erhebungstage", name: "Erhebungstag", werkzeug: "erhebungstag_anlegen",
    beschreibung: "Tag, an dem Friedrich im Park erhebt. Nur Planung und Stand, nie Messwerte oder Besucherzahlen.",
    felder: {
      datum: { art: "datum", text: "Datum (YYYY-MM-DD)", pflicht: true },
      auslastung: { art: "wahl", werte: ["niedrig", "mittel", "hoch"], text: "Erwartete Auslastung", pflicht: true },
      attraktionen: { art: "text", text: "Welche Attraktionen, mit Komma getrennt" },
      status: { art: "wahl", werte: ["geplant", "erledigt", "ausgefallen"], text: "Stand, Vorgabe geplant" },
      notiz: { art: "lang", text: "Wetter oder Besonderheiten, keine Zahlen von Karls" },
      daten_gesichert: { art: "haken", text: "Daten außerhalb der App gesichert" },
    },
    zeile: z => teile(datum(z.datum), "Auslastung " + z.auslastung, z.status, z.attraktionen,
      z.status === "erledigt" ? (z.daten_gesichert ? "Daten gesichert" : "Daten nicht gesichert") : "", z.notiz),
    sortieren: "&order=datum,erstellt_am",
  },
  datenzugang: {
    tabelle: "ba_datenzugang", name: "Datenzugang", werkzeug: "datenzugang_anlegen",
    beschreibung: "Daten, die Friedrich für die Arbeit braucht, und ob er sie bekommt. Nur die Bezeichnung, nie Werte.",
    felder: {
      bezeichnung: { art: "text", text: "Welche Daten, z. B. Kassendaten einer Saison", pflicht: true },
      status: { art: "wahl", werte: ["offen", "angefragt", "freigegeben", "abgelehnt"], text: "Stand, Vorgabe offen" },
    },
    zeile: z => teile(z.bezeichnung, z.status),
    sortieren: "&order=erstellt_am",
  },
  anhang: {
    tabelle: "ba_anhang", name: "Anhang-Datei", werkzeug: "anhang_anlegen",
    beschreibung: "Datei im digitalen Anhang (Register).",
    felder: {
      dateiname: { art: "text", text: "Dateiname", pflicht: true },
      art: { art: "wahl", werte: ["internetquelle", "intern", "gespraechsprotokoll", "audio", "ki_erlaubnis", "sonstiges"], text: "Art der Datei" },
      abgelegt: { art: "haken", text: "Schon im Anhang-Ordner" },
    },
    zeile: z => teile(z.dateiname, z.art, z.abgelegt ? "abgelegt" : "fehlt noch"),
    sortieren: "&order=erstellt_am",
  },
  termin: {
    tabelle: "ba_termine", name: "Termin", werkzeug: "termin_anlegen",
    beschreibung: "Termin oder Zeitraum der Bachelorarbeit (z. B. Betreuertreffen). Die festen Termine Themenvergabe, Praxisbeginn, Abgabe, Prüfung und Schreibmonat stehen schon da und werden mit eintrag_aendern gesetzt.",
    felder: {
      bezeichnung: { art: "text", text: "Bezeichnung", pflicht: true },
      beginn: { art: "datum", text: "Datum oder Beginn (YYYY-MM-DD)" },
      ende: { art: "datum", text: "Ende bei Zeiträumen (YYYY-MM-DD)" },
      hinweis: { art: "text", text: "Kurzer Hinweis" },
    },
    zeile: z => teile(z.bezeichnung, z.beginn ? datum(z.beginn) + (z.ende ? " bis " + datum(z.ende) : "") : "ohne Datum", z.hinweis),
    sortieren: "&order=reihenfolge,erstellt_am",
    anhaengen: "reihenfolge",
    pruefen: zeitraumPruefen,
  },
  etappe: {
    tabelle: "ba_etappen", name: "Etappe", werkzeug: "etappe_anlegen",
    beschreibung: "Etappe im Fahrplan (Zeitraum mit mehreren Schritten). Etappen dürfen sich überlappen. Abschließen (abgeschlossen: true) nur, wenn Friedrich es ausdrücklich sagt.",
    felder: {
      name: { art: "text", text: "Name", pflicht: true },
      beginn: { art: "datum", text: "Beginn (YYYY-MM-DD)" },
      ende: { art: "datum", text: "Ende (YYYY-MM-DD)" },
      fertig_wenn: { art: "text", text: "Woran man erkennt, dass die Etappe fertig ist" },
      abgeschlossen: { art: "haken", text: "Von Friedrich abgeschlossen" },
    },
    zeile: (z, d) => {
      const eigene = d.schritte.filter(s => s.etappe_id === z.id);
      return teile(z.name, zeitraum(z.beginn, z.ende), ETAPPE_ZUSTAND[etappeZustand(z, heuteBerlin())],
        `${eigene.filter(s => s.erledigt).length}/${eigene.length} Schritte erledigt`, z.fertig_wenn ? "Fertig, wenn: " + z.fertig_wenn : "");
    },
    sortieren: "&order=reihenfolge,erstellt_am",
    anhaengen: "reihenfolge",
    pruefen: zeitraumPruefen,
  },
  schritt: {
    tabelle: "ba_schritte", name: "Schritt", werkzeug: "schritt_anlegen",
    beschreibung: "Arbeitsschritt im Fahrplan (To-do der Bachelorarbeit). Passt er zu einer Etappe, etappe_id mitgeben.",
    felder: {
      text: { art: "text", text: "Der Schritt, kurz", pflicht: true },
      etappe_id: { art: "bezug", bezug: "etappe", text: "Kennung der Etappe (aus lesen etappen)" },
      faellig_am: { art: "datum", text: "Fällig am (YYYY-MM-DD)" },
      kapitel_id: { art: "bezug", bezug: "gliederung", text: "Kennung des Kapitels, zu dem der Schritt gehört" },
      erledigt: { art: "haken", text: "Erledigt" },
    },
    zeile: (z, d) => teile(z.erledigt ? "✓" : "○", z.text,
      z.erledigt ? (z.erledigt_am ? "erledigt " + datum(z.erledigt_am) : "")
        : (z.faellig_am ? `fällig ${datum(z.faellig_am)}${schrittUeberfaellig(z, heuteBerlin()) ? " ÜBERFÄLLIG" : ""}` : ""),
      z.etappe_id ? "Etappe: " + (d.etappen.get(String(z.etappe_id))?.name ?? "?") : "",
      kapitelText(z, d)),
    // Das Erledigt-Datum folgt dem Haken, wie in der App.
    ergaenzen: (werte, alt) => {
      if (werte.erledigt === undefined || werte.erledigt === (alt?.erledigt ?? false)) return;
      werte.erledigt_am = werte.erledigt ? heuteBerlin() : null;
    },
    sortieren: "&order=reihenfolge,erstellt_am",
    anhaengen: "reihenfolge",
  },
  quelle: {
    tabelle: "ba_quellen", name: "Quelle", werkzeug: "quelle_anlegen", literatur: true,
    beschreibung: "Literaturquelle. Nur Angaben, die Friedrich nennt oder die bibliografisch belegt sind; nichts erfinden.",
    felder: {
      typ: { art: "wahl", werte: ["buch", "zeitschriftenartikel", "sammelwerksbeitrag", "dissertation", "internetquelle", "datenquelle", "unternehmensintern"], text: "Art der Quelle", pflicht: true },
      titel: { art: "text", text: "Titel", pflicht: true },
      autoren: { art: "personen", text: "Autoren in Reihenfolge; leer heißt o.V." },
      jahr: { art: "ganz", text: "Erscheinungsjahr; leer heißt o.J." },
      herausgeber: { art: "personen", text: "Herausgeber (Sammelwerk)" },
      sammelwerk: { art: "text", text: "Titel des Sammelwerks" },
      zeitschrift: { art: "text", text: "Name der Zeitschrift" },
      jahrgang: { art: "text", text: "Jahrgang" },
      heft: { art: "text", text: "Heft oder Nummer" },
      ort: { art: "text", text: "Verlagsort; leer heißt o.O." },
      auflage: { art: "text", text: "Auflage, z. B. 3. Aufl." },
      seite_von: { art: "ganz", text: "Erste Seite (Artikel, Beitrag)" },
      seite_bis: { art: "ganz", text: "Letzte Seite" },
      website_name: { art: "text", text: "Name der Website" },
      doi: { art: "text", text: "DOI ohne https://doi.org/" },
      url: { art: "text", text: "Internetadresse" },
      abrufdatum: { art: "datum", text: "Abrufdatum (Internetquellen)" },
      status: { art: "wahl", werte: ["kernquelle", "ergaenzung", "aussortiert"], text: "Bedeutung, Vorgabe ergaenzung" },
      lesestatus: { art: "wahl", werte: ["ungelesen", "angelesen", "gelesen"], text: "Wie weit Friedrich die Quelle gelesen hat, nur nach seiner Angabe; Vorgabe ungelesen" },
      kernaussage: { art: "lang", text: "Friedrichs eigene Stichworte zur Quelle, nur in seinen Worten. Nichts selbst formulieren." },
      wissenschaftlich: { art: "haken", text: "Wissenschaftlich, Vorgabe ja" },
      primaerquelle: { art: "haken", text: "Primärquelle, Vorgabe ja" },
      standardwerk: { art: "haken", text: "Standardwerk (zählt nicht zum Durchschnittsalter)" },
      kapitel_id: { art: "bezug", bezug: "gliederung", text: "Kennung des Gliederungspunkts, in dem die Quelle gebraucht wird" },
      pdf_vorhanden: { art: "haken", text: "PDF gesichert" },
      pdf_dateiname: { art: "text", text: "Dateiname des PDFs" },
      bausteine: { art: "namen", text: "Theorie-Bausteine, denen die Quelle zugeordnet ist (Namen wie in lesen bausteine)", speichern: false },
    },
    zeile: (z, d) => {
      const fehlt = fehlendeAngaben(z);
      return teile(belegKurz(z), z.titel, z.typ, z.status, z.lesestatus, z.wissenschaftlich === false ? "nicht wissenschaftlich" : "", z.primaerquelle === false ? "Sekundärquelle" : "",
        kapitelText(z, d), fehlt.length ? "fehlt: " + fehlt.join(", ") : "",
        // Nur in der Liste bekannt: Liegt schon eine PDF in der App?
        z.mitPdf === undefined ? "" : z.mitPdf ? "PDF in der App" : "keine PDF in der App" + (z.pdf_dateiname ? ` (heißt ${z.pdf_dateiname})` : ""));
    },
    sortieren: "&order=erstellt_am",
  },
  datei: {
    tabelle: "ba_quellen_dateien", name: "PDF", literatur: true,
    beschreibung: "PDF einer Quelle.",
    felder: {
      quelle_id: { art: "bezug", bezug: "quelle", text: "Kennung der Quelle (aus lesen quellen)", pflicht: true },
      name: { art: "text", text: "Dateiname", pflicht: true },
    },
    ergaenzen: werte => { if (werte.name !== undefined) werte.name = dateiname(werte.name); },
    zeile: (z, d) => teile(z.name, belegKurz(d.quellen.get(String(z.quelle_id))), z.seiten ? `${z.seiten} S.` : "",
      `${(Number(z.groesse) / 1024 / 1024).toFixed(1).replace(".", ",")} MB`,
      z.textseiten === null || z.textseiten === undefined ? "noch nicht eingelesen" : z.textseiten === 0 ? "Scan, nicht durchsuchbar" : ""),
    sortieren: "&order=erstellt_am",
  },
  zitat: {
    tabelle: "ba_zitate", name: "Zitat", werkzeug: "zitat_anlegen", literatur: true,
    beschreibung: "Zitat oder Notiz zu einer Quelle mit Seitenangabe. Nur, was Friedrich aus der Quelle nennt.",
    felder: {
      quelle_id: { art: "bezug", bezug: "quelle", text: "Kennung der Quelle (aus lesen quellen)", pflicht: true },
      inhalt: { art: "lang", text: "Zitat oder sinngemäße Notiz", pflicht: true },
      kapitel_id: { art: "bezug", bezug: "gliederung", text: "Kennung des Kapitels, in dem das Zitat stehen soll" },
      seite_von: { art: "ganz", text: "Seite" },
      seite_bis: { art: "ganz", text: "Bis Seite (nie ff.)" },
      woertlich: { art: "haken", text: "Wörtliches Zitat" },
      geprueft: { art: "haken", text: "Am Original geprüft" },
    },
    zeile: (z, d) => teile(belegKurz(d.quellen.get(String(z.quelle_id))), seiten(z.seite_von, z.seite_bis), z.woertlich ? "wörtlich" : "sinngemäß", z.geprueft ? "geprüft" : "", kapitelText(z, d), `„${String(z.inhalt).slice(0, 160)}“`),
    sortieren: "&order=erstellt_am",
  },
  gliederung: {
    tabelle: "ba_gliederung", name: "Gliederungspunkt", werkzeug: "gliederungspunkt_anlegen",
    beschreibung: "Punkt der Gliederung. Ohne parent_id ein Hauptkapitel, sonst Unterpunkt; neue Punkte kommen ans Ende ihrer Ebene.",
    felder: {
      titel: { art: "text", text: "Überschrift", pflicht: true },
      parent_id: { art: "bezug", bezug: "gliederung", text: "Kennung des übergeordneten Punkts; leer für Hauptkapitel" },
      position: { art: "ganz", text: "Stelle innerhalb der Ebene (0 = erste); nur zum Umsortieren" },
      soll_seiten: { art: "zahl", text: "Geplante Seiten" },
      ist_seiten: { art: "zahl", text: "Geschriebene Seiten" },
      status: { art: "wahl", werte: ["offen", "entwurf", "ueberarbeitet", "fertig"], text: "Stand" },
      rolle: { art: "wahl", werte: ["normal", "einleitung", "schluss"], text: "Einleitung oder Schluss (für die Seitenregeln)" },
    },
    zeile: z => teile(z.titel, `${z.ist_seiten ?? 0}/${z.soll_seiten ?? "–"} S.`, z.status, z.rolle !== "normal" ? z.rolle : ""),
    sortieren: "&order=position,erstellt_am",
    anhaengen: "position",
  },
  baustein: {
    tabelle: "ba_bausteine", name: "Baustein", werkzeug: "baustein_anlegen",
    beschreibung: "Theorie-Baustein, dem Quellen zugeordnet werden (Ampel: ab 3 Kernquellen grün).",
    felder: { name: { art: "text", text: "Name", pflicht: true } },
    zeile: z => String(z.name),
    sortieren: "&order=reihenfolge,erstellt_am",
    anhaengen: "reihenfolge",
  },
  checkpunkt: {
    tabelle: "ba_checkpunkte", name: "Checkpunkt", werkzeug: "checkpunkt_anlegen",
    beschreibung: "Punkt einer Checkliste: abgabe (Cockpit), formalia oder selbstcheck (nach den vier HWR-Bewertungsfeldern, mit Ampel).",
    felder: {
      liste: { art: "wahl", werte: ["abgabe", "formalia", "selbstcheck"], text: "Welche Liste", pflicht: true },
      text: { art: "text", text: "Der Punkt", pflicht: true },
      gruppe: { art: "wahl", werte: BEWERTUNGSFELDER, text: "Nur bei selbstcheck: Bewertungsfeld" },
      erledigt: { art: "haken", text: "Erledigt (abgabe, formalia)" },
      ampel: { art: "wahl", werte: ["rot", "gelb", "gruen"], text: "Nur bei selbstcheck: Einschätzung" },
    },
    zeile: z => teile(z.liste, z.gruppe, z.erledigt ? "✓" : "", z.ampel, z.text),
    sortieren: "&order=liste,reihenfolge,erstellt_am",
    anhaengen: "reihenfolge",
    pruefen: (werte, alt) => {
      const liste = werte.liste ?? alt?.liste;
      if (liste === "selbstcheck" && !(werte.gruppe ?? alt?.gruppe)) {
        throw new Error("Beim Selbstcheck fehlt die gruppe: " + BEWERTUNGSFELDER.join(", "));
      }
    },
  },
  fuellwort: {
    tabelle: "ba_fuellwoerter", name: "Füllwort", werkzeug: "fuellwort_anlegen",
    beschreibung: "Wort, das der Stilcheck markieren soll.",
    felder: { wort: { art: "text", text: "Das Wort", pflicht: true } },
    zeile: z => String(z.wort),
    sortieren: "&order=wort",
  },
  board: {
    tabelle: "ba_boards", name: "Board", werkzeug: "board_anlegen",
    beschreibung: "Board für Notizen, etwa je Thema oder Kapitel eines.",
    felder: { name: { art: "text", text: "Name des Boards, kurz", pflicht: true } },
    zeile: z => String(z.name),
    sortieren: "&order=reihenfolge,erstellt_am",
    anhaengen: "reihenfolge",
  },
  notiz: {
    tabelle: "ba_notizen", name: "Notiz", werkzeug: "notiz_anlegen",
    beschreibung: "Notizfeld auf dem Notizbrett, für Gedanken und Brainstorming. Ein Gedanke je Feld, in Friedrichs Worten. Die App legt es unter die vorhandenen Felder.",
    felder: {
      text: { art: "lang", text: "Text der Notiz, Zeilenumbrüche sind erlaubt", pflicht: true },
      farbe: { art: "wahl", werte: ["weiss", "gelb", "gruen", "blau", "rosa"], text: "Farbe des Felds, Standard weiss" },
      board_id: { art: "bezug", bezug: "board", text: "Kennung des Boards. Ohne Angabe landet die Notiz im ersten" },
    },
    // Auf einem anderen Board sucht die App einen neuen Platz.
    ergaenzen: (werte, alt) => {
      if (alt && "board_id" in werte && werte.board_id !== alt.board_id) Object.assign(werte, { x: null, y: null });
    },
    zeile: (z, d) => {
      const text = String(z.text).replace(/\s*\n\s*/g, " / ");
      return teile(text.length > 200 ? text.slice(0, 200) + " …" : text, z.farbe === "weiss" ? "" : z.farbe,
        d.boards.has(String(z.board_id)) ? "Board: " + d.boards.get(String(z.board_id))?.name : "");
    },
    sortieren: "&order=y,x,erstellt_am",
  },
};

/* Mehrzahl, wie Claude sie bei lesen angibt. */
const MEHRZAHL: Record<string, string> = {
  fragen: "frage", ki: "ki", erhebungstage: "erhebungstag", gespraeche: "gespraech", datenzugang: "datenzugang", anhang: "anhang", termine: "termin",
  etappen: "etappe", schritte: "schritt", quellen: "quelle", dateien: "datei", zitate: "zitat", gliederung: "gliederung",
  bausteine: "baustein", checklisten: "checkpunkt", fuellwoerter: "fuellwort", boards: "board", notizen: "notiz",
};
function bereichFinden(name: unknown): [string, Bereich] {
  const schluessel = MEHRZAHL[String(name)] || String(name);
  const bereich = BEREICHE[schluessel];
  if (!bereich) throw new Error("Unbekannter Bereich. Möglich: " + Object.keys(MEHRZAHL).join(", "));
  return [schluessel, bereich];
}


/* --- Prüfung der Eingaben ------------------------------------------------ */

/* Keine Zahlen von Karls: Geldbeträge, Zahlen zu Umsatz, Kosten oder
   Gehältern und Besucherzahlen werden abgewiesen. Dieselben Regeln stehen in
   ba-cockpit/regeln/firmenzahlen.js, die der Server nicht laden kann.
   tests/test_ba_firmenzahlen_regeln.js vergleicht beide Stellen. */

/* Bausteine der Suchmuster. Die Lücke steht zwischen Stichwort und Zahl. */
const FZ_JAHR = "(?:19|20)\\d\\d\\b";
const FZ_KEINE_MENGE = `(?!${FZ_JAHR}|\\d{1,2}\\.\\s?(?:\\d{1,2}\\.|jan|feb|mär|apr|mai|jun|jul|aug|sep|okt|nov|dez)`
  + "|\\d{1,2}\\s*(?:jahr|monat|woche|tag|saison|quartal|stunde|uhr))";
const FZ_LUECKE = "(?:(?!kapitel|abschnitt|seite|frage|schritt|anhang|tabelle|\\bq[1-4]\\b)[^\\d?!;\\n]){0,25}";
const FZ_ABSTAND = `${FZ_LUECKE}(?:${FZ_JAHR}${FZ_LUECKE})?${FZ_KEINE_MENGE}`;
const FZ_GROSSE_ZAHL = "(?:\\d{1,3}(?:[. ]\\d{3})+|\\d{4,}|\\d+(?:,\\d+)?\\s*(?:tsd|tausend|mio|millionen))\\b\\.?";
const FZ_BESUCHER = "[a-zäöü]*(?:besucher|gäste|besucherinnen|personen|eintritte|tickets)n?\\b";

const FIRMENZAHLEN = [
  // 4.500 €, 3 Mio.
  "\\d[\\d.,]*\\s*(?:€|eur\\b|euro\\b|tsd\\.?\\s*€|mio\\b)|(?:€|\\beuro?)\\s*\\d[\\d.,]*",
  // Personalkosten: 40. "Festgehalten" und "Erkenntnisgewinn" sind keine Stichworte.
  `(?:umsatz|umsätze|erlös|personalkosten|lohnkosten|stundenlohn|\\b(?:brutto|netto|monats|jahres)?gehalt(?!en)|gehälter|\\b(?:jahres|roh|rein|netto)?gewinne?\\b|\\bebit)${FZ_ABSTAND}\\d[\\d.,]*`,
  // Besucherzahl 2026: 850
  `(?:besucherzahl|gästezahl|besucheraufkommen)${FZ_ABSTAND}(?:${FZ_GROSSE_ZAHL}|\\d{3,})`,
  // Besucher am Samstag: 4.500
  `${FZ_BESUCHER}${FZ_ABSTAND}${FZ_GROSSE_ZAHL}`,
  // 12.000 zahlende Besucher
  `(?:^|[^\\d.,])(?!${FZ_JAHR})${FZ_GROSSE_ZAHL}\\s*(?:[a-zäöüß]+\\s+)?${FZ_BESUCHER}`,
  // 800 Gäste pro Stunde
  `\\d{3,}\\s*(?:[a-zäöüß]+\\s+)?${FZ_BESUCHER}\\s*(?:/|pro\\b|je\\b|täglich|stündlich)`,
].map(muster => new RegExp(muster, "i"));

/* Die erste gefundene Stelle als Text, sonst null. */
function firmenzahlFinden(text: any) {
  for (const muster of FIRMENZAHLEN) {
    const treffer = muster.exec(String(text || ""));
    if (treffer) return treffer[0].replace(/^[^\wäöü€]+/i, "").trim();
  }
  return null;
}
function keineFirmenzahlen(text: string) {
  const stelle = firmenzahlFinden(text);
  if (stelle) throw new Error(`Keine Zahlen von Karls speichern (Umsätze, Kosten, Gehälter, Besucherzahlen): „${stelle}“. Nur als Stichwort, ohne Wert.`);
}

function personenLesen(wert: unknown, name: string) {
  if (wert === null || wert === undefined || wert === "") return [];
  const liste = Array.isArray(wert) ? wert : String(wert).split(";");
  return liste.map(person => {
    if (typeof person === "string") {
      const komma = person.indexOf(",");
      return komma < 0 ? { nachname: person.trim(), vorname: "" }
        : { nachname: person.slice(0, komma).trim(), vorname: person.slice(komma + 1).trim() };
    }
    if (person && typeof person === "object" && typeof (person as Record<string, unknown>).nachname === "string") {
      const p = person as Record<string, unknown>;
      return { nachname: String(p.nachname).trim().slice(0, 100), vorname: String(p.vorname ?? "").trim().slice(0, 100) };
    }
    throw new Error(`${name}: Liste aus {nachname, vorname} erwartet.`);
  }).filter(p => p.nachname);
}

/* Prüft die Eingaben eines Werkzeugs und baut daraus die Zeile für die
   Tabelle. Bei neuen Einträgen müssen die Pflichtfelder da sein. */
function werteBauen(bereich: Bereich, eingabe: Record<string, unknown>, neu: boolean) {
  const werte: Record<string, unknown> = {};
  const zusatz: Record<string, unknown> = {};
  for (const [name, wert] of Object.entries(eingabe)) {
    const feld = bereich.felder[name];
    if (!feld) throw new Error(`Unbekanntes Feld „${name}“. Möglich: ${Object.keys(bereich.felder).join(", ")}`);
    const leer = wert === null || wert === undefined || (typeof wert === "string" && !wert.trim());
    if (leer && feld.pflicht) throw new Error(`${name} darf nicht leer sein.`);
    let gesetzt: unknown = null;
    if (!leer) {
      switch (feld.art) {
        case "text": case "lang": {
          gesetzt = String(wert).trim().slice(0, feld.art === "text" ? 500 : 5000);
          if (!bereich.literatur) keineFirmenzahlen(String(gesetzt));
          break;
        }
        case "datum":
          if (typeof wert !== "string" || !ISTTAG.test(wert) || isNaN(Date.parse(wert))) throw new Error(`${name}: Datum als YYYY-MM-DD.`);
          gesetzt = wert; break;
        case "zahl": case "ganz": {
          const zahl = Number(String(wert).replace(",", "."));
          if (!isFinite(zahl) || zahl < 0) throw new Error(`${name}: keine gültige Zahl.`);
          gesetzt = feld.art === "ganz" ? Math.round(zahl) : Math.round(zahl * 10) / 10; break;
        }
        case "haken":
          if (typeof wert !== "boolean") throw new Error(`${name}: true oder false.`);
          gesetzt = wert; break;
        case "wahl":
          if (!feld.werte!.includes(String(wert))) throw new Error(`${name}: einer von ${feld.werte!.join(", ")}.`);
          gesetzt = String(wert); break;
        case "personen":
          gesetzt = personenLesen(wert, name); break;
        case "bezug":
          if (!ISTUUID.test(String(wert))) throw new Error(`${name}: Kennung (UUID) aus lesen erwartet.`);
          gesetzt = String(wert); break;
        case "namen":
          gesetzt = (Array.isArray(wert) ? wert : [wert]).map(n => String(n).trim()).filter(Boolean); break;
      }
    } else if (feld.art === "personen" || feld.art === "namen") {
      gesetzt = [];
    } else if (feld.art === "haken") {
      throw new Error(`${name}: true oder false.`);
    }
    (feld.speichern === false ? zusatz : werte)[name] = gesetzt;
  }
  if (neu) {
    for (const [name, feld] of Object.entries(bereich.felder)) {
      if (feld.pflicht && (werte[name] === undefined || werte[name] === null)) throw new Error(`${name} fehlt.`);
    }
  }
  return { werte, zusatz };
}

/* Verweise auf andere Zeilen müssen dem Nutzer gehören. */
async function verweisePruefen(bereich: Bereich, werte: Record<string, unknown>, nutzer: string, eigeneId?: string) {
  for (const [name, feld] of Object.entries(bereich.felder)) {
    if (feld.art !== "bezug" || !werte[name]) continue;
    const ziel = BEREICHE[feld.bezug!];
    const treffer = await rest("GET", `${ziel.tabelle}?user_id=eq.${nutzer}&id=eq.${werte[name]}&select=id`);
    if (!treffer.length) throw new Error(`${name}: kein ${ziel.name} mit dieser Kennung. Erst lesen.`);
    if (eigeneId && werte[name] === eigeneId) throw new Error(`${name}: ein Punkt kann nicht unter sich selbst stehen.`);
  }
}

/* Bausteine einer Quelle: erst die Namen in Kennungen umsetzen (vor dem
   Speichern, damit ein Tippfehler nichts halb anlegt), dann zuordnen. */
async function bausteinKennungen(namen: string[], nutzer: string) {
  const alle = await zeilenLesen("ba_bausteine", nutzer);
  return namen.map(name => {
    const treffer = alle.find(b => String(b.name).toLowerCase() === name.toLowerCase());
    if (!treffer) throw new Error(`Baustein „${name}“ gibt es nicht. Vorhanden: ${alle.map(b => b.name).join(", ") || "keine"} (baustein_anlegen legt einen an).`);
    return String(treffer.id);
  });
}
async function bausteineZuordnen(quelleId: string, ids: string[], nutzer: string) {
  await rest("DELETE", `ba_quellen_bausteine?user_id=eq.${nutzer}&quelle_id=eq.${quelleId}`, undefined, "return=minimal");
  if (ids.length) {
    await rest("POST", "ba_quellen_bausteine",
      [...new Set(ids)].map(baustein_id => ({ user_id: nutzer, quelle_id: quelleId, baustein_id })), "return=minimal");
  }
}

/* Unterpunkte eines Gliederungspunkts, um Kreise beim Umhängen zu verhindern. */
async function nachkommen(id: string, nutzer: string): Promise<Set<string>> {
  const punkte = await zeilenLesen("ba_gliederung", nutzer, "&select=id,parent_id");
  const ergebnis = new Set<string>();
  const suchen = (eltern: string) => {
    for (const p of punkte) if (p.parent_id === eltern && !ergebnis.has(String(p.id))) { ergebnis.add(String(p.id)); suchen(String(p.id)); }
  };
  suchen(id);
  return ergebnis;
}

/* Die nächste freie Stelle am Ende einer Liste oder Gliederungsebene. */
async function naechsteStelle(bereich: Bereich, werte: Record<string, unknown>, nutzer: string) {
  const spalte = bereich.anhaengen!;
  let filter = "";
  if (spalte === "position") filter = werte.parent_id ? `&parent_id=eq.${werte.parent_id}` : "&parent_id=is.null";
  if (bereich.tabelle === "ba_checkpunkte") filter = `&liste=eq.${werte.liste}`;
  const zeilen = await zeilenLesen(bereich.tabelle, nutzer, `&select=${spalte}${filter}&order=${spalte}.desc&limit=1`);
  return zeilen.length ? Number(zeilen[0][spalte] || 0) + 1 : (spalte === "position" ? 0 : 1);
}


/* --- Anzeige ---------------------------------------------------------- */

async function datenFuer(schluessel: string, nutzer: string): Promise<Daten> {
  const laden = async (tabelle: string, fuer: string[]) => fuer.includes(schluessel) ? await zeilenLesen(tabelle, nutzer) : [];
  const nachKennung = (zeilen: Record<string, unknown>[]) => new Map(zeilen.map(z => [String(z.id), z]));
  const [quellen, etappen, gliederung, schritte, boards, anhang] = await Promise.all([
    laden("ba_quellen", ["zitat", "datei"]),
    laden("ba_etappen", ["schritt"]),
    laden("ba_gliederung", ["schritt", "quelle", "zitat", "frage"]),
    laden("ba_schritte", ["etappe"]),
    laden("ba_boards", ["notiz"]),
    laden("ba_anhang", ["ki"]),
  ]);
  const kapitel = new Map(gliederungBaum(gliederung).map(({ punkt, nummer }) => [String(punkt.id), `${nummer} ${punkt.titel}`]));
  return { quellen: nachKennung(quellen), etappen: nachKennung(etappen), boards: nachKennung(boards), anhang: nachKennung(anhang), kapitel, schritte };
}

/* Seiten der Gliederung, nach derselben Regel wie in der App
   (ba-cockpit/regeln/seiten.js): Haben Unterpunkte eigene Werte, zählt
   ihre Summe, sonst der Wert des Kapitels selbst. */
function gliederungSeiten(punkte: Record<string, unknown>[], feld: string) {
  const runden = (wert: number) => Math.round(wert * 10) / 10;
  const jePunkt = new Map<string, number>();
  const rechnen = (punkt: Record<string, unknown>): number => {
    const kinder = punkte.filter(p => p.parent_id === punkt.id);
    const kinderSumme = runden(kinder.reduce((summe, kind) => summe + rechnen(kind), 0));
    const wert = kinderSumme > 0 ? kinderSumme : Number(punkt[feld]) || 0;
    jePunkt.set(String(punkt.id), wert);
    return wert;
  };
  const summe = runden(punkte.filter(p => !p.parent_id).reduce((bisher, punkt) => bisher + rechnen(punkt), 0));
  return { summe, jePunkt };
}

/* Alle Gliederungspunkte in Lesereihenfolge mit ihrer Nummer, etwa "2.1". */
function gliederungBaum(punkte: Record<string, unknown>[]) {
  const ergebnis: { punkt: Record<string, unknown>; nummer: string }[] = [];
  const ebene = (eltern: unknown, vorsatz: string) => {
    punkte.filter(p => (p.parent_id ?? null) === (eltern ?? null))
      .sort((a, b) => Number(a.position) - Number(b.position))
      .forEach((punkt, i) => {
        ergebnis.push({ punkt, nummer: vorsatz + (i + 1) });
        ebene(punkt.id, vorsatz + (i + 1) + ".");
      });
  };
  ebene(null, "");
  return ergebnis;
}

/* Gliederung als nummerierter Baum: "2.1 Titel". Bei Oberkapiteln steht
   die errechnete Summe der Unterpunkte. */
function gliederungZeilen(punkte: Record<string, unknown>[], bereich: Bereich, daten: Daten) {
  const ist = gliederungSeiten(punkte, "ist_seiten").jePunkt;
  const soll = gliederungSeiten(punkte, "soll_seiten").jePunkt;
  return gliederungBaum(punkte).map(({ punkt, nummer }) => {
    const mitSeiten = { ...punkt, ist_seiten: ist.get(String(punkt.id)), soll_seiten: soll.get(String(punkt.id)) || punkt.soll_seiten };
    return `${"  ".repeat(nummer.split(".").length - 1)}${nummer} ${bereich.zeile(mitSeiten, daten)} [${punkt.id}]`;
  });
}

/* Namen der Bausteine je Quelle. */
async function bausteineJeQuelle(nutzer: string) {
  const [bausteine, zuordnungen] = await Promise.all([zeilenLesen("ba_bausteine", nutzer), zeilenLesen("ba_quellen_bausteine", nutzer)]);
  const namen = new Map(bausteine.map(b => [String(b.id), String(b.name)]));
  return (quelleId: unknown) => zuordnungen.filter(z => z.quelle_id === quelleId).map(z => namen.get(String(z.baustein_id))).filter(Boolean) as string[];
}

/* Ein einzelner Eintrag mit allen Feldern, auch den leeren. So sieht
   Claude vor dem Ergänzen, was schon dasteht und was fehlt. */
async function eintragLesen(schluessel: string, nutzer: string, kennung: string) {
  const bereich = BEREICHE[schluessel];
  if (!ISTUUID.test(kennung)) throw new Error("kennung: UUID aus lesen erwartet.");
  const [eintrag] = await zeilenLesen(bereich.tabelle, nutzer, `&id=eq.${kennung}`);
  if (!eintrag) throw new Error(`Kein ${bereich.name} mit dieser Kennung.`);
  if (schluessel === "quelle") {
    const [bausteineVon, dateien] = await Promise.all([bausteineJeQuelle(nutzer), zeilenLesen("ba_quellen_dateien", nutzer, `&quelle_id=eq.${kennung}`)]);
    Object.assign(eintrag, { bausteine: bausteineVon(eintrag.id), mitPdf: dateien.length > 0 });
  }
  const anzeigen = (wert: unknown) =>
    wert === null || wert === undefined || wert === "" || (Array.isArray(wert) && !wert.length) ? "(leer)"
      : typeof wert === "string" ? wert : JSON.stringify(wert);
  return [
    `${bereich.zeile(eintrag, await datenFuer(schluessel, nutzer))} [${eintrag.id}]`,
    ...Object.keys(bereich.felder).map(name => `${name}: ${anzeigen(eintrag[name])}`),
  ].join("\n");
}

async function bereichLesen(schluessel: string, nutzer: string, suche = "") {
  const bereich = BEREICHE[schluessel];
  const zeilen = await zeilenLesen(bereich.tabelle, nutzer, bereich.sortieren || "");
  const daten = await datenFuer(schluessel, nutzer);
  if (schluessel === "quelle") {
    // Damit Claude sieht, was zugeordnet ist und wo die PDF noch fehlt.
    const [bausteineVon, dateien] = await Promise.all([bausteineJeQuelle(nutzer), zeilenLesen("ba_quellen_dateien", nutzer)]);
    for (const z of zeilen) Object.assign(z, { bausteine: bausteineVon(z.id), mitPdf: dateien.some(datei => datei.quelle_id === z.id) });
  }
  let text = schluessel === "gliederung" && !suche
    ? gliederungZeilen(zeilen, bereich, daten)
    : zeilen.map(z => `${bereich.zeile(z, daten)}${Array.isArray(z.bausteine) && z.bausteine.length ? " · Bausteine: " + z.bausteine.join(", ") : ""} [${z.id}]`);
  if (suche) text = text.filter(t => t.toLowerCase().includes(suche.toLowerCase()));
  return text.length ? text.join("\n") : "Keine Einträge.";
}


/* --- Suche in den PDFs der Quellen ---------------------------------------

   Der folgende Teil ist bis auf die Typangaben eine Kopie aus
   ba-cockpit/regeln/quellensuche.js, damit Claude dasselbe findet wie die
   App. Änderungen gehören zuerst dorthin. Ob beide übereinstimmen, prüft
   tests/test_ba_quellensuche_regeln.js. */

/* Wörter bis zu dieser Länge gelten nur als ganzes Wort. Sonst fände "KI"
   jedes "Kino". Längere finden auch zusammengesetzte Wörter: "Auslastung"
   trifft "Kapazitätsauslastung". */
const KURZES_WORT = 3;


/* -------------------------------------------------------------------------
   Suchtext

   Klein geschrieben, ä als ae und ß als ss, Akzente weg, Satzzeichen und
   Umbrüche als ein Leerzeichen, Worttrennungen am Zeilenende aufgelöst. Vorn
   und hinten steht ein Leerzeichen, damit ganze Wörter erkennbar sind.

   "von" und "bis" nennen zu jedem Zeichen seine Stelle im Original. Damit
   lassen sich Treffer dort markieren.
   ------------------------------------------------------------------------- */

const UMLAUT_ERSATZ: any = { ä: "ae", ö: "oe", ü: "ue", ß: "ss", æ: "ae", œ: "oe", ø: "o" };

/* Eine Trennung am Zeilenende: Danach geht es klein weiter. Bei "Besucher-
   und Parkzahlen" gehört der Strich dagegen zum Wort. */
const TRENNUNG = /^[-\u2010\u2011\u00AC\u00AD][^\S\n]*\n\s*(?=\p{Ll})(?!(?:und|oder|bzw|sowie|and|or)(?!\p{L}))/u;
const UNSICHTBAR = /[\u00AD\u200B-\u200D\u2060\uFEFF]/;

function suchtextMitStellen(text: any) {
  let such = " ";
  const von = [0], bis = [0];
  const anhaengen = (zeichen: any, beginn: any, ende: any) => {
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

const suchtext = (text: any) => suchtextMitStellen(String(text || "")).such;

/* Macht aus kopiertem Text eine Zeile: Trennungen weg, Umbrüche als
   Leerzeichen. Für eingefügte Textstellen und für Ausschnitte. "von" und
   "bis" begrenzen auf einen Teil. Eine Trennung an dessen Rand fällt auch weg. */
function zeilenVerbinden(text: any, von: any = 0, bis: any = text.length) {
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

function sucheVerstehen(eingabe: any) {
  const alsTeil = (wort: any) => wort.length <= KURZES_WORT ? ` ${wort} ` : wort;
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


/* -------------------------------------------------------------------------
   Fundstellen und Ausschnitt
   ------------------------------------------------------------------------- */

/* Alle Fundstellen als [{ von, bis, teil }] im Originaltext, nach Stelle
   sortiert und ohne Überschneidung. Steht die ganze Wortfolge da, zählt nur
   sie, sonst jedes Wort für sich. */
function fundstellen(text: any, suche: any) {
  const { such, von, bis } = suchtextMitStellen(text);
  const gesucht = suche.stelle && such.includes(suche.stelle) ? [suche.stelle] : suche.teile;
  const gefunden: any[] = [];
  gesucht.forEach((teil: any, nummer: any) => {
    const kern = teil.trim();
    const versatz = teil.indexOf(kern);
    // Zwei ganze Wörter hintereinander teilen sich das Leerzeichen.
    for (let stelle = such.indexOf(teil); stelle >= 0; stelle = such.indexOf(teil, stelle + versatz + kern.length)) {
      const anfang = stelle + versatz;
      gefunden.push({ von: von[anfang], bis: bis[anfang + kern.length - 1], teil: nummer });
    }
  });
  gefunden.sort((erste, zweite) => erste.von - zweite.von || zweite.bis - erste.bis);
  const ergebnis: any[] = [];
  for (const fund of gefunden) {
    const letzter = ergebnis[ergebnis.length - 1];
    if (letzter && fund.von < letzter.bis) letzter.bis = Math.max(letzter.bis, fund.bis);
    else ergebnis.push({ ...fund });
  }
  return ergebnis;
}

/* Der Text rund um die beste Fundstelle als [{ text, treffer }]. Die beste
   ist die, in deren Nähe die meisten verschiedenen Suchwörter stehen. */
function ausschnitt(text: any, suche: any, laenge: any = 200) {
  const funde = fundstellen(text, suche);
  if (!funde.length) return [];
  const vorlauf = Math.round(laenge * .3);
  const inReichweite = (fund: any) => new Set(funde.filter(anderer => anderer.von >= fund.von && anderer.bis <= fund.von + laenge - vorlauf).map(anderer => anderer.teil)).size;
  const beste = funde.reduce((bisher, fund) => inReichweite(fund) > inReichweite(bisher) ? fund : bisher);

  // An Wortgrenzen beginnen und enden.
  let anfang = Math.max(0, beste.von - vorlauf);
  if (anfang > 0) anfang = Math.min(beste.von, anfang + Math.max(0, text.slice(anfang, beste.von).search(/\s/) + 1));
  let ende = Math.min(text.length, Math.max(beste.bis, anfang + laenge));
  if (ende < text.length) {
    const letztesLeerzeichen = text.slice(beste.bis, ende).search(/\s\S*$/);
    if (letztesLeerzeichen >= 0) ende = beste.bis + letztesLeerzeichen;
  }

  const teile: any[] = [];
  const hinzufuegen = (von: any, bis: any, treffer: any) => { if (bis > von) teile.push({ text: zeilenVerbinden(text, von, bis), treffer }); };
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

/* --- Ende der Kopie --- */

async function quellenDurchsuchen(nutzer: string, a: Record<string, unknown>) {
  const suche = sucheVerstehen(String(a.suche ?? "").slice(0, 500));
  if (!suche) throw new Error("suche: mindestens ein Wort mit zwei Zeichen.");
  if (a.quelle_id && !ISTUUID.test(String(a.quelle_id))) throw new Error("quelle_id: UUID aus lesen erwartet.");
  const [quellen, alleDateien] = await Promise.all([zeilenLesen("ba_quellen", nutzer), zeilenLesen("ba_quellen_dateien", nutzer)]);
  const dateien = alleDateien.filter(datei => !a.quelle_id || datei.quelle_id === a.quelle_id);
  const durchsuchbar = dateien.filter(datei => Number(datei.textseiten) > 0);
  if (!durchsuchbar.length) return "Dazu gibt es keine durchsuchbare PDF.";

  const funde = await rest("POST", "rpc/ba_quellen_suchen", { ...suche, je_datei: a.quelle_id ? 20 : 4, nutzer });
  const abschnitte = durchsuchbar.map(datei => {
    const seiten = funde.filter((fund: any) => fund.datei_id === datei.id);
    if (!seiten.length) return "";
    const quelle = quellen.find(eine => eine.id === datei.quelle_id);
    const anzahl = Number(seiten[0].trefferseiten);
    return [
      `${belegKurz(quelle)} · ${quelle?.titel} · ${datei.name} · ${anzahl} ${anzahl === 1 ? "Seite" : "Seiten"} [${datei.quelle_id}]`,
      ...seiten.map((fund: any) => `PDF-S. ${fund.seite}: ${ausschnitt(String(fund.text), suche, 400).map(teil => teil.text).join("")}`),
    ].join("\n");
  }).filter(Boolean);
  return [
    ...(abschnitte.length ? abschnitte : ["Nichts gefunden."]),
    `Durchsucht: ${durchsuchbar.length} von ${dateien.length} PDFs.`,
  ].join("\n\n");
}

/* Löscht PDFs aus dem Speicher, wie in der App vor der Quelle selbst. Ihre
   Zeilen in der Datenbank verschwinden dann zusammen mit der Quelle. */
async function pdfsLoeschen(nutzer: string, dateien: Record<string, unknown>[]) {
  if (!dateien.length) return true;
  const antwort = await fetch(`${URL_BASIS}/storage/v1/object/ba-quellen`, {
    method: "DELETE",
    headers: { apikey: DIENST_SCHLUESSEL, Authorization: `Bearer ${DIENST_SCHLUESSEL}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: dateien.map(datei => `${nutzer}/${datei.id}.pdf`) }),
  });
  await antwort.body?.cancel();
  return antwort.ok;
}


/* --- PDFs hinzufügen ------------------------------------------------------

   Eine PDF passt nicht als Text durch den Chat. Deshalb gibt es zwei Wege:

     Adresse   Der Server lädt die PDF selbst aus dem Netz (pdf_von_adresse).
     Datei     Claude hat die Datei vor sich, etwa auf Friedrichs PC. Er holt
               eine Upload-Adresse (pdf_hochladen), schickt die Datei dorthin
               und meldet sie an (pdf_abschliessen). Die Adresse gilt zwei
               Stunden und nur für diese eine Datei in Friedrichs Ordner.

   Seitenzahl und Text ergänzt die App beim Einlesen, hier fehlt dafür die
   Rechenzeit. */

const HOECHSTE_DATEIGROESSE = 50 * 1024 * 1024;
const DATEIEN_JE_AUFRUF = 25;

/* Nur der Name, ohne Ordner und Steuerzeichen, immer mit .pdf am Ende. */
function dateiname(wert: unknown) {
  const name = String(wert ?? "").split(/[\\/]/).pop()!.replace(/[\x00-\x1f\x7f"]/g, "").trim().replace(/\.pdf$/i, "").slice(0, 200).trim();
  if (!name) throw new Error("name: Dateiname fehlt.");
  return name + ".pdf";
}

/* Eine PDF beginnt mit "%PDF-", davor dürfen ein paar andere Zeichen stehen. */
const istPdf = (anfang: Uint8Array) => new TextDecoder("latin1").decode(anfang.slice(0, 1024)).includes("%PDF-");

/* Zugriff auf eine Datei im Speicher. Der Ordner ist immer der des Nutzers. */
function speicher(methode: string, art: string, nutzer: string, kennung: string, kopf: Record<string, string> = {}, inhalt?: Blob) {
  if (!ISTUUID.test(kennung)) throw new Error("kennung: UUID aus pdf_hochladen erwartet.");
  return fetch(`${URL_BASIS}/storage/v1/${art}/ba-quellen/${nutzer}/${kennung}.pdf`, {
    method: methode, headers: { apikey: DIENST_SCHLUESSEL, Authorization: `Bearer ${DIENST_SCHLUESSEL}`, ...kopf }, body: inhalt,
  });
}

/* Prüft, ob die Quelle Friedrich gehört und die Datei dort noch fehlt. */
async function pdfZielPruefen(nutzer: string, quelleId: unknown, name: string) {
  if (!ISTUUID.test(String(quelleId ?? ""))) throw new Error("quelle_id: UUID aus lesen erwartet.");
  const [[quelle], dateien] = await Promise.all([
    zeilenLesen("ba_quellen", nutzer, `&id=eq.${quelleId}`),
    zeilenLesen("ba_quellen_dateien", nutzer, `&quelle_id=eq.${quelleId}`),
  ]);
  if (!quelle) throw new Error("quelle_id: keine Quelle mit dieser Kennung. Erst lesen.");
  if (dateien.some(datei => datei.name === name)) throw new Error(`„${name}“ liegt schon bei „${quelle.titel}“.`);
  return quelle;
}

/* Hält "PDF vorhanden" an der Quelle aktuell, wie es die App auch tut.
   "entfernt" ist der Name einer Datei, die nicht mehr bei ihr liegt. */
async function pdfAngabenAnpassen(nutzer: string, quelleId: unknown, entfernt?: string) {
  const [[quelle], dateien] = await Promise.all([
    zeilenLesen("ba_quellen", nutzer, `&id=eq.${quelleId}`),
    zeilenLesen("ba_quellen_dateien", nutzer, `&quelle_id=eq.${quelleId}&order=erstellt_am`),
  ]);
  if (!quelle || (!dateien.length && quelle.pdf_dateiname !== entfernt)) return;
  const angaben = { pdf_vorhanden: dateien.length > 0, pdf_dateiname: dateien.length ? dateien[0].name : null };
  await rest("PATCH", `ba_quellen?user_id=eq.${nutzer}&id=eq.${quelleId}`, angaben, "return=minimal");
}

async function pdfEintragen(nutzer: string, kennung: string, quelle: Record<string, unknown>, name: string, groesse: number) {
  await rest("POST", "ba_quellen_dateien", { id: kennung, user_id: nutzer, quelle_id: quelle.id, name, groesse }, "return=minimal");
  await pdfAngabenAnpassen(nutzer, quelle.id);
  return `${name} liegt jetzt bei „${quelle.titel}“ [${kennung}]`;
}

/* Nur öffentliche Adressen im Netz, keine Rechner im Inneren des Servers. */
function adressePruefen(text: string) {
  let adresse: URL;
  try { adresse = new URL(text); } catch { throw new Error("adresse: vollständige Internetadresse erwartet."); }
  const rechner = adresse.hostname.toLowerCase();
  const erlaubt = adresse.protocol === "https:" && !adresse.port && !adresse.username
    && /\.[a-z]{2,}$/.test(rechner) && !/(^|\.)(localhost|local|internal|intranet|lan|home|arpa)$/.test(rechner);
  if (!erlaubt) throw new Error("adresse: nur öffentliche Adressen mit https://.");
  return adresse;
}

/* Lädt eine PDF aus dem Netz. Jede Weiterleitung wird neu geprüft. */
async function pdfHolen(text: string) {
  let adresse = adressePruefen(text), antwort: Response | null = null;
  const abbruch = AbortSignal.timeout(90_000);
  try {
    for (let schritt = 0; schritt < 8; schritt++) {
      antwort = await fetch(adresse, { redirect: "manual", signal: abbruch, headers: { Accept: "application/pdf,*/*;q=0.5", "User-Agent": "Mozilla/5.0 (compatible; PDF-Abruf)" } });
      const ziel = antwort.status >= 300 && antwort.status < 400 && antwort.headers.get("location");
      if (!ziel) break;
      await antwort.body?.cancel();
      adresse = adressePruefen(new URL(ziel, adresse).href);
      antwort = null;
    }
  } catch (fehler) {
    if (fehler instanceof Error && fehler.message.startsWith("adresse:")) throw fehler;
    throw new Error("Die Adresse antwortet nicht.");
  }
  if (!antwort) throw new Error("Die Adresse leitet zu oft weiter.");
  if (!antwort.ok || !antwort.body) {
    await antwort.body?.cancel();
    throw new Error(`Die Seite gibt die PDF nicht heraus (Antwort ${antwort.status}). Vielleicht braucht sie eine Anmeldung.`);
  }
  // Stückweise lesen: So fällt auf, was keine PDF oder zu groß ist, bevor
  // alles geladen ist.
  const stuecke: Uint8Array[] = [];
  let groesse = 0;
  try {
    for await (const stueck of antwort.body) {
      if (!stueck.length) continue;
      if (!stuecke.length && !istPdf(stueck)) throw new Error("Unter der Adresse liegt keine PDF, sondern eine Webseite. Gebraucht wird der direkte Link zur PDF.");
      stuecke.push(stueck);
      groesse += stueck.length;
      if (groesse > HOECHSTE_DATEIGROESSE) throw new Error("Größer als 50 MB. Mehr nimmt der Speicher nicht an.");
    }
  } catch (fehler) {
    if (fehler instanceof Error && /^(Unter|Größer)/.test(fehler.message)) throw fehler;
    throw new Error("Der Download ist abgebrochen. Bitte erneut versuchen.");
  }
  if (!groesse) throw new Error("Unter der Adresse liegt eine leere Datei.");
  return { inhalt: new Blob(stuecke as BlobPart[], { type: "application/pdf" }), groesse, adresse };
}

async function pdfVonAdresse(nutzer: string, a: Record<string, unknown>) {
  const adresse = adressePruefen(String(a.adresse ?? ""));
  const name = dateiname(a.name || adresse.pathname.replace(/%20/g, " "));
  const quelle = await pdfZielPruefen(nutzer, a.quelle_id, name);
  const { inhalt, groesse } = await pdfHolen(adresse.href);
  const kennung = crypto.randomUUID();
  const antwort = await speicher("POST", "object", nutzer, kennung, { "Content-Type": "application/pdf" }, inhalt);
  await antwort.body?.cancel();
  if (!antwort.ok) throw new Error("Nicht gespeichert. Bitte erneut versuchen.");
  try {
    return await pdfEintragen(nutzer, kennung, quelle, name, groesse) + ".\nDamit die Suche den Text findet, in der App unter Literatur → Quellen einmal auf Einlesen tippen.";
  } catch (fehler) {
    // Ohne Eintrag fände niemand die Datei wieder.
    await pdfsLoeschen(nutzer, [{ id: kennung }]);
    throw fehler;
  }
}

/* Eine Liste von Dateien abarbeiten. Ein Fehler hält die übrigen nicht auf. */
async function jeDatei(liste: unknown, ausfuehren: (datei: Record<string, unknown>) => Promise<string>) {
  if (!Array.isArray(liste) || !liste.length) throw new Error("dateien: Liste erwartet.");
  if (liste.length > DATEIEN_JE_AUFRUF) throw new Error(`dateien: höchstens ${DATEIEN_JE_AUFRUF} auf einmal.`);
  const zeilen: string[] = [];
  let fehlgeschlagen = 0;
  for (const datei of liste) {
    try { zeilen.push(await ausfuehren(datei && typeof datei === "object" ? datei : {})); }
    catch (fehler) { fehlgeschlagen++; zeilen.push(`FEHLER bei ${String(datei?.name ?? "?").slice(0, 200)}: ${fehler instanceof Error ? fehler.message : fehler}`); }
  }
  if (fehlgeschlagen === liste.length) throw new Error(zeilen.join("\n"));
  return zeilen;
}

async function pdfHochladen(nutzer: string, a: Record<string, unknown>) {
  const zeilen = await jeDatei(a.dateien, async datei => {
    const name = dateiname(datei.name);
    await pdfZielPruefen(nutzer, datei.quelle_id, name);
    const kennung = crypto.randomUUID();
    const antwort = await speicher("POST", "object/upload/sign", nutzer, kennung);
    const { url } = await antwort.json().catch(() => ({}));
    if (!antwort.ok || !url) throw new Error("Keine Upload-Adresse bekommen. Bitte erneut versuchen.");
    return `${name}\nkennung: ${kennung}\nquelle_id: ${datei.quelle_id}\nadresse: ${URL_BASIS}/storage/v1${url}`;
  });
  return [
    "Je Datei diesen Befehl ausführen, PFAD und ADRESSE ersetzen:",
    `curl --fail-with-body -X PUT -H "Content-Type: application/pdf" --data-binary "@PFAD" "ADRESSE"`,
    "Danach alle erfolgreichen mit pdf_abschliessen anmelden, vorher erscheint nichts in der App. Die Adressen gelten zwei Stunden und sind geheim.",
    `Ist ${new URL(URL_BASIS).hostname} gesperrt oder fehlt dir die Datei, sag es Friedrich: Er kann die PDFs in der App unter Literatur → Quellen ins Fenster ziehen.`,
    "", zeilen.join("\n\n"),
  ].join("\n");
}

async function pdfAbschliessen(nutzer: string, a: Record<string, unknown>) {
  return (await jeDatei(a.dateien, async datei => {
    const name = dateiname(datei.name), kennung = String(datei.kennung ?? "");
    if (!ISTUUID.test(kennung)) throw new Error("kennung: UUID aus pdf_hochladen erwartet.");
    const [vorhanden] = await zeilenLesen("ba_quellen_dateien", nutzer, `&id=eq.${kennung}`);
    if (vorhanden) return `${vorhanden.name} war schon angemeldet [${kennung}]`;
    const quelle = await pdfZielPruefen(nutzer, datei.quelle_id, name);
    // Nur der Anfang wird geladen, das genügt für Größe und Art.
    const antwort = await speicher("GET", "object/authenticated", nutzer, kennung, { Range: "bytes=0-1023" });
    if (!antwort.ok || !antwort.body) {
      await antwort.body?.cancel();
      throw new Error("Die Datei ist nicht angekommen. Erst hochladen, dann abschließen.");
    }
    const groesse = Number((antwort.headers.get("content-range") || "").split("/")[1] || antwort.headers.get("content-length"));
    const leser = antwort.body.getReader();
    const { value: anfang } = await leser.read();
    await leser.cancel();
    if (!anfang || !istPdf(anfang) || !(groesse > 0)) {
      await pdfsLoeschen(nutzer, [{ id: kennung }]);
      throw new Error("Das ist keine PDF. Die Datei wurde wieder entfernt.");
    }
    return await pdfEintragen(nutzer, kennung, quelle, name, groesse);
  })).join("\n") + "\nDamit die Suche den Text findet, in der App unter Literatur → Quellen einmal auf Einlesen tippen.";
}


/* --- Die Werkzeuge ------------------------------------------------------- */

type Werkzeug = {
  name: string; title: string; description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  ausfuehren: (nutzer: string, a: Record<string, unknown>) => Promise<string>;
};

const OBJ = (eigenschaften: Record<string, unknown>, pflicht: string[] = []) =>
  ({ type: "object", properties: eigenschaften, required: pflicht, additionalProperties: false });
const LESEN = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const ANLEGEN = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const AENDERN = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

/* JSON-Schema eines Felds für Claude. */
function feldSchema(feld: Feld): Record<string, unknown> {
  switch (feld.art) {
    case "datum": return { type: "string", description: feld.text, pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
    case "zahl": return { type: "number", description: feld.text, minimum: 0 };
    case "ganz": return { type: "integer", description: feld.text, minimum: 0 };
    case "haken": return { type: "boolean", description: feld.text };
    case "wahl": return { type: "string", enum: feld.werte, description: feld.text };
    case "personen": return { type: "array", description: feld.text, items: OBJ({ nachname: { type: "string" }, vorname: { type: "string" } }, ["nachname"]) };
    case "namen": return { type: "array", description: feld.text, items: { type: "string" } };
    default: return { type: "string", description: feld.text };
  }
}

/* Dieselbe Quelle nicht zweimal: gleiche DOI, sonst gleicher Titel und
   gleiches Jahr, wie beim Zotero-Import der App. */
async function doppelteQuelleAblehnen(werte: Record<string, unknown>, nutzer: string) {
  const vorhanden = (await zeilenLesen("ba_quellen", nutzer)).find(quelle => istDieselbeQuelle(quelle, werte));
  if (vorhanden) {
    throw new Error(`Diese Quelle gibt es schon: ${belegKurz(vorhanden)} · ${vorhanden.titel} [${vorhanden.id}]. Fehlende Angaben mit eintrag_aendern ergänzen.`);
  }
}

/* Dieselbe Regel wie in ba-cockpit/regeln/nachweise.js. */
function kiErlaubnisWarnung(status: unknown) {
  if (status === "erteilt") return null;
  return status === "abgelehnt" ? "KI-Erlaubnis wurde abgelehnt." : "KI-Erlaubnis liegt noch nicht vor.";
}

/* Eine Zeile je Nutzer. Deshalb wird gesetzt und nicht angelegt. */
async function kiErlaubnisSetzen(nutzer: string, a: Record<string, unknown>) {
  if (!KI_ERLAUBNIS_STATUS.includes(String(a.status))) throw new Error(`status: einer von ${KI_ERLAUBNIS_STATUS.join(", ")}.`);
  const tag = a.datum ?? heuteBerlin();
  if (typeof tag !== "string" || !ISTTAG.test(tag) || isNaN(Date.parse(tag))) throw new Error("datum: Datum als YYYY-MM-DD.");
  await rest("POST", "ba_ki_erlaubnis?on_conflict=user_id",
    { user_id: nutzer, status: a.status, datum: a.status === "offen" ? null : tag }, "resolution=merge-duplicates,return=minimal");
  return `KI-Erlaubnis: ${teile(a.status, a.status === "offen" ? "" : datum(tag))}.`
    + (a.status === "erteilt" ? " Als Nachweis gehört die Bestätigung als Datei in den digitalen Anhang (Art ki_erlaubnis)." : "");
}

async function eintragAnlegen(schluessel: string, nutzer: string, eingabe: Record<string, unknown>) {
  const bereich = BEREICHE[schluessel];
  const { werte, zusatz } = werteBauen(bereich, eingabe, true);
  bereich.pruefen?.(werte, null);
  bereich.ergaenzen?.(werte, null);
  await verweisePruefen(bereich, werte, nutzer);
  if (schluessel === "quelle") await doppelteQuelleAblehnen(werte, nutzer);
  if (bereich.anhaengen && werte[bereich.anhaengen] === undefined) {
    werte[bereich.anhaengen] = await naechsteStelle(bereich, werte, nutzer);
  }
  const bausteine = Array.isArray(zusatz.bausteine) ? await bausteinKennungen(zusatz.bausteine as string[], nutzer) : [];
  const [neu] = await rest("POST", bereich.tabelle, { ...werte, user_id: nutzer });
  if (bausteine.length) await bausteineZuordnen(String(neu.id), bausteine, nutzer);
  const daten = await datenFuer(schluessel, nutzer);
  // Gesperrt wird nichts, Friedrich soll es nur wissen.
  const hinweis = schluessel === "ki" ? kiErlaubnisWarnung((await zeilenLesen("ba_ki_erlaubnis", nutzer))[0]?.status) : null;
  return `${bereich.name} angelegt: ${bereich.zeile(neu, daten)} [${neu.id}]${hinweis ? "\nHinweis: " + hinweis : ""}`;
}

const WERKZEUGE: Werkzeug[] = [
  {
    name: "ba_ueberblick", title: "Überblick über die Bachelorarbeit",
    description: "Heutiges Datum, Tage bis zur Abgabe, Seitenstand der Gliederung, Stand der Word-Datei, KI-Erlaubnis, laufende und überfällige Etappen, überfällige und nächste Schritte, was gerade hakt, offene Fragen und wie viele Einträge jeder Bereich hat. Zuerst aufrufen.",
    inputSchema: OBJ({}), annotations: LESEN,
    ausfuehren: async (nutzer) => {
      const heute = heuteBerlin();
      const [termine, gliederung, fragen, schritte, etappen, bausteine, quellen, zuordnungen, gespraeche, kiEintraege, anhang, [wordStand], [kiErlaubnis]] = await Promise.all([
        zeilenLesen("ba_termine", nutzer, "&order=reihenfolge"),
        zeilenLesen("ba_gliederung", nutzer),
        zeilenLesen("ba_fragen", nutzer, "&status=neq.geklaert&order=erstellt_am"),
        zeilenLesen("ba_schritte", nutzer),
        zeilenLesen("ba_etappen", nutzer),
        zeilenLesen("ba_bausteine", nutzer, "&order=reihenfolge"),
        zeilenLesen("ba_quellen", nutzer, "&order=erstellt_am"),
        zeilenLesen("ba_quellen_bausteine", nutzer),
        zeilenLesen("ba_gespraeche", nutzer, "&order=erstellt_am"),
        zeilenLesen("ba_ki_protokoll", nutzer),
        zeilenLesen("ba_anhang", nutzer),
        zeilenLesen("ba_word_stand", nutzer),
        zeilenLesen("ba_ki_erlaubnis", nutzer),
      ]);
      const hakt = haktGerade({ etappen, fragen, bausteine, quellen, zuordnungen, gespraeche, kiEintraege, anhang }, heute);
      const aktive = etappenSortieren(etappen).filter(etappe => ["laeuft", "ueberfaellig"].includes(etappeZustand(etappe, heute)));
      const ueberfaellig = schritte.filter(schritt => schrittUeberfaellig(schritt, heute))
        .sort((a, b) => String(a.faellig_am).localeCompare(String(b.faellig_am)));
      const naechste = naechsteSchritte(schritte, etappen, heute);
      const etappeName = (schritt: Record<string, unknown>) => etappen.find(etappe => etappe.id === schritt.etappe_id)?.name;
      const daten: Daten = { ...await datenFuer("", nutzer), schritte };
      const abgabe = termine.find(t => t.schluessel === "abgabe");
      const summe = (feld: string) => gliederungSeiten(gliederung, feld).summe;
      const anzahlen = await Promise.all(Object.entries(MEHRZAHL).map(async ([mehrzahl, schluessel]) => {
        const antwort = await fetch(`${URL_BASIS}/rest/v1/${BEREICHE[schluessel].tabelle}?user_id=eq.${nutzer}&select=id`, {
          method: "HEAD", headers: { apikey: DIENST_SCHLUESSEL, Authorization: `Bearer ${DIENST_SCHLUESSEL}`, Prefer: "count=exact" },
        });
        return `${mehrzahl} ${(antwort.headers.get("content-range") || "/0").split("/")[1]}`;
      }));
      return [
        `Heute: ${tagText(heute)} (Europe/Berlin).`,
        abgabe?.beginn ? `Abgabe: ${tagText(String(abgabe.beginn))}, noch ${tageZwischen(heute, String(abgabe.beginn))} Tage.` : "Abgabe: noch kein Datum.",
        `Seiten: ${summe("ist_seiten")} geschrieben, ${summe("soll_seiten")} geplant (Ziel ${SEITEN_MINIMUM}–${SEITEN_MAXIMUM}).`,
        // Titel und Ist-Seiten der Gliederung kommen dann aus der Word-Datei.
        ...(wordStand ? [`Word: ${teile(wordStand.dateiname, "gespeichert am " + datum(String(wordStand.gespeichert_am).slice(0, 10)), wordStand.seiten ? wordStand.seiten + " Seiten" : "")}. Titel, Reihenfolge und Ist-Seiten der Gliederung kommen aus dieser Datei.`] : []),
        `KI-Erlaubnis: ${teile(kiErlaubnis?.status ?? "offen", datum(kiErlaubnis?.datum))}.`,
        "", "Laufende Etappen:", ...(aktive.length ? aktive.map(etappe => BEREICHE.etappe.zeile(etappe, daten)) : ["keine"]),
        ...(ueberfaellig.length ? ["", "Überfällige Schritte:", ...ueberfaellig.slice(0, 10).map(s => teile(s.text, datum(s.faellig_am), etappeName(s)))] : []),
        ...(hakt.length ? ["", "Hakt gerade:", ...hakt.map(hinweis => `${hinweis.text}: ${hinweis.details}`)] : []),
        "", "Offene Fragen:", ...(fragen.length ? fragen.slice(0, 10).map(f => `${f.frage} (${f.status})`) : ["keine"]),
        "", "Nächste Schritte:", ...(naechste.length ? naechste.map(s => teile(s.text, s.faellig_am ? "fällig " + datum(s.faellig_am) : "", etappeName(s))) : ["keine"]),
        "", "Einträge: " + anzahlen.join(", ") + ".",
      ].join("\n");
    },
  },
  {
    name: "lesen", title: "Einträge eines Bereichs lesen",
    description: "Listet die Einträge eines Bereichs mit ihrer Kennung in eckigen Klammern. Mit kennung kommt ein einzelner Eintrag mit allen Feldern, auch den leeren. Die Kennung brauchen eintrag_aendern, eintrag_loeschen und alle Felder, die auf _id enden.",
    inputSchema: OBJ({
      bereich: { type: "string", enum: Object.keys(MEHRZAHL) },
      suche: { type: "string", description: "Optional: nur Zeilen, die diesen Text enthalten" },
      kennung: { type: "string", description: "Optional: nur dieser Eintrag, dafür mit allen Feldern" },
    }, ["bereich"]),
    annotations: LESEN,
    ausfuehren: async (nutzer, a) => {
      const [schluessel] = bereichFinden(a.bereich);
      if (a.kennung) return await eintragLesen(schluessel, nutzer, String(a.kennung));
      return await bereichLesen(schluessel, nutzer, typeof a.suche === "string" ? a.suche.trim() : "");
    },
  },
  {
    name: "quellen_durchsuchen", title: "In den PDFs der Quellen suchen",
    description: "Sucht Stichwörter oder eine Textstelle in allen hochgeladenen PDFs und nennt Quelle, PDF-Seite und den Text rundherum. Alle Wörter müssen auf derselben Seite stehen, Text in Anführungszeichen genau so. Gesucht wird nur der Wortlaut, also auch englische Begriffe und Synonyme probieren. Die PDF-Seite ist nicht immer die gedruckte Seitenzahl.",
    inputSchema: OBJ({
      suche: { type: "string", description: "Stichwörter oder Textstelle" },
      quelle_id: { type: "string", description: "Optional: nur in dieser Quelle suchen, dafür mit mehr Treffern" },
    }, ["suche"]),
    annotations: LESEN,
    ausfuehren: quellenDurchsuchen,
  },
  {
    name: "pdf_von_adresse", title: "PDF aus dem Internet hinzufügen",
    description: "Lädt eine PDF von einer öffentlichen Adresse und legt sie bei einer Quelle ab. Friedrich kann sie dann in der App lesen. Nur frei zugängliche PDFs (Open Access) oder Links, die Friedrich dir gibt. Gebraucht wird der direkte Link zur PDF, nicht die Seite des Artikels. Höchstens 50 MB.",
    inputSchema: OBJ({
      quelle_id: { type: "string", description: "Kennung der Quelle (aus lesen quellen)" },
      adresse: { type: "string", description: "Direkter Link zur PDF, beginnt mit https://" },
      name: { type: "string", description: "Dateiname, unter dem sie in der App steht" },
    }, ["quelle_id", "adresse"]),
    annotations: { ...ANLEGEN, openWorldHint: true }, ausfuehren: pdfVonAdresse,
  },
  {
    name: "pdf_hochladen", title: "PDF-Dateien hochladen",
    description: "Für PDFs, die du als Datei vor dir hast (Ordner auf Friedrichs PC, Anhang im Chat), auch viele auf einmal. Du bekommst je Datei eine Upload-Adresse, schickst die Datei mit curl dorthin und meldest sie mit pdf_abschliessen an. Dafür brauchst du eine Kommandozeile mit Internetzugang. Welche Quelle passt, zeigt lesen quellen: Dort steht auch, wo die PDF noch fehlt und wie sie heißt. Höchstens 50 MB je Datei.",
    inputSchema: OBJ({ dateien: { type: "array", minItems: 1, maxItems: DATEIEN_JE_AUFRUF, items: OBJ({
      quelle_id: { type: "string", description: "Kennung der Quelle (aus lesen quellen)" },
      name: { type: "string", description: "Dateiname" },
    }, ["quelle_id", "name"]) } }, ["dateien"]),
    annotations: ANLEGEN, ausfuehren: pdfHochladen,
  },
  {
    name: "pdf_abschliessen", title: "Hochgeladene PDFs anmelden",
    description: "Zweiter Schritt nach pdf_hochladen: prüft, ob die Dateien angekommen sind, und zeigt sie in der App bei ihrer Quelle.",
    inputSchema: OBJ({ dateien: { type: "array", minItems: 1, maxItems: DATEIEN_JE_AUFRUF, items: OBJ({
      kennung: { type: "string", description: "Kennung aus pdf_hochladen" },
      quelle_id: { type: "string", description: "Dieselbe Quelle wie bei pdf_hochladen" },
      name: { type: "string", description: "Dateiname" },
    }, ["kennung", "quelle_id", "name"]) } }, ["dateien"]),
    annotations: ANLEGEN, ausfuehren: pdfAbschliessen,
  },
  ...Object.entries(BEREICHE).filter(([, bereich]) => bereich.werkzeug).map(([schluessel, bereich]): Werkzeug => ({
    name: bereich.werkzeug!, title: `${bereich.name} anlegen`,
    description: bereich.beschreibung,
    inputSchema: OBJ(
      Object.fromEntries(Object.entries(bereich.felder).map(([name, feld]) => [name, feldSchema(feld)])),
      Object.entries(bereich.felder).filter(([, f]) => f.pflicht).map(([name]) => name),
    ),
    annotations: ANLEGEN,
    ausfuehren: (nutzer, a) => eintragAnlegen(schluessel, nutzer, a),
  })),
  {
    name: "ki_erlaubnis_setzen", title: "Stand der KI-Erlaubnis setzen",
    description: "Hält fest, ob der Gutachter KI erlaubt hat. Nur, wenn Friedrich den Stand nennt.",
    inputSchema: OBJ({
      status: { type: "string", enum: KI_ERLAUBNIS_STATUS, description: "Stand der Erlaubnis" },
      datum: { type: "string", description: "Seit wann (YYYY-MM-DD), Vorgabe heute" },
    }, ["status"]),
    annotations: AENDERN,
    ausfuehren: kiErlaubnisSetzen,
  },
  {
    name: "eintrag_aendern", title: "Eintrag ändern",
    description: "Ändert, ergänzt oder hakt einen Eintrag ab (Feldnamen wie beim jeweiligen _anlegen-Werkzeug; nur die genannten Felder ändern sich, null leert ein Feld). Direkt, wenn Friedrich die Änderung verlangt; eigene Vorschläge erst nach seiner Bestätigung. Steht im Feld schon etwas, vorher mit lesen (kennung) ansehen, damit nichts verloren geht.",
    inputSchema: OBJ({
      bereich: { type: "string", enum: Object.keys(MEHRZAHL) },
      kennung: { type: "string", description: "Kennung aus lesen" },
      felder: { type: "object", description: "Die neuen Werte, z. B. {\"status\": \"geklaert\"}" },
    }, ["bereich", "kennung", "felder"]),
    annotations: AENDERN,
    ausfuehren: async (nutzer, a) => {
      const [schluessel, bereich] = bereichFinden(a.bereich);
      const kennung = String(a.kennung || "");
      if (!ISTUUID.test(kennung)) throw new Error("kennung: UUID aus lesen erwartet.");
      if (!a.felder || typeof a.felder !== "object" || Array.isArray(a.felder)) throw new Error("felder: Objekt erwartet.");
      const [alt] = await zeilenLesen(bereich.tabelle, nutzer, `&id=eq.${kennung}`);
      if (!alt) throw new Error(`Kein ${bereich.name} mit dieser Kennung.`);
      const { werte, zusatz } = werteBauen(bereich, a.felder as Record<string, unknown>, false);
      bereich.pruefen?.(werte, alt);
      bereich.ergaenzen?.(werte, alt);
      await verweisePruefen(bereich, werte, nutzer, kennung);
      if (schluessel === "gliederung" && werte.parent_id && (await nachkommen(kennung, nutzer)).has(String(werte.parent_id))) {
        throw new Error("parent_id: ein Punkt kann nicht unter seinem eigenen Unterpunkt stehen.");
      }
      // Unter einen anderen Punkt gehängt: ans Ende der neuen Ebene.
      if (schluessel === "gliederung" && "parent_id" in werte && werte.parent_id !== alt.parent_id && werte.position === undefined) {
        werte.position = await naechsteStelle(bereich, werte, nutzer);
      }
      const bausteine = Array.isArray(zusatz.bausteine) ? await bausteinKennungen(zusatz.bausteine as string[], nutzer) : null;
      let neu = alt;
      if (Object.keys(werte).length) {
        [neu] = await rest("PATCH", `${bereich.tabelle}?user_id=eq.${nutzer}&id=eq.${kennung}`, werte);
      }
      if (schluessel === "datei") {
        for (const quelleId of new Set([alt.quelle_id, neu.quelle_id])) await pdfAngabenAnpassen(nutzer, quelleId, String(alt.name));
      }
      if (bausteine) await bausteineZuordnen(kennung, bausteine, nutzer);
      return `${bereich.name} geändert: ${bereich.zeile(neu, await datenFuer(schluessel, nutzer))}`;
    },
  },
  {
    name: "eintrag_loeschen", title: "Eintrag löschen",
    description: "Löscht einen Eintrag. Bei Quellen auch ihre Zitate und PDFs, bei Gliederungspunkten auch die Unterpunkte, bei Boards auch ihre Notizen. Die Schritte einer Etappe bleiben erhalten. Nur nach ausdrücklicher Bestätigung durch Friedrich.",
    inputSchema: OBJ({
      bereich: { type: "string", enum: Object.keys(MEHRZAHL) },
      kennung: { type: "string", description: "Kennung aus lesen" },
    }, ["bereich", "kennung"]),
    annotations: AENDERN,
    ausfuehren: async (nutzer, a) => {
      const [schluessel, bereich] = bereichFinden(a.bereich);
      const kennung = String(a.kennung || "");
      if (!ISTUUID.test(kennung)) throw new Error("kennung: UUID aus lesen erwartet.");
      const daten = await datenFuer(schluessel, nutzer);
      // Bei einer Quelle gehen ihre PDFs mit, bei einer PDF nur diese.
      const spalte = { quelle: "quelle_id", datei: "id" }[schluessel];
      const pdfs = spalte ? await zeilenLesen("ba_quellen_dateien", nutzer, `&${spalte}=eq.${kennung}`) : [];
      if (!await pdfsLoeschen(nutzer, pdfs)) throw new Error("Nichts gelöscht: Die PDF ließ sich nicht löschen. Bitte erneut versuchen.");
      const geloescht = await rest("DELETE", `${bereich.tabelle}?user_id=eq.${nutzer}&id=eq.${kennung}`);
      if (!geloescht.length) throw new Error(`Kein ${bereich.name} mit dieser Kennung.`);
      if (schluessel === "datei") await pdfAngabenAnpassen(nutzer, geloescht[0].quelle_id, String(geloescht[0].name));
      return `${bereich.name} gelöscht: ${bereich.zeile(geloescht[0], daten)}`;
    },
  },
];

const ANLEITUNG = [
  "Du bist mit Friedrichs BA-Cockpit verbunden, seiner App zur Organisation der Bachelorarbeit",
  "(BWL Tourismus, HWR Berlin; Thema: optimale Kapazitätsauslastung von Freizeitparks am Beispiel Karls Erlebnis-Dorf).",
  "",
  "Die App ist reine Organisation. Du trägst nur ein, was Friedrich dir nennt oder was bibliografisch belegt ist.",
  "Du schreibst keine Texte für die Arbeit und formulierst keine Kapitel. Die HWR erlaubt KI nur für Recherche, Rechtschreibung und Formatierung, und nur mit Erlaubnis des Gutachters.",
  "",
  "So arbeitest du:",
  "- Rufe zu Beginn ba_ueberblick auf.",
  "- Keine Unternehmensdaten von Karls speichern (keine Umsätze, Personalkosten, Besucherzahlen oder andere Firmenzahlen, auch keine Messwerte). Offene Fragen dazu nur als Stichwort.",
  "- Anlegen darfst du direkt.",
  "- Ändern, Ergänzen und Abhaken: Verlangt Friedrich es selbst („ergänze die Seitenzahlen“, „hake das ab“), ist das seine Bestätigung, dann mach es direkt. Ist es dein eigener Vorschlag oder unklar, welcher Eintrag gemeint ist, frag vorher.",
  "- Löschen und Etappen abschließen immer erst, nachdem Friedrich es ausdrücklich bestätigt hat.",
  "- „Füge diese Quelle hinzu“ (Link, DOI, Titelblatt oder PDF): Lies die Angaben dort ab und trage alle ein, die belegt sind. Fehlt etwas, lass das Feld leer und nenne es. Passt ein Theorie-Baustein eindeutig, ordne ihn zu. Bei Internetquellen ist das Abrufdatum heute.",
  "- Vor dem Ergänzen sieh dir den Eintrag mit lesen und seiner kennung an. Überschreibe nichts, was Friedrich nicht genannt hat.",
  "- Brauchst du eine Kennung (Quelle für ein Zitat, übergeordneter Gliederungspunkt), hole sie mit lesen.",
  "- PDFs: Vom Link mit pdf_von_adresse, von der Festplatte oder aus dem Chat mit pdf_hochladen und pdf_abschliessen. Nur Literatur, die Friedrich dir gibt oder die frei zugänglich ist, nie interne Dateien von Karls.",
  "- Fragt Friedrich, wo etwas in seinen Quellen steht, nimm quellen_durchsuchen und nenne Quelle und PDF-Seite. Vor einem Zitat muss er die gedruckte Seitenzahl prüfen, sie weicht oft von der PDF-Seite ab.",
  "- Seitenangaben nie mit „ff.“, sondern als Bereich (seite_von, seite_bis).",
  "- Hilfst du Friedrich mit KI bei Recherche, Rechtschreibung oder Formatierung, biete an, den Einsatz im KI-Verzeichnis einzutragen.",
  "- Bestätige knapp, was du angelegt hast. Antworte auf Deutsch, ohne Markdown.",
].join("\n");


/* --- MCP ------------------------------------------------------------------ */

async function mcp(anfrage: Request, nutzer: string): Promise<Response> {
  let koerper: unknown;
  try { koerper = await anfrage.json(); }
  catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }

  const einzeln = !Array.isArray(koerper);
  const nachrichten = (einzeln ? [koerper] : koerper) as Array<Record<string, unknown>>;
  const antworten: unknown[] = [];

  for (const n of nachrichten) {
    if (!n || typeof n !== "object" || n.id === undefined || n.id === null) continue;   // Benachrichtigung
    const id = n.id, methode = String(n.method || ""), p = (n.params || {}) as Record<string, unknown>;
    try {
      if (methode === "initialize") {
        const gewuenscht = String(p.protocolVersion || "");
        antworten.push({ jsonrpc: "2.0", id, result: {
          protocolVersion: PROTOKOLLE.includes(gewuenscht) ? gewuenscht : PROTOKOLLE[1],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "ba-cockpit", title: "BA-Cockpit", version: "1.9.0" },
          instructions: ANLEITUNG,
        } });
      } else if (methode === "ping") {
        antworten.push({ jsonrpc: "2.0", id, result: {} });
      } else if (methode === "tools/list") {
        antworten.push({ jsonrpc: "2.0", id, result: { tools: WERKZEUGE.map(w => ({
          name: w.name, title: w.title, description: w.description, inputSchema: w.inputSchema, annotations: w.annotations,
        })) } });
      } else if (methode === "tools/call") {
        const w = WERKZEUGE.find(x => x.name === p.name);
        if (!w) {
          antworten.push({ jsonrpc: "2.0", id, error: { code: -32602, message: "Unbekanntes Werkzeug: " + p.name } });
          continue;
        }
        try {
          const text = await w.ausfuehren(nutzer, (p.arguments || {}) as Record<string, unknown>);
          antworten.push({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: text.slice(0, 100000) }] } });
        } catch (fehler) {
          antworten.push({ jsonrpc: "2.0", id, result: { isError: true,
            content: [{ type: "text", text: String((fehler as Error).message).slice(0, 2000) }] } });
        }
      } else {
        antworten.push({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + methode } });
      }
    } catch (fehler) {
      antworten.push({ jsonrpc: "2.0", id, error: { code: -32603, message: String((fehler as Error).message).slice(0, 300) } });
    }
  }

  if (!antworten.length) return new Response(null, { status: 202, headers: CORS });
  return json(einzeln ? antworten[0] : antworten);
}


/* --- OAuth ---------------------------------------------------------------- */

const AS_METADATEN = {
  issuer: BASIS,
  authorization_endpoint: BASIS + "/authorize",
  token_endpoint: BASIS + "/token",
  registration_endpoint: BASIS + "/register",
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["ba"],
};

/* Die Client-Kennung trägt die Rücksprungadressen in sich. So braucht es
   keine eigene Tabelle; entscheidend ist ohnehin, dass nur Claudes
   Adressen zugelassen sind. */
function clientKennung(uris: string[]) {
  return "ba-" + base64UrlKodieren(JSON.stringify(uris));
}
function clientPruefen(clientId: string, redirectUri: string): boolean {
  if (!clientId.startsWith("ba-") || !redirectUri) return false;
  try {
    const uris = JSON.parse(base64UrlLesen(clientId.slice(3)));
    return Array.isArray(uris) && uris.includes(redirectUri) && uris.every((u: unknown) => typeof u === "string" && rueckspringenErlaubt(u));
  } catch { return false; }
}

async function registrieren(anfrage: Request) {
  let k: Record<string, unknown> = {};
  try { k = await anfrage.json(); } catch { /* leer */ }
  const uris = Array.isArray(k.redirect_uris) ? k.redirect_uris.map(String).slice(0, 5) : [];
  if (!uris.length || !uris.every(rueckspringenErlaubt)) {
    return json({ error: "invalid_redirect_uri", error_description: "Nur Claude darf sich registrieren." }, 400);
  }
  return json({
    client_id: clientKennung(uris), client_id_issued_at: Math.floor(Date.now() / 1000), redirect_uris: uris,
    client_name: String(k.client_name || "Claude").slice(0, 100), token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
  }, 201);
}

function autorisieren(url: URL) {
  const q = url.searchParams;
  if (q.get("response_type") !== "code") return json({ error: "unsupported_response_type" }, 400);
  if (q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) {
    return json({ error: "invalid_request", error_description: "PKCE mit S256 nötig" }, 400);
  }
  if (!clientPruefen(q.get("client_id") || "", q.get("redirect_uri") || "")) return json({ error: "invalid_client" }, 400);
  const weiter = new URL(VERBINDEN_SEITE);
  for (const name of ["client_id", "redirect_uri", "code_challenge", "state"]) {
    const w = q.get(name);
    if (w) weiter.searchParams.set(name, w);
  }
  return new Response(null, { status: 302, headers: { ...CORS, Location: weiter.toString() } });
}

/* verbinden.html schickt die Sitzung des angemeldeten Nutzers. Supabase
   sagt, wem sie gehört; nur dann gibt es einen Code für Claude. */
async function verbinden(anfrage: Request) {
  let k: Record<string, unknown> = {};
  try { k = await anfrage.json(); } catch { return json({ fehler: "kein JSON" }, 400); }
  const clientId = String(k.client_id || ""), redirectUri = String(k.redirect_uri || "");
  const challenge = String(k.code_challenge || "");
  if (!challenge || !clientPruefen(clientId, redirectUri)) return json({ fehler: "Anfrage ungültig. In Claude neu verbinden." }, 400);

  const sitzung = String(k.sitzung || "");
  const antwort = sitzung ? await fetch(`${URL_BASIS}/auth/v1/user`, {
    headers: { apikey: OEFFENTLICHER_SCHLUESSEL, Authorization: `Bearer ${sitzung}` },
  }) : null;
  const nutzer = antwort && antwort.ok ? await antwort.json() : null;
  if (!nutzer || !ISTUUID.test(String(nutzer.id || ""))) return json({ fehler: "Bitte neu anmelden." }, 401);

  const code = zufall(32);
  await rest("POST", "ba_mcp_codes", {
    code_hash: await sha256Hex(code), user_id: nutzer.id, client_id: clientId, redirect_uri: redirectUri,
    challenge, ablauf: new Date(Date.now() + CODE_SEKUNDEN * 1000).toISOString(),
  }, "return=minimal");
  const ziel = new URL(redirectUri);
  ziel.searchParams.set("code", code);
  if (k.state) ziel.searchParams.set("state", String(k.state));
  return json({ weiter: ziel.toString() });
}

async function tokenAusgeben(clientId: string, nutzer: string) {
  const zugriff = zufall(32), erneuern = zufall(32);
  const jetzt = Date.now();
  await rest("POST", "ba_mcp_tokens", [
    { token_hash: await sha256Hex(zugriff), art: "access", client_id: clientId, user_id: nutzer, ablauf: new Date(jetzt + ZUGRIFF_SEKUNDEN * 1000).toISOString() },
    { token_hash: await sha256Hex(erneuern), art: "refresh", client_id: clientId, user_id: nutzer, ablauf: new Date(jetzt + ERNEUERN_SEKUNDEN * 1000).toISOString() },
  ], "return=minimal");
  // Abgelaufene Schlüssel bei der Gelegenheit aufräumen.
  await rest("DELETE", `ba_mcp_tokens?ablauf=lt.${new Date(jetzt).toISOString()}`, undefined, "return=minimal");
  return json({ access_token: zugriff, token_type: "Bearer", expires_in: ZUGRIFF_SEKUNDEN, refresh_token: erneuern, scope: "ba" });
}

/* Liest einen Schlüssel und prüft Art und Ablauf. */
async function schluesselPruefen(wert: string, art: "access" | "refresh") {
  const [t] = await rest("GET", `ba_mcp_tokens?token_hash=eq.${await sha256Hex(wert)}&art=eq.${art}&select=user_id,client_id,ablauf`);
  if (!t || Date.parse(t.ablauf) < Date.now()) return null;
  return t as { user_id: string; client_id: string };
}

async function token(anfrage: Request) {
  const art = anfrage.headers.get("content-type") || "";
  let f: Record<string, string> = {};
  if (art.includes("application/json")) f = await anfrage.json().catch(() => ({}));
  else f = Object.fromEntries(new URLSearchParams(await anfrage.text()));
  const fehler = (e: string, s = 400) => json({ error: e }, s);

  if (f.grant_type === "authorization_code") {
    if (!f.code || !f.code_verifier) return fehler("invalid_request");
    // Löschen mit Rückgabe: ein Code lässt sich genau einmal einlösen.
    const [z] = await rest("DELETE", `ba_mcp_codes?code_hash=eq.${await sha256Hex(f.code)}`);
    if (!z || Date.parse(z.ablauf) < Date.now()) return fehler("invalid_grant");
    if (f.client_id && f.client_id !== z.client_id) return fehler("invalid_grant");
    if (f.redirect_uri && f.redirect_uri !== z.redirect_uri) return fehler("invalid_grant");
    if (await sha256Base64Url(f.code_verifier) !== z.challenge) return fehler("invalid_grant");
    return await tokenAusgeben(z.client_id, z.user_id);
  }
  if (f.grant_type === "refresh_token") {
    if (!f.refresh_token) return fehler("invalid_request");
    const t = await schluesselPruefen(f.refresh_token, "refresh");
    if (!t || (f.client_id && f.client_id !== t.client_id)) return fehler("invalid_grant");
    return await tokenAusgeben(t.client_id, t.user_id);
  }
  return fehler("unsupported_grant_type");
}


/* --- Weiche -------------------------------------------------------------- */

Deno.serve(async (anfrage) => {
  if (anfrage.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(anfrage.url);
  const pfad = url.pathname.replace(/^\/(functions\/v1\/)?ba-mcp/, "").replace(/\/+$/, "") || "/";

  try {
    if (pfad.startsWith("/.well-known/oauth-protected-resource")) {
      return json({ resource: BASIS, authorization_servers: [BASIS], bearer_methods_supported: ["header"],
                    scopes_supported: ["ba"], resource_name: "BA-Cockpit" });
    }
    if (pfad.startsWith("/.well-known/oauth-authorization-server") || pfad.startsWith("/.well-known/openid-configuration")) {
      return json(AS_METADATEN);
    }
    if (pfad === "/register" && anfrage.method === "POST") return await registrieren(anfrage);
    if (pfad === "/authorize" && anfrage.method === "GET") return autorisieren(url);
    if (pfad === "/verbinden" && anfrage.method === "POST") return await verbinden(anfrage);
    if (pfad === "/token" && anfrage.method === "POST") return await token(anfrage);

    if (pfad === "/" || pfad === "/mcp") {
      if (anfrage.method !== "POST") return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
      const kopf = anfrage.headers.get("authorization") || "";
      const zugriff = kopf.startsWith("Bearer ") ? kopf.slice(7).trim() : "";
      const t = zugriff ? await schluesselPruefen(zugriff, "access") : null;
      if (!t || !ISTUUID.test(t.user_id)) {
        return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Anmeldung nötig" } }, 401, {
          "WWW-Authenticate": `Bearer resource_metadata="${BASIS}/.well-known/oauth-protected-resource", scope="ba"`,
        });
      }
      return await mcp(anfrage, t.user_id);
    }
    return json({ fehler: "nicht gefunden" }, 404);
  } catch (fehler) {
    return json({ fehler: String((fehler as Error).message).slice(0, 300) }, 500);
  }
});
