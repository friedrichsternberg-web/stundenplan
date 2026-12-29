// Anmeldung und Speicher über Supabase. Diese Datei gibt es nur in der Fassung im Netz.
// Der Schlüssel hier ist öffentlich. Wer was lesen darf, regelt die Datenbank selbst (Row Level Security).
{
  const datenbank = window.supabase.createClient("https://copydwpdqpnwjvknsakz.supabase.co", "sb_publishable_d7pxVkeMCqwhFsLrupDovA_ag2SmffE");
  const INHALT = "transferpruefung-inhalt";
  const ansicht = document.getElementById("ansicht");
  let nutzer; // Kennung des angezeigten Kontos, null = abgemeldet, undefined = noch nicht geklärt

  function ladeKopie() {
    try { return JSON.parse(localStorage.getItem(INHALT)); } catch (fehler) { return null; }
  }

  function raeumeGeraet() {
    Lernstand.vergiss();
    try {
      localStorage.removeItem(INHALT);
      localStorage.removeItem("transferpruefung-runde");
    } catch (fehler) { /* Ohne Speicher gibt es nichts zu löschen. */ }
  }

  // Holt Karten und Themen des angemeldeten Kontos. Fremde Zeilen gibt die Datenbank nicht heraus.
  async function holeInhalt() {
    const { data, error } = await datenbank.from("tp_inhalt").select("art,id,daten").order("platz").order("id");
    if (error) throw error;
    return data;
  }

  function setzeEin(zeilen) {
    const von = function (art) { return zeilen.filter(function (z) { return z.art === art; }).map(function (z) { return z.daten; }); };
    window.PRUEFUNG = von("pruefung")[0];
    window.TEILE = von("teil");
    window.THEMEN = von("thema");
    window.FRAGEN = von("karte");
    window.ZETTEL = {};
    window.THEMEN.forEach(function (thema) { window.ZETTEL[thema.id] = thema.zettel; });
    window.PROGNOSE = {};
    window.FRAGEN.forEach(function (karte) { if (karte.prognose) window.PROGNOSE[karte.id] = karte.prognose; });
  }

  function ablageFuer(kennung) {
    return {
      lies: async function () {
        const { data, error } = await datenbank.from("tp_lernstand").select("stand,fassung").eq("user_id", kennung).maybeSingle();
        if (error) throw error;
        return data;
      },
      // Gespeichert wird nur, wenn die Fassung noch dieselbe ist wie beim Lesen.
      schreibe: async function (stand, fassung) {
        const zeile = { stand: stand, fassung: fassung + 1, aktualisiert: new Date().toISOString() };
        if (!fassung) {
          const { error } = await datenbank.from("tp_lernstand").insert(Object.assign({ user_id: kennung }, zeile));
          // 23505 heißt: Das andere Gerät hat den ersten Eintrag gerade schon angelegt.
          if (error && error.code !== "23505") throw error;
          return !error;
        }
        const { data, error } = await datenbank.from("tp_lernstand").update(zeile).eq("user_id", kennung).eq("fassung", fassung).select("fassung");
        if (error) throw error;
        return data.length === 1;
      }
    };
  }

  function hinweis(text, knopf, klick) {
    const absatz = document.createElement("p");
    const taste = document.createElement("button");
    const kasten = document.createElement("div");
    absatz.textContent = text;
    taste.type = "button";
    taste.textContent = knopf;
    taste.addEventListener("click", klick);
    kasten.className = "anmeldung";
    kasten.append(absatz, taste);
    ansicht.replaceChildren(kasten);
  }

  async function zeigeApp(kennung) {
    const kopie = ladeKopie();
    // Auf diesem Gerät war vorher ein anderes Konto angemeldet: dessen Daten entfernen.
    if (kopie && kopie.nutzer !== kennung) raeumeGeraet();
    const vorhanden = kopie && kopie.nutzer === kennung ? kopie.zeilen : null;
    // Mit der Kopie startet die App sofort. Neue Karten werden nebenbei geholt und gelten ab dem nächsten Öffnen.
    if (vorhanden) starte(vorhanden, kennung);
    try {
      const zeilen = await holeInhalt();
      if (nutzer !== kennung) return;
      if (!zeilen.length) return hinweis("Für dieses Konto gibt es keine Karten.", "Abmelden", abmelden);
      try { localStorage.setItem(INHALT, JSON.stringify({ nutzer: kennung, zeilen: zeilen })); } catch (fehler) { /* Ohne Kopie wird beim nächsten Mal neu geladen. */ }
      if (!vorhanden) starte(zeilen, kennung);
    } catch (fehler) {
      if (!vorhanden && nutzer === kennung) hinweis("Die Karten konnten nicht geladen werden.", "Noch einmal", function () { zeigeApp(kennung); });
    }
  }

  function starte(zeilen, kennung) {
    setzeEin(zeilen);
    document.body.classList.remove("konzentriert");
    window.starteApp();
    Lernstand.verbinde(ablageFuer(kennung));
  }

  function zeigeAnmeldung() {
    document.body.classList.add("konzentriert");
    ansicht.innerHTML =
      '<div class="anmeldung"><svg class="horizont-bild" viewBox="0 0 380 170" aria-hidden="true"><rect width="380" height="170" fill="var(--himmel)"/><circle cx="270" cy="88" r="40" fill="var(--sonne)"/>' +
      '<path d="M0 104q48-14 95 0t95 0 95 0 95 0V170H0Z" fill="var(--meer)"/><path d="M0 132q48 12 95 0t95 0 95 0 95 0V170H0Z" fill="var(--tiefe)"/></svg>' +
      '<h1>Transferprüfung</h1><form>' +
      '<label for="email">E-Mail<input id="email" name="email" type="email" autocomplete="username" required enterkeyhint="next"></label>' +
      '<label for="current-password">Passwort<input id="current-password" name="password" type="password" autocomplete="current-password" required enterkeyhint="go"></label>' +
      '<button class="haupt">Anmelden</button><p role="status"></p></form></div>';
    const formular = ansicht.querySelector("form");
    const meldung = ansicht.querySelector("[role=status]");
    const knopf = ansicht.querySelector("button");
    formular.addEventListener("submit", async function (ereignis) {
      ereignis.preventDefault();
      knopf.disabled = true;
      meldung.textContent = "";
      const { error } = await datenbank.auth.signInWithPassword({ email: formular.email.value.trim(), password: formular.password.value });
      knopf.disabled = false;
      if (!error) return;
      meldung.textContent = error.status === 429 ? "Zu viele Versuche. Bitte später noch einmal."
        : error.status === 400 ? "E-Mail oder Passwort stimmt nicht." : "Keine Verbindung. Bitte noch einmal versuchen.";
    });
  }

  async function abmelden() {
    // Erst sichern, dann abmelden, sonst ginge die letzte Bewertung verloren.
    await Lernstand.gleicheAb();
    await datenbank.auth.signOut({ scope: "local" });
  }
  window.Konto = { abmelden: abmelden };

  // Supabase meldet jede Änderung der Anmeldung, auch gleich beim Öffnen der Seite.
  // setTimeout ist nötig, weil in dieser Meldung selbst keine Datenbankabfrage laufen darf.
  datenbank.auth.onAuthStateChange(function (ereignis, sitzung) {
    setTimeout(function () {
      const kennung = sitzung ? sitzung.user.id : null;
      if (kennung === nutzer) return;
      const vorher = nutzer;
      nutzer = kennung;
      if (kennung) return zeigeApp(kennung);
      if (ereignis === "SIGNED_OUT" || vorher) {
        raeumeGeraet();
        // Neu laden stellt sicher, dass auch keine Karten im Arbeitsspeicher der Seite bleiben.
        location.reload();
      } else zeigeAnmeldung();
    }, 0);
  });
}
