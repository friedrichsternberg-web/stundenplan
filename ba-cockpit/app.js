/* =========================================================================
   BA-Cockpit – Start, Login und Navigation

   Ablauf:
   1. Nicht angemeldet: Es erscheint nur ein E-Mail-Feld für den Magic Link.
   2. Angemeldet: Beim allerersten Mal legt die Datenbank die Startdaten
      an. Dann erscheint das Gerüst mit Kopfzeile, Modulbereich und
      Navigation.
   3. Welches Modul zu sehen ist, steht in der Adresse hinter dem #,
      zum Beispiel #/literatur. So funktionieren Zurück-Taste und
      Neuladen wie gewohnt.

   Diese App enthält bewusst keine KI-Funktionen. Alles, was sie prüft,
   folgt festen Regeln.

   Diese Datei wird als letzte geladen, nach hilfen.js und den Modulen.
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

/* Die Module in der Reihenfolge, in der sie in der Navigation stehen.
   Das erste ist die Startseite. */
const MODULE = [MODUL_COCKPIT, MODUL_LITERATUR, MODUL_SCHREIBEN, MODUL_EMPIRIE, MODUL_NACHWEISE, MODUL_NOTIZEN];

/* Seiten, die umgezogen sind. Alte Adressen, etwa Lesezeichen, führen weiter. */
const UMGEZOGEN = { "#/nachweise/gespraeche": "#/empirie/gespraeche" };

const seitenkoerper = document.getElementById("app");

/* Merkt sich, für welchen Nutzer die Ansicht zuletzt gezeichnet wurde.
   Supabase meldet sich regelmäßig, etwa wenn die Anmeldung im
   Hintergrund verlängert wird. Dann soll die Seite nicht jedes Mal neu
   aufgebaut werden. */
let zuletztAngezeigterNutzer = undefined;

/* Die Teile des Gerüsts, die beim Modulwechsel angepasst werden.
   Solange niemand angemeldet ist, sind sie leer. */
let geruest = null;

/* Zählt mit, wie oft ein Modul geöffnet wurde. Siehe modulAusAdresseAnzeigen(). */
let aufrufNummer = 0;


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
  geruest = null;
  wordBeenden();
  notizenVergessen();
  quellenDateienVergessen();
  sucheVergessen();
  document.title = "BA-Cockpit";

  // Zwei Wege: Magic Link per Mail oder Passwort. Supabase verschickt
  // über den eingebauten Mailserver nur wenige Mails pro Stunde. Das
  // Passwort ist der Weg, wenn dieses Limit erreicht ist.
  let mitPasswort = false;

  const eingabeEmail = element("input", {
    type: "email",
    name: "email",
    autocomplete: "username",
    inputmode: "email",
    placeholder: "E-Mail",
    required: "",
    "aria-label": "E-Mail",
  });
  const eingabePasswort = element("input", {
    type: "password",
    name: "passwort",
    autocomplete: "current-password",
    placeholder: "Passwort",
    "aria-label": "Passwort",
    hidden: "",
  });
  const knopfSenden = element("button", { type: "submit" }, "Link senden");
  const meldungsZeile = element("p", { klasse: "meldung", role: "status" });
  const knopfWechsel = element("button", { type: "button", klasse: "zweitrangig", beiKlick: wegWechseln }, "Mit Passwort");

  if (hinweis) {
    meldungsZeile.textContent = hinweis;
    meldungsZeile.classList.add("fehler");
  }

  function wegWechseln() {
    mitPasswort = !mitPasswort;
    eingabePasswort.hidden = !mitPasswort;
    eingabePasswort.required = mitPasswort;
    knopfSenden.textContent = mitPasswort ? "Anmelden" : "Link senden";
    knopfWechsel.textContent = mitPasswort ? "Mit Link" : "Mit Passwort";
    meldungsZeile.className = "meldung";
    meldungsZeile.textContent = "";
    (mitPasswort && eingabeEmail.value ? eingabePasswort : eingabeEmail).focus();
  }

  function fehlerZeigen(text) {
    meldungsZeile.className = "meldung fehler";
    meldungsZeile.textContent = text;
  }

  async function absenden(ereignis) {
    // Verhindert, dass der Browser das Formular auf klassische Art abschickt
    // und die Seite neu lädt.
    ereignis.preventDefault();

    knopfArbeitet(knopfSenden, true);
    meldungsZeile.className = "meldung";
    meldungsZeile.textContent = mitPasswort ? "Melde an …" : "Sende …";

    const email = eingabeEmail.value.trim();

    if (mitPasswort) {
      // Klappt es, meldet Supabase die neue Anmeldung, und das Gerüst
      // erscheint von selbst (siehe Start am Ende dieser Datei).
      const { error: fehler } = await datenbank.auth.signInWithPassword({ email, password: eingabePasswort.value });
      knopfArbeitet(knopfSenden, false);
      if (fehler) {
        fehlerZeigen(fehler.status === 429
          ? "Zu viele Versuche. Bitte später erneut."
          : "E-Mail oder Passwort falsch.");
      }
      return;
    }

    // Nach dem Klick auf den Link landet man genau auf dieser Seite wieder.
    const ruecksprungAdresse = window.location.origin + window.location.pathname;

    const { error: fehler } = await datenbank.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: ruecksprungAdresse },
    });

    knopfArbeitet(knopfSenden, false);

    if (fehler) {
      // Supabase verschickt über den eingebauten Mailserver nur wenige
      // Mails pro Stunde. Dieser Fall ist häufig genug für eine eigene Meldung.
      fehlerZeigen(fehler.status === 429
        ? "Mail-Limit erreicht. Mit Passwort anmelden oder in einer Stunde erneut."
        : "Senden fehlgeschlagen: " + fehler.message);
      return;
    }

    meldungsZeile.classList.add("gut");
    meldungsZeile.textContent = "Link verschickt. Postfach öffnen.";
  }

  seitenkoerper.replaceChildren(
    element("main", { klasse: "login" },
      element("h1", {}, "BA-Cockpit"),
      element("form", { klasse: "karte formular", beiAbsenden: absenden },
        eingabeEmail,
        eingabePasswort,
        knopfSenden,
        meldungsZeile,
      ),
      knopfWechsel,
    ),
  );
  eingabeEmail.focus();
}


/* -------------------------------------------------------------------------
   Ansicht: Angemeldet

   Das Gerüst wird einmal gebaut. Beim Wechsel zwischen den Modulen
   tauschen nur Überschrift, Inhalt und markierter Reiter.
   ------------------------------------------------------------------------- */

/* Vor dem Abmelden kommt noch in die Datenbank, was gerade getippt wurde.
   Die Word-Datei verschwindet aus diesem Browser. */
async function abmelden() {
  await notizenSpeichern();
  await wordVergessen();
  await datenbank.auth.signOut({ scope: "local" });
}

function geruestAnzeigen(sitzung) {
  const ueberschrift = element("h1");
  const hinweisLeiste = element("p", { klasse: "hinweisleiste", role: "alert", hidden: "" });
  const modulbereich = element("main", { klasse: "modulbereich" });
  const suche = sucheBauen({ datenbank });

  // Ein Reiter je Modul. Es sind echte Links, damit Langdrücken,
  // Zurück-Taste und Tastaturbedienung wie gewohnt funktionieren.
  const reiter = MODULE.map(modul =>
    element("a", { href: "#/" + modul.schluessel, "data-modul": modul.schluessel },
      symbol(modul.schluessel),
      element("span", {}, modul.titel),
    ),
  );
  // Nach einem Mausklick bliebe der Reiter im Fokus, und der Browser zeichnete
  // bei der nächsten Taste einen Rahmen darum. Mit der Tastatur geöffnet
  // (detail ist dann 0) behält er den Fokus.
  for (const link of reiter) {
    link.addEventListener("click", ereignis => { if (ereignis.detail > 0) link.blur(); });
  }

  seitenkoerper.replaceChildren(
    element("div", { klasse: "app" },
      element("header", { klasse: "kopf" },
        ueberschrift,
        element("div", { klasse: "kopfwerkzeuge" },
          suche.knopf,
          menueBauen({ datenbank, sitzung, hinweisZeigen, abmelden })),
      ),
      element("nav", { klasse: "navigation", "aria-label": "Module" },
        element("span", { klasse: "marke" }, "BA-Cockpit"),
        ...reiter,
      ),
      hinweisLeiste,
      modulbereich,
      suche.fenster,
    ),
  );

  geruest = { sitzung, ueberschrift, hinweisLeiste, modulbereich, reiter };
  // Liest Word neu gespeichert, zeichnet sich die offene Seite neu, außer es
  // ist gerade etwas in Bearbeitung.
  wordStarten({
    datenbank,
    nutzer: sitzung.user.id,
    nachAenderung: () => { if (geruest && !eingabeIstOffen()) modulAusAdresseAnzeigen({ aktualisieren: true }); },
  });
  modulAusAdresseAnzeigen();
  startdatenSicherstellen();
}

/* Beim ersten Login legt die Datenbank Termine, Checklisten, Bausteine
   und Fragen an. Die Funktion erkennt selbst, ob das schon geschehen
   ist. Ist es gerade erst passiert, wird das offene Modul neu gezeichnet,
   damit die frischen Daten erscheinen. */
async function startdatenSicherstellen() {
  const { data: neuAngelegt, error: fehler } = await datenbank.rpc("ba_startdaten_anlegen");
  if (!geruest) return;

  if (fehler) {
    hinweisZeigen("Keine Verbindung zur Datenbank.");
    return;
  }
  if (neuAngelegt) modulAusAdresseAnzeigen();
}

/* Liest aus der Adresse, welches Modul gemeint ist, und zeigt es an.
   Ohne oder mit unbekannter Angabe erscheint die Startseite.
   Der erste Teil der Adresse nennt das Modul, ein zweiter Teil eine
   Unterseite: #/nachweise/ki öffnet im Modul Nachweise den Reiter KI.
   Ein dritter Teil nennt einen Eintrag: #/schreiben/kapitel/<Kennung> zeigt
   das Kapitel, #/nachweise/fragen/<Kennung> öffnet das Formular der Frage.
   Was danach kommt, etwa die Seite einer PDF, steht in "weiteres".
   Welche Unterseiten es gibt, entscheidet das Modul selbst. */
function modulAusAdresseAnzeigen({ aktualisieren = false } = {}) {
  if (!geruest) return;

  for (const [alt, neu] of Object.entries(UMGEZOGEN)) {
    const adresse = window.location.hash;
    if (adresse === alt || adresse.startsWith(alt + "/")) history.replaceState(null, "", neu + adresse.slice(alt.length));
  }

  const [gesuchterSchluessel, unterseite = "", eintrag = "", ...weiteres] = window.location.hash
    .replace(/^#\/?/, "")
    .split("/");
  let modul = MODULE.find(anderes => anderes.schluessel === gesuchterSchluessel);
  if (!modul) {
    modul = MODULE[0];
    // replaceState statt einer neuen Adresse, damit die Zurück-Taste
    // nicht auf einer leeren oder falschen Adresse landet.
    history.replaceState(null, "", "#/" + modul.schluessel);
  }

  geruest.ueberschrift.textContent = modul.titel;
  document.title = modul.titel + " · BA-Cockpit";
  for (const link of geruest.reiter) {
    if (link.dataset.modul === modul.schluessel) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }

  // Beim Aktualisieren bleibt die Seite an ihrer Stelle. Bis die neuen
  // Daten da sind, behält der Bereich seine Höhe, sonst spränge sie hoch.
  const bereich = geruest.modulbereich;
  bereich.style.minHeight = aktualisieren ? bereich.offsetHeight + "px" : "";
  if (aktualisieren) setTimeout(() => { bereich.style.minHeight = ""; }, 3000);
  else {
    window.scrollTo(0, 0);
    auftrittStarten(bereich);
  }
  geruest.hinweisLeiste.hidden = true;

  // Jeder Aufruf bekommt eine eigene Nummer. Lädt ein Modul noch Daten,
  // während schon ein anderes geöffnet wurde, erkennt es an der Nummer,
  // dass es nicht mehr zeichnen soll.
  aufrufNummer++;
  pdfSchliessen();
  const eigeneNummer = aufrufNummer;

  modul.anzeigen(geruest.modulbereich, {
    datenbank,
    sitzung: geruest.sitzung,
    unterseite: modul.schluessel === gesuchterSchluessel ? unterseite : "",
    eintrag,
    weiteres: weiteres.map(teil => { try { return decodeURIComponent(teil); } catch { return ""; } }),
    aktualisieren,
    istNochAktuell: () => geruest !== null && eigeneNummer === aufrufNummer,
    hinweisZeigen,
  });
}


/* Zeigt oben einen Hinweis: rot, etwa wenn Speichern fehlgeschlagen ist,
   oder grün mit art "gut", etwa nach einem Import. Ein grüner Hinweis
   verschwindet nach ein paar Sekunden von selbst. */
let hinweisZeitgeber = null;
function hinweisZeigen(text, art) {
  if (!geruest) return;
  const leiste = geruest.hinweisLeiste;
  leiste.textContent = text;
  leiste.classList.toggle("gut", art === "gut");
  leiste.hidden = false;
  clearTimeout(hinweisZeitgeber);
  if (art === "gut") hinweisZeitgeber = setTimeout(() => { leiste.hidden = true; }, 4000);
}

window.addEventListener("hashchange", () => modulAusAdresseAnzeigen());


/* -------------------------------------------------------------------------
   Aktualisieren nach einer Pause

   Kommt die App nach mehr als zehn Sekunden wieder in den Vordergrund, lädt
   sie das offene Modul neu. Die Pause ist kurz, damit man im Gespräch mit
   Claude nach jedem Eintrag in die App wechseln und ihn sehen kann. So erscheinen Einträge vom anderen Gerät oder
   von Claude. Ist gerade etwas in Bearbeitung oder keine Verbindung da,
   bleibt alles, wie es ist, und der nächste Wechsel versucht es wieder.
   ------------------------------------------------------------------------- */

const PAUSE_BIS_AKTUALISIEREN = 10 * 1000;
let imHintergrundSeit = null;

/* Ein offenes Formular, die Import-Vorschau oder ein Feld mit Text, in dem
   gerade der Cursor steht. */
function eingabeIstOffen() {
  const bereich = geruest.modulbereich;
  if (bereich.querySelector(".eintragsformular, .terminformular, [data-eingabe-offen]")) return true;
  const textfelder = bereich.querySelectorAll("input[type=text], textarea");
  return [...textfelder].some(feld => feld.value && (feld === document.activeElement || feld.dataset.feld === "neuer-schritt"));
}

function inDenHintergrund() {
  if (imHintergrundSeit === null) imHintergrundSeit = Date.now();
}

function inDenVordergrund() {
  if (imHintergrundSeit === null || document.hidden) return;
  if (!geruest || Date.now() - imHintergrundSeit <= PAUSE_BIS_AKTUALISIEREN) {
    imHintergrundSeit = null;
    return;
  }
  if (!navigator.onLine || eingabeIstOffen()) return;
  imHintergrundSeit = null;
  modulAusAdresseAnzeigen({ aktualisieren: true });
}

// Am iPhone meldet sich "visibilitychange". Am Laptop bleibt das Fenster
// oft sichtbar, während ein anderes vorn ist; dafür gibt es blur und focus.
document.addEventListener("visibilitychange", () => (document.hidden ? inDenHintergrund() : inDenVordergrund()));
window.addEventListener("blur", inDenHintergrund);
window.addEventListener("focus", inDenVordergrund);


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
    if (nutzerKennung === zuletztAngezeigterNutzer) {
      // Gleicher Nutzer, nur die Anmeldung wurde verlängert: Die neue
      // Sitzung merken, aber nichts neu zeichnen.
      if (geruest && sitzung) geruest.sitzung = sitzung;
      return;
    }
    zuletztAngezeigterNutzer = nutzerKennung;

    if (sitzung) {
      geruestAnzeigen(sitzung);
    } else {
      loginAnzeigen(fehlerBeimStart);
      fehlerBeimStart = null;
    }
  }, 0);
});
