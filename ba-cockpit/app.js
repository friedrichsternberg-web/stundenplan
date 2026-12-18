/* =========================================================================
   BA-Cockpit – App

   Schritt 1: Login per Magic Link. Wer nicht angemeldet ist, sieht nur
   ein E-Mail-Feld. Nach dem Klick auf den Link in der Mail ist man
   angemeldet, und beim allerersten Mal legt die Datenbank die
   Startdaten an (Termine, Checklisten, Bausteine, Fragen).

   Diese App enthält bewusst keine KI-Funktionen. Alles, was sie später
   prüft, folgt festen Regeln.
   ========================================================================= */

"use strict";

/* Adresse des Supabase-Projekts und der öffentliche Schlüssel.
   Der Publishable Key darf im Quelltext stehen: Er gibt für sich
   genommen nichts frei. Was ein Nutzer lesen und schreiben darf,
   entscheiden die Row-Level-Security-Regeln in der Datenbank. Der
   geheime Service-Role-Key gehört niemals hierher. */
const SUPABASE_ADRESSE = "https://copydwpdqpnwjvknsakz.supabase.co";
const SUPABASE_OEFFENTLICHER_SCHLUESSEL = "sb_publishable_d7pxVkeMCqwhFsLrupDovA_ag2SmffE";

/* Die Verbindung zur Datenbank. "implicit" heißt: Der Magic Link
   funktioniert auch, wenn er in einem anderen Browser geöffnet wird als
   dem, in dem er angefordert wurde. Das passiert auf dem iPhone leicht,
   weil Mail-Apps Links gern in ihrem eigenen Browserfenster öffnen. */
const datenbank = supabase.createClient(SUPABASE_ADRESSE, SUPABASE_OEFFENTLICHER_SCHLUESSEL, {
  auth: {
    flowType: "implicit",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

const inhaltsbereich = document.getElementById("inhalt");

/* Merkt sich, für welchen Nutzer die Ansicht zuletzt gezeichnet wurde.
   Supabase meldet sich regelmäßig, etwa wenn die Anmeldung im
   Hintergrund verlängert wird. Dann soll die Seite nicht jedes Mal neu
   aufgebaut werden. */
let zuletztAngezeigterNutzer = undefined;


/* -------------------------------------------------------------------------
   Hilfsfunktion zum Bauen von Seitenelementen

   Texte werden immer als reiner Text eingesetzt, nie als HTML. So kann
   ein Eintrag mit spitzen Klammern die Seite nicht verändern.
   ------------------------------------------------------------------------- */

function element(tagName, eigenschaften = {}, ...kinder) {
  const neuesElement = document.createElement(tagName);
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (name.startsWith("bei")) {
      // "beiKlick" wird zu addEventListener("click", …), siehe Zuordnung unten.
      neuesElement.addEventListener(EREIGNIS_NAMEN[name], wert);
    } else if (name === "klasse") {
      neuesElement.className = wert;
    } else {
      neuesElement.setAttribute(name, wert);
    }
  }
  for (const kind of kinder) {
    if (kind === null || kind === undefined) continue;
    neuesElement.append(typeof kind === "string" ? document.createTextNode(kind) : kind);
  }
  return neuesElement;
}

const EREIGNIS_NAMEN = {
  beiKlick: "click",
  beiAbsenden: "submit",
};

function ansichtErsetzen(...neueElemente) {
  inhaltsbereich.replaceChildren(...neueElemente);
}


/* -------------------------------------------------------------------------
   Fehler aus dem Magic Link

   Ist ein Link abgelaufen oder schon benutzt, schickt Supabase den
   Browser mit einer Fehlerbeschreibung hinter dem #-Zeichen zurück.
   Diese Beschreibung wird hier ausgelesen und danach aus der Adresszeile
   entfernt, damit sie beim Neuladen nicht wieder erscheint.
   ------------------------------------------------------------------------- */

function fehlerAusLinkLesen() {
  const teilHinterRaute = new URLSearchParams(window.location.hash.slice(1));
  const fehlerCode = teilHinterRaute.get("error_code");
  if (!fehlerCode) return null;

  history.replaceState(null, "", window.location.pathname + window.location.search);

  if (fehlerCode === "otp_expired") return "Link abgelaufen. Bitte neu anfordern.";
  return "Anmeldung fehlgeschlagen. Bitte neuen Link anfordern.";
}

/* Nur einmal anzeigen: Nach einem späteren Abmelden soll der alte
   Fehler nicht wieder auftauchen. */
let fehlerBeimStart = fehlerAusLinkLesen();


/* -------------------------------------------------------------------------
   Ansicht: Nicht angemeldet
   ------------------------------------------------------------------------- */

function loginAnzeigen(hinweis) {
  const eingabeEmail = element("input", {
    type: "email",
    name: "email",
    autocomplete: "email",
    inputmode: "email",
    placeholder: "E-Mail",
    required: "",
    "aria-label": "E-Mail",
  });
  const knopfSenden = element("button", { type: "submit" }, "Link senden");
  const meldungsZeile = element("p", { klasse: "meldung", role: "status" });

  if (hinweis) {
    meldungsZeile.textContent = hinweis;
    meldungsZeile.classList.add("fehler");
  }

  async function linkAnfordern(ereignis) {
    // Verhindert, dass der Browser das Formular auf klassische Art abschickt
    // und die Seite neu lädt.
    ereignis.preventDefault();

    knopfSenden.disabled = true;
    meldungsZeile.className = "meldung";
    meldungsZeile.textContent = "Sende …";

    // Nach dem Klick auf den Link landet man genau auf dieser Seite wieder.
    const ruecksprungAdresse = window.location.origin + window.location.pathname;

    const { error: fehler } = await datenbank.auth.signInWithOtp({
      email: eingabeEmail.value.trim(),
      options: { emailRedirectTo: ruecksprungAdresse },
    });

    knopfSenden.disabled = false;

    if (fehler) {
      meldungsZeile.classList.add("fehler");
      // Supabase verschickt über den eingebauten Mailserver nur wenige
      // Mails pro Stunde. Dieser Fall ist häufig genug für eine eigene Meldung.
      meldungsZeile.textContent = fehler.status === 429
        ? "Zu viele Versuche. Bitte später erneut."
        : "Senden fehlgeschlagen: " + fehler.message;
      return;
    }

    meldungsZeile.classList.add("gut");
    meldungsZeile.textContent = "Link verschickt. Postfach öffnen.";
  }

  ansichtErsetzen(
    element("h1", {}, "BA-Cockpit"),
    element("form", { klasse: "karte formular", beiAbsenden: linkAnfordern },
      eingabeEmail,
      knopfSenden,
      meldungsZeile,
    ),
  );
  eingabeEmail.focus();
}


/* -------------------------------------------------------------------------
   Ansicht: Angemeldet

   In Schritt 1 nur ein Lebenszeichen: Wer ist angemeldet, und antwortet
   die Datenbank? Ab Schritt 2 steht hier die Navigation.
   ------------------------------------------------------------------------- */

async function angemeldetAnzeigen(sitzung) {
  const statusZeile = element("p", { klasse: "meldung leise", role: "status" }, "Verbinde …");

  async function abmelden() {
    await datenbank.auth.signOut({ scope: "local" });
  }

  ansichtErsetzen(
    element("h1", {}, "BA-Cockpit"),
    element("section", { klasse: "karte" },
      element("div", { klasse: "zeile" },
        element("span", {}, sitzung.user.email),
        element("button", { type: "button", klasse: "zweitrangig", beiKlick: abmelden }, "Abmelden"),
      ),
      statusZeile,
    ),
  );

  // Beim ersten Login die Startdaten anlegen. Die Funktion in der
  // Datenbank erkennt selbst, ob das schon geschehen ist.
  const { error: fehlerStartdaten } = await datenbank.rpc("ba_startdaten_anlegen");
  if (fehlerStartdaten) {
    statusZeile.className = "meldung fehler";
    statusZeile.textContent = "Datenbank antwortet nicht: " + fehlerStartdaten.message;
    return;
  }

  // Probeweise lesen, um zu zeigen, dass Lesen mit Row Level Security klappt.
  const { count: anzahlTermine, error: fehlerLesen } = await datenbank
    .from("ba_termine")
    .select("id", { count: "exact", head: true });

  if (fehlerLesen) {
    statusZeile.className = "meldung fehler";
    statusZeile.textContent = "Lesen fehlgeschlagen: " + fehlerLesen.message;
    return;
  }

  statusZeile.className = "meldung gut";
  statusZeile.textContent = `Verbunden · ${anzahlTermine} Termine`;
}


/* -------------------------------------------------------------------------
   Start

   Supabase meldet jede Änderung der Anmeldung, auch den Zustand beim
   Öffnen der Seite. Danach richtet sich, welche Ansicht erscheint.
   setTimeout ist nötig, weil Supabase innerhalb dieser Meldung keine
   weiteren Datenbankaufrufe erlaubt; sie würden sonst hängen bleiben.
   ------------------------------------------------------------------------- */

datenbank.auth.onAuthStateChange((ereignis, sitzung) => {
  setTimeout(() => {
    const nutzerKennung = sitzung ? sitzung.user.id : null;
    if (nutzerKennung === zuletztAngezeigterNutzer) return;
    zuletztAngezeigterNutzer = nutzerKennung;

    if (sitzung) {
      angemeldetAnzeigen(sitzung);
    } else {
      loginAnzeigen(fehlerBeimStart);
      fehlerBeimStart = null;
    }
  }, 0);
});
