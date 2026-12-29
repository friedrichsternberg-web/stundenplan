/* =========================================================================
   Mails für die App: lesen (seit 14.10.2026, Postfächer seit 26.12.2026).

   Abgeholt werden die Mails von der Funktion "post-abholen" (IMAP, alle
   fünf Minuten). Hier liest nur die App, mit dem Gerätecode. Freigegeben
   sind nur Räume in sync.post_zugang, alle anderen bekommen 403 - wie
   beim Training.

   Geliefert werden je Mail: Postfach, Gruppe, Absender, Betreff, Zeit,
   Link, Claudes Ein-Satz-Zusammenfassung und ob sie gemeldet wurde. Dazu
   je Postfach, wann zuletzt abgeholt wurde und ob es klemmt.

   Die Aktion "mail" (seit 29.12.2026) holt EINE Mail ganz, frisch per IMAP
   aus dem Postfach und nur lesend, wenn Friedrich sie in der App antippt.
   Gespeichert wird der Text dabei weiterhin nirgends (Entscheidung vom
   26.12.2026). Holen lassen sich nur Mails, die in seiner Liste stehen.

   imap.js und mime.js liegen im Ordner post-abholen und werden beim
   Aufspielen neben diese Datei gelegt (wie vorkommen.js bei planer-mcp).

   Bis 26.12.2026 lieferte hier ein Google-Skript ein (Aktion
   "einliefern"). Das gibt es nicht mehr.

   verify_jwt steht auf false: geprüft wird hier selbst, über den Code.
   ========================================================================= */

import "./mime.js";
import "./imap.js";

// deno-lint-ignore no-explicit-any
const G = globalThis as any;

const URL_BASIS = Deno.env.get("SUPABASE_URL")!;
const DIENST_SCHLUESSEL = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const KOPFZEILEN = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function antwort(inhalt: unknown, status = 200) {
  return new Response(JSON.stringify(inhalt), { status, headers: KOPFZEILEN });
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

async function lesen(koerper: Record<string, unknown>) {
  const code = typeof koerper.code === "string" ? koerper.code : "";
  if (!(await rufen("post_erlaubt", { schluessel: code }))) {
    return antwort({ zustand: "nicht_freigegeben" }, 403);
  }
  const [mails, postfaecher] = await Promise.all([
    rufen("post_lesen", { schluessel: code }),
    rufen("post_postfaecher", {}),
  ]);
  return antwort({
    zustand: "ok",
    abgerufenAm: new Date().toISOString(),
    mails: mails ?? [],
    postfaecher: postfaecher ?? [],
  });
}

/* Dieselben Secrets und Standard-Server wie in post-abholen/index.ts. */
const STANDARD_SERVER: Record<string, string> = {
  GMAIL: "imap.gmail.com",
  HWR: "imap.stud.hwr-berlin.de",
  ICLOUD: "imap.mail.me.com",
  GMX: "imap.gmx.net",
  WEBDE: "imap.web.de",
};
const HTML_HOECHSTENS = 1_500_000;

function kanal(conn: Deno.TlsConn) {
  return {
    async lesen() {
      const puffer = new Uint8Array(65536);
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

async function mailLesen(koerper: Record<string, unknown>) {
  const code = typeof koerper.code === "string" ? koerper.code : "";
  if (!(await rufen("post_erlaubt", { schluessel: code }))) {
    return antwort({ zustand: "nicht_freigegeben" }, 403);
  }
  const kennung = typeof koerper.kennung === "string" ? koerper.kennung : "";
  const teile = kennung.match(/^([A-Z0-9]{1,30})-(\d{1,15})-(\d{1,15})$/);
  if (!teile) return antwort({ zustand: "nicht_da" });

  const [mails, postfaecher] = await Promise.all([
    rufen("post_lesen", { schluessel: code }),
    rufen("post_postfaecher", {}),
  ]);
  // deno-lint-ignore no-explicit-any
  const eintrag = (mails ?? []).find((m: any) => m.kennung === kennung);
  if (!eintrag) return antwort({ zustand: "nicht_da" });
  // Ein abgelehntes Passwort nicht bei jedem Antippen neu versuchen, sonst
  // sperrt der Anbieter das Konto (siehe post-abholen).
  // deno-lint-ignore no-explicit-any
  const stand = (postfaecher ?? []).find((p: any) => p.name === eintrag.postfach);
  if (stand && /^Anmeldung/.test(stand.fehler ?? "")) return antwort({ zustand: "anmeldung" });

  const [, k, uidValiditaet, uid] = teile;
  const server = Deno.env.get(`POST_${k}_SERVER`) || STANDARD_SERVER[k] || "";
  const benutzer = Deno.env.get(`POST_${k}_BENUTZER`) || Deno.env.get(`POST_${k}_ADRESSE`) || "";
  const passwort = Deno.env.get(`POST_${k}_PASSWORT`) || "";
  if (!server || !benutzer || !passwort) return antwort({ zustand: "nicht_da" });

  try {
    const conn = await Promise.race([
      Deno.connectTls({ hostname: server, port: Number(Deno.env.get(`POST_${k}_PORT`) || 993) }),
      new Promise<never>((_, nein) => setTimeout(() => nein(new Error("Server nicht erreichbar")), 12000)),
    ]);
    const geholt = await G.PostImap.eineMail(kanal(conn), {
      benutzer, passwort, server, uid: Number(uid), uidValiditaet: Number(uidValiditaet), fristMs: 20000,
    });
    if (!geholt) return antwort({ zustand: "nicht_da" });
    const mail = G.PostMime.mailInhalt(geholt.roh);
    const zuGross = mail.html.length > HTML_HOECHSTENS;
    return antwort({
      zustand: "ok",
      mail: { ...mail, html: zuGross ? "" : mail.html, text: mail.text.slice(0, 300_000), gekuerzt: geholt.gekuerzt },
    });
  } catch (ausnahme) {
    const fehler = ausnahme as { message?: string; art?: string };
    // Nur die Art des Fehlers, nie Inhalte oder Zugangsdaten.
    console.log("Mail holen gescheitert:", k, fehler.art ?? "", String(fehler.message ?? "").slice(0, 120));
    return antwort({ zustand: fehler.art === "anmeldung" ? "anmeldung" : "nicht_erreichbar" });
  }
}

Deno.serve(async (anfrage) => {
  if (anfrage.method === "OPTIONS") return new Response("ok", { headers: KOPFZEILEN });
  if (anfrage.method !== "POST") return antwort({ fehler: "nur POST" }, 405);

  let koerper: Record<string, unknown> = {};
  try { koerper = await anfrage.json(); }
  catch { return antwort({ fehler: "kein JSON" }, 400); }

  try {
    if (koerper.aktion === "lesen") return await lesen(koerper);
    if (koerper.aktion === "mail") return await mailLesen(koerper);
    return antwort({ fehler: "unbekannte Aktion" }, 400);
  } catch (ausnahme) {
    return antwort({ fehler: String((ausnahme as Error).message).slice(0, 200) }, 500);
  }
});
