/* =========================================================================
   Holt Friedrichs Mails aus allen Postfächern (seit 26.12.2026).

   pg_cron ruft diese Funktion alle fünf Minuten auf (Job "post-abholen").
   Sie meldet sich per IMAP bei jedem eingerichteten Postfach an, öffnet
   den Posteingang nur lesend und holt die neuen Mails. Claude sortiert sie
   in Gruppen und schreibt zu jeder einen Satz. In der Datenbank landen
   nur Kopfdaten und dieser Satz (sync.post_eintraege, 30 Tage). Noten,
   Fristen und persönlich Wichtiges gehen sofort als Benachrichtigung
   aufs Handy (über stundenplan-melden).

   POSTFÄCHER

     Stehen als Supabase-Secrets (Edge Functions -> Secrets), nirgends
     sonst. Je Postfach ein Kürzel, zum Beispiel GMAIL, HWR, FAMILY:

       POST_<KÜRZEL>_BENUTZER   Anmeldename (bei Gmail die Adresse)
       POST_<KÜRZEL>_PASSWORT   Passwort bzw. App-Passwort
       POST_<KÜRZEL>_SERVER     IMAP-Server (bei GMAIL und HWR nicht nötig)
       POST_<KÜRZEL>_NAME       Anzeigename in der App (freiwillig)
       POST_<KÜRZEL>_WEBMAIL    Link zum Webmail (freiwillig, nicht bei Gmail)

     Dazu ANTHROPIC_API_KEY für Claude und, wer will, POST_MODELL.

   GEHEIMNISSE

     geheim.ts liegt NICHT im Repository. Darin stehen das Geheimnis, mit
     dem sich der Cron-Job ausweist, und das Melde-Geheimnis für
     stundenplan-melden. Wer die Funktion neu hochlädt, braucht die Datei
     aus dem bisherigen Stand (Supabase-Dashboard -> Edge Functions ->
     post-abholen -> Code).

   verify_jwt steht auf false: geprüft wird hier selbst, über das Geheimnis.
   ========================================================================= */

import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import "./mime.js";
import "./imap.js";
import "./logik.js";
import { ABHOL_GEHEIMNIS, MELDE_GEHEIMNIS } from "./geheim.ts";

// deno-lint-ignore no-explicit-any
const G = globalThis as any;
const Imap = G.PostImap;
const Logik = G.PostLogik;

const URL_BASIS = Deno.env.get("SUPABASE_URL")!;
const DIENST_SCHLUESSEL = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const STANDARD_SERVER: Record<string, string> = {
  GMAIL: "imap.gmail.com",
  HWR: "imap.stud.hwr-berlin.de",
  ICLOUD: "imap.mail.me.com",
  GMX: "imap.gmx.net",
  WEBDE: "imap.web.de",
};
const STANDARD_NAME: Record<string, string> = {
  GMAIL: "Gmail", HWR: "HWR", ICLOUD: "iCloud", GMX: "GMX", WEBDE: "WEB.DE", FAMILY: "Family",
};
const STANDARD_MODELL = "claude-opus-5-6";
const JE_POSTFACH = 15;
// Nach einer abgelehnten Anmeldung so lange nicht neu versuchen (sonst
// sperrt der Server das Konto). Ein neues Passwort gilt sofort.
const PAUSE_NACH_ABLEHNUNG_MS = 6 * 60 * 60 * 1000;

type Postfach = {
  schluessel: string; name: string; server: string; port: number;
  benutzer: string; passwort: string; webmail: string; fehler?: string;
};
type Stand = {
  schluessel: string; uidvalidity: number | null; letzte_uid: number | null;
  fehler: string; fehler_am: string | null; fingerabdruck: string;
};

function antwort(inhalt: unknown, status = 200) {
  return new Response(JSON.stringify(inhalt), { status, headers: { "Content-Type": "application/json" } });
}

async function rufen(funktion: string, felder: unknown) {
  const a = await fetch(`${URL_BASIS}/rest/v1/rpc/${funktion}`, {
    method: "POST",
    headers: {
      apikey: DIENST_SCHLUESSEL,
      Authorization: `Bearer ${DIENST_SCHLUESSEL}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(felder),
  });
  if (!a.ok) throw new Error(`${funktion}: ${a.status} ${(await a.text()).slice(0, 200)}`);
  const roh = await a.text();
  return roh ? JSON.parse(roh) : null;
}

function gleich(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let unterschied = 0;
  for (let i = 0; i < a.length; i++) unterschied |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return unterschied === 0;
}

function postfaecher(): Postfach[] {
  const umgebung = Deno.env.toObject();
  const liste: Postfach[] = [];
  for (const [name, passwort] of Object.entries(umgebung)) {
    const treffer = name.match(/^POST_([A-Z0-9]{1,30})_PASSWORT$/);
    if (!treffer || !passwort) continue;
    const k = treffer[1];
    const eintrag: Postfach = {
      schluessel: k,
      name: umgebung[`POST_${k}_NAME`] || STANDARD_NAME[k] || k.charAt(0) + k.slice(1).toLowerCase(),
      server: umgebung[`POST_${k}_SERVER`] || STANDARD_SERVER[k] || "",
      port: Number(umgebung[`POST_${k}_PORT`] || 993),
      benutzer: umgebung[`POST_${k}_BENUTZER`] || umgebung[`POST_${k}_ADRESSE`] || "",
      passwort,
      webmail: umgebung[`POST_${k}_WEBMAIL`] || "",
    };
    if (!eintrag.server) eintrag.fehler = `POST_${k}_SERVER fehlt`;
    else if (!eintrag.benutzer) eintrag.fehler = `POST_${k}_BENUTZER fehlt`;
    liste.push(eintrag);
  }
  return liste.sort((a, b) => a.schluessel.localeCompare(b.schluessel));
}

/* Kurzer Fingerabdruck der Zugangsdaten, damit nach einem abgelehnten
   Passwort erst ein NEUES Passwort einen neuen Versuch auslöst. HMAC mit
   dem Abholgeheimnis: aus dem Abdruck lässt sich nichts zurückrechnen. */
async function fingerabdruck(p: Postfach): Promise<string> {
  const schluessel = await crypto.subtle.importKey("raw", new TextEncoder().encode(ABHOL_GEHEIMNIS),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const unterschrift = await crypto.subtle.sign("HMAC", schluessel,
    new TextEncoder().encode([p.server, p.port, p.benutzer, p.passwort].join("\u0000")));
  return Array.from(new Uint8Array(unterschrift)).slice(0, 8)
    .map(b => b.toString(16).padStart(2, "0")).join("");
}

function kanal(conn: Deno.TlsConn) {
  return {
    async lesen() {
      const puffer = new Uint8Array(32768);
      const n = await conn.read(puffer);
      return n === null ? null : puffer.subarray(0, n);
    },
    async schreiben(bytes: Uint8Array) {
      let gesendet = 0;
      while (gesendet < bytes.length) gesendet += await conn.write(bytes.subarray(gesendet));
    },
    schliessen() { try { conn.close(); } catch { /* schon zu */ } },
  };
}

type Abholung = {
  postfach: Postfach; abdruck: string; ergebnis?: {
    erstlauf: boolean; uidValiditaet: number; neueLetzteUid: number; mehrDa: boolean;
    // deno-lint-ignore no-explicit-any
    mails: any[];
  }; fehler?: string; anmeldung?: boolean; uebersprungen?: boolean;
};

async function einPostfach(p: Postfach, stand: Stand | undefined): Promise<Abholung> {
  const abdruck = await fingerabdruck(p);
  if (p.fehler) return { postfach: p, abdruck, fehler: p.fehler };
  if (stand && stand.fehler.startsWith("Anmeldung") && stand.fehler_am
      && stand.fingerabdruck === abdruck
      && Date.now() - Date.parse(stand.fehler_am) < PAUSE_NACH_ABLEHNUNG_MS) {
    return { postfach: p, abdruck, uebersprungen: true };
  }
  try {
    const conn = await Promise.race([
      Deno.connectTls({ hostname: p.server, port: p.port }),
      new Promise<never>((_, nein) => setTimeout(() => nein(new Error("Server nicht erreichbar")), 15000)),
    ]);
    const ergebnis = await Imap.abholen(kanal(conn), stand && stand.uidvalidity != null
      ? { uidValiditaet: Number(stand.uidvalidity), letzteUid: Number(stand.letzte_uid) }
      : null, {
      benutzer: p.benutzer, passwort: p.passwort, server: p.server,
      hoechstens: JE_POSTFACH, seitTagen: 3, fristMs: 30000,
    });
    return { postfach: p, abdruck, ergebnis };
  } catch (ausnahme) {
    const fehler = ausnahme as { message?: string; art?: string };
    return {
      postfach: p, abdruck, anmeldung: fehler.art === "anmeldung",
      fehler: String(fehler.message ?? ausnahme).slice(0, 200),
    };
  }
}

/* Claude sortiert alle neuen Mails in einem Aufruf. Liefert null, wenn es
   gerade nicht ging und der nächste Lauf es noch einmal versuchen soll. */
// deno-lint-ignore no-explicit-any
async function sortieren(mails: any[]): Promise<Record<number, any> | null> {
  const regeln = () => Object.fromEntries(mails.map(m => [m.nr, Logik.regelUrteil(m)]));
  const schluessel = Deno.env.get("ANTHROPIC_API_KEY");
  if (!schluessel) return regeln();

  const modell = Deno.env.get("POST_MODELL") || STANDARD_MODELL;
  const client = new Anthropic({ apiKey: schluessel, maxRetries: 1, timeout: 90_000 });
  // deno-lint-ignore no-explicit-any
  const anfrage: any = {
    model: modell,
    max_tokens: 8000,
    system: Logik.SYSTEM,
    // Sortieren ist keine schwere Denkaufgabe: wenig Aufwand, feste JSON-Form.
    output_config: { effort: "low", format: { type: "json_schema", schema: Logik.SCHEMA } },
    messages: [{ role: "user", content: Logik.anfrage(mails) }],
  };
  // Lehnt das Modell ab (Sicherheitsfilter), springt serverseitig ein
  // anderes ein. Haiku kennt das nicht.
  if (!/^claude-haiku/.test(modell)) {
    anfrage.betas = ["server-side-fallback-2026-07-01"];
    anfrage.fallbacks = "default";
  }

  try {
    const r = await client.beta.messages.create(anfrage);
    if (r.stop_reason !== "end_turn") {
      // refusal, max_tokens, schema_enforcement_failed: nach Regeln sortieren,
      // damit nichts hängen bleibt.
      console.log("Claude ohne brauchbare Antwort:", r.stop_reason);
      return regeln();
    }
    // deno-lint-ignore no-explicit-any
    const text = (r.content as any[]).filter(b => b.type === "text").map(b => b.text).join("");
    return Logik.urteileLesen(text, mails);
  } catch (ausnahme) {
    if (ausnahme instanceof Anthropic.RateLimitError || ausnahme instanceof Anthropic.InternalServerError
        || ausnahme instanceof Anthropic.APIConnectionError) {
      console.log("Claude gerade nicht erreichbar, nächster Versuch beim nächsten Lauf:", String(ausnahme).slice(0, 200));
      return null;
    }
    if (ausnahme instanceof Anthropic.APIError && (ausnahme.status ?? 0) >= 500) return null;
    // 400/401/403/404: Fehler, der beim Wiederholen nicht verschwindet.
    console.log("Claude lehnt die Anfrage ab:", String(ausnahme).slice(0, 300));
    return regeln();
  }
}

async function benachrichtigen(raum: string, n: { titel: string; text: string; marke: string }) {
  const a = await fetch(`${URL_BASIS}/functions/v1/stundenplan-melden`, {
    method: "POST",
    headers: { Authorization: `Bearer ${DIENST_SCHLUESSEL}`, "Content-Type": "application/json" },
    body: JSON.stringify({ geheimnis: MELDE_GEHEIMNIS, raum, ...n }),
  });
  if (!a.ok) throw new Error(`melden ${a.status}`);
}

async function lauf() {
  const liste = postfaecher();
  if (!liste.length) {
    // Nur die NAMEN, nie die Werte: hilft beim Einrichten (Tippfehler im Namen).
    const gesehen = Object.keys(Deno.env.toObject()).filter(n => /^(POST_|ANTHROPIC_)/.test(n)).sort();
    return { zustand: "keine_postfaecher", gesehen };
  }

  const staende = new Map<string, Stand>(
    ((await rufen("post_stand_lesen", {})) as Stand[] ?? []).map(s => [s.schluessel, s]));
  const abholungen = await Promise.all(liste.map(p => einPostfach(p, staende.get(p.schluessel))));

  // Alle neuen Mails durchnummerieren, für einen gemeinsamen Claude-Aufruf.
  // deno-lint-ignore no-explicit-any
  const mails: any[] = [];
  for (const a of abholungen) {
    for (const roh of a.ergebnis?.mails ?? []) {
      const mail = Logik.beschreiben({ ...roh, uidValiditaet: a.ergebnis!.uidValiditaet },
        a.postfach, mails.length + 1);
      mail.erstlauf = a.ergebnis!.erstlauf;
      mails.push(mail);
    }
  }

  let neu: Array<{ raum: string; kennung: string }> = [];
  let gemeldet = 0;
  const meldefehler: string[] = [];
  if (mails.length) {
    const vonClaude = await sortieren(mails);
    // deno-lint-ignore no-explicit-any
    let urteile: Record<number, any>;
    if (vonClaude) {
      urteile = vonClaude;
    } else {
      // Nichts speichern, Stand nicht weiterrücken: beim nächsten Lauf neu.
      // Wartet eine Mail aber schon eine halbe Stunde, sortieren die Regeln
      // - eine Note soll nicht stundenlang an einem Claude-Ausfall hängen.
      const aeltste = Math.min(...mails.map(m => Date.parse(m.eingegangen)));
      if (Date.now() - aeltste < 30 * 60 * 1000) return { zustand: "claude_spaeter", mails: mails.length };
      urteile = Object.fromEntries(mails.map(m => [m.nr, Logik.regelUrteil(m)]));
    }
    neu = await rufen("post_einliefern", {
      p_mails: mails.map(m => ({
        kennung: m.kennung, postfach: m.postfach, gruppe: urteile[m.nr].gruppe,
        absender: m.absender, betreff: m.betreff, eingegangen: m.eingegangen,
        link: m.link, zusammenfassung: urteile[m.nr].zusammenfassung,
      })),
    }) ?? [];

    const jetzt = new Date();
    const gemeldetKennungen: string[] = [];
    for (const eintrag of neu) {
      const mail = mails.find(m => m.kennung === eintrag.kennung);
      if (!mail || !Logik.melden(mail, urteile[mail.nr], mail.erstlauf, jetzt)) continue;
      try {
        await benachrichtigen(eintrag.raum, Logik.nachricht(mail, urteile[mail.nr]));
        gemeldet++;
        gemeldetKennungen.push(mail.kennung);
      } catch (ausnahme) {
        meldefehler.push(String((ausnahme as Error).message).slice(0, 120));
      }
    }
    if (gemeldetKennungen.length) {
      try { await rufen("post_gemeldet", { p_kennungen: gemeldetKennungen }); } catch { /* nur Anzeige */ }
    }
  }

  // Erst jetzt den Stand je Postfach weiterrücken: alles ist gespeichert.
  for (const a of abholungen) {
    if (a.uebersprungen) continue;
    await rufen("post_stand_setzen", {
      p_schluessel: a.postfach.schluessel,
      p_name: a.postfach.name,
      p_uidvalidity: a.ergebnis ? a.ergebnis.uidValiditaet : null,
      p_letzte_uid: a.ergebnis ? a.ergebnis.neueLetzteUid : null,
      p_fehler: a.fehler ? (a.anmeldung ? "Anmeldung abgelehnt" : a.fehler) : "",
      p_fingerabdruck: a.abdruck,
    });
  }
  try { await rufen("post_aufraeumen", {}); } catch { /* der nächtliche Lauf erledigt es */ }

  return {
    zustand: "ok",
    postfaecher: abholungen.map(a => ({
      name: a.postfach.name,
      neu: a.ergebnis?.mails.length ?? 0,
      erstlauf: a.ergebnis?.erstlauf ?? false,
      mehr_da: a.ergebnis?.mehrDa ?? false,
      fehler: a.uebersprungen ? "pausiert nach abgelehnter Anmeldung" : (a.fehler ?? ""),
    })),
    gespeichert: neu.length,
    gemeldet,
    meldefehler,
  };
}

Deno.serve(async (anfrage) => {
  if (anfrage.method !== "POST") return antwort({ fehler: "nur POST" }, 405);
  let koerper: Record<string, unknown> = {};
  try { koerper = await anfrage.json(); } catch { return antwort({ fehler: "kein JSON" }, 400); }
  if (typeof koerper.geheimnis !== "string" || !gleich(koerper.geheimnis, ABHOL_GEHEIMNIS)) {
    return antwort({ fehler: "nicht berechtigt" }, 403);
  }

  // Läuft noch ein Durchgang (langsamer Server, Claude braucht lange)?
  if (!(await rufen("post_lauf_beginnen", {}))) return antwort({ zustand: "laeuft_schon" });
  try {
    return antwort(await lauf());
  } catch (ausnahme) {
    console.log("Abholen gescheitert:", String((ausnahme as Error).message ?? ausnahme).slice(0, 300));
    return antwort({ fehler: String((ausnahme as Error).message ?? ausnahme).slice(0, 200) }, 500);
  } finally {
    try { await rufen("post_lauf_beenden", {}); } catch { /* läuft nach 4 Minuten ab */ }
  }
});
