/* =========================================================================
   Mails für die App: lesen (seit 14.10.2026, Postfächer seit 26.12.2026).

   Abgeholt werden die Mails von der Funktion "post-abholen" (IMAP, alle
   fünf Minuten). Hier liest nur die App, mit dem Gerätecode. Freigegeben
   sind nur Räume in sync.post_zugang, alle anderen bekommen 403 - wie
   beim Training.

   Geliefert werden je Mail: Postfach, Gruppe, Absender, Betreff, Zeit,
   Link, Claudes Ein-Satz-Zusammenfassung und ob sie gemeldet wurde. Dazu
   je Postfach, wann zuletzt abgeholt wurde und ob es klemmt.

   Bis 26.12.2026 lieferte hier ein Google-Skript ein (Aktion
   "einliefern"). Das gibt es nicht mehr.

   verify_jwt steht auf false: geprüft wird hier selbst, über den Code.
   ========================================================================= */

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

Deno.serve(async (anfrage) => {
  if (anfrage.method === "OPTIONS") return new Response("ok", { headers: KOPFZEILEN });
  if (anfrage.method !== "POST") return antwort({ fehler: "nur POST" }, 405);

  let koerper: Record<string, unknown> = {};
  try { koerper = await anfrage.json(); }
  catch { return antwort({ fehler: "kein JSON" }, 400); }

  try {
    if (koerper.aktion === "lesen") return await lesen(koerper);
    return antwort({ fehler: "unbekannte Aktion" }, 400);
  } catch (ausnahme) {
    return antwort({ fehler: String((ausnahme as Error).message).slice(0, 200) }, 500);
  }
});
