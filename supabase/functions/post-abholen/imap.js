/* =========================================================================
   Ein sehr kleiner IMAP-Leser (seit 26.12.2026).

   Kann genau das, was die Abholfunktion braucht, und nicht mehr:
   anmelden, den Posteingang NUR LESEND öffnen (EXAMINE), neue Mails nach
   UID suchen, von jeder den Kopf und die ersten Kilobyte holen (BODY.PEEK,
   setzt kein "gelesen"), abmelden. Er verschiebt, löscht und markiert
   nichts - das Postfach sieht hinterher aus wie vorher.

   Die Verbindung selbst kommt von außen als "Kanal" mit lesen(),
   schreiben(bytes) und schliessen(). In Supabase ist das eine TLS-Leitung
   von Deno.connectTls, in den Tests ein Node-Socket zu einem
   Spielzeug-Server (tests/test_post_imap.js).

   Wichtig beim Suchen: "UID SEARCH UID 500:*" liefert IMMER mindestens die
   letzte Mail, auch wenn deren UID kleiner als 500 ist (RFC 3501, "*"
   steht für die größte vorhandene UID). Deshalb wird danach noch einmal
   gefiltert - wie in postfach.py.
   ========================================================================= */

(function (wurzel) {
  "use strict";

  const ZEILENENDE = "\r\n";
  const MONATE = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  /* Welche Kopfzeilen geholt werden. Mehr braucht weder Claude noch die App. */
  const KOPFFELDER = "FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE CONTENT-TRANSFER-ENCODING "
    + "AUTO-SUBMITTED PRECEDENCE LIST-UNSUBSCRIBE";
  const KOERPER_BYTES = 6000;

  class ImapFehler extends Error {
    constructor(nachricht, art) {
      super(nachricht);
      this.art = art || "imap";       // "anmeldung" | "verbindung" | "imap"
    }
  }

  function binaer(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192)));
    }
    return s;
  }

  function bytesAus(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 255;
    return bytes;
  }

  function utf8Binaer(text) {
    return binaer(new TextEncoder().encode(text));
  }

  function mitFrist(versprechen, ms, was) {
    let uhr;
    const frist = new Promise((_, nein) => {
      uhr = setTimeout(() => nein(new ImapFehler(was + " (Zeitüberschreitung)", "verbindung")), ms);
    });
    return Promise.race([versprechen, frist]).finally(() => clearTimeout(uhr));
  }

  class Leitung {
    constructor(kanal, fristMs) {
      this.kanal = kanal;
      this.frist = fristMs || 30000;
      this.puffer = "";
      this.nummer = 0;
    }

    async mehr() {
      const stueck = await mitFrist(this.kanal.lesen(), this.frist, "Server antwortet nicht");
      if (!stueck || !stueck.length) throw new ImapFehler("Server hat die Verbindung beendet", "verbindung");
      this.puffer += binaer(stueck);
    }

    async zeile() {
      let stelle;
      while ((stelle = this.puffer.indexOf(ZEILENENDE)) < 0) await this.mehr();
      const zeile = this.puffer.slice(0, stelle);
      this.puffer = this.puffer.slice(stelle + 2);
      return zeile;
    }

    async bytes(anzahl) {
      while (this.puffer.length < anzahl) await this.mehr();
      const stueck = this.puffer.slice(0, anzahl);
      this.puffer = this.puffer.slice(anzahl);
      return stueck;
    }

    /* Eine Antwort samt eingebetteter Literale "{123}\r\n<123 Bytes>".
       Ergebnis: Liste aus Textstücken und { literal: "..." }. */
    async antwort() {
      const teile = [];
      for (;;) {
        const zeile = await this.zeile();
        const literal = zeile.match(/\{(\d+)\+?\}$/);
        if (!literal) { teile.push(zeile); return teile; }
        teile.push(zeile.slice(0, zeile.length - literal[0].length));
        teile.push({ literal: await this.bytes(Number(literal[1])) });
      }
    }

    async befehl(text) {
      const marke = "A" + (++this.nummer);
      await this.kanal.schreiben(bytesAus(marke + " " + text + ZEILENENDE));
      const unmarkiert = [];
      for (;;) {
        const teile = await this.antwort();
        const erste = typeof teile[0] === "string" ? teile[0] : "";
        if (erste.startsWith(marke + " ")) {
          const rest = erste.slice(marke.length + 1);
          const status = rest.split(" ")[0].toUpperCase();
          return { status, text: rest.slice(status.length).trim(), unmarkiert };
        }
        unmarkiert.push(teile);
      }
    }
  }

  /* Klammerausdrücke einer FETCH-Antwort in verschachtelte Listen zerlegen.
     "BODY[HEADER.FIELDS (FROM)]" bleibt dabei ein einziges Wort. */
  function zerlegen(teile) {
    const oben = [];
    const stapel = [oben];
    for (const teil of teile) {
      if (typeof teil !== "string") { stapel[stapel.length - 1].push(teil.literal); continue; }
      const s = teil;
      let i = 0;
      while (i < s.length) {
        const zeichen = s[i];
        if (zeichen === " ") { i++; continue; }
        if (zeichen === "(") { const neu = []; stapel[stapel.length - 1].push(neu); stapel.push(neu); i++; continue; }
        if (zeichen === ")") { if (stapel.length > 1) stapel.pop(); i++; continue; }
        if (zeichen === "\"") {
          let j = i + 1;
          let wert = "";
          while (j < s.length && s[j] !== "\"") {
            if (s[j] === "\\" && j + 1 < s.length) j++;
            wert += s[j];
            j++;
          }
          stapel[stapel.length - 1].push(wert);
          i = j + 1;
          continue;
        }
        let j = i;
        while (j < s.length && s[j] !== " " && s[j] !== "(" && s[j] !== ")") {
          if (s[j] === "[") { const zu = s.indexOf("]", j); j = zu < 0 ? s.length : zu + 1; continue; }
          if (s[j] === "<") { const zu = s.indexOf(">", j); j = zu < 0 ? s.length : zu + 1; continue; }
          j++;
        }
        const wort = s.slice(i, j);
        stapel[stapel.length - 1].push(wort === "NIL" ? null : wort);
        i = j;
      }
    }
    return oben;
  }

  function faehigkeiten(text) {
    const treffer = String(text || "").match(/\[CAPABILITY ([^\]]*)\]/i);
    return treffer ? treffer[1].toUpperCase().split(/\s+/) : null;
  }

  function zitieren(text) {
    return "\"" + String(text).replace(/\\/g, "\\\\").replace(/"/g, "\\\"") + "\"";
  }

  function suchdatum(datum) {
    return datum.getUTCDate() + "-" + MONATE[datum.getUTCMonth()] + "-" + datum.getUTCFullYear();
  }

  /* "26-Dec-2026 09:41:07 +0100" -> ISO */
  function internesDatum(text) {
    const t = String(text || "").match(/(\d{1,2})-(\w{3})-(\d{4}) (\d\d):(\d\d):(\d\d) ([+-])(\d\d)(\d\d)/);
    if (!t) return null;
    const monat = MONATE.indexOf(t[2]);
    if (monat < 0) return null;
    const versatz = (t[7] === "-" ? -1 : 1) * (Number(t[8]) * 60 + Number(t[9]));
    const ms = Date.UTC(Number(t[3]), monat, Number(t[1]), Number(t[4]), Number(t[5]), Number(t[6])) - versatz * 60000;
    return new Date(ms).toISOString();
  }

  async function anmelden(leitung, benutzer, passwort, faehig) {
    let antwort;
    if (faehig.includes("AUTH=PLAIN") && faehig.includes("SASL-IR")) {
      // Ein einzeiliger Befehl, und Umlaute im Passwort sind kein Problem.
      const sasl = btoa("\u0000" + utf8Binaer(benutzer) + "\u0000" + utf8Binaer(passwort));
      antwort = await leitung.befehl("AUTHENTICATE PLAIN " + sasl);
    } else {
      if (/[^\x20-\x7e]/.test(benutzer + passwort)) {
        throw new ImapFehler("Server kann keine Sonderzeichen im Passwort", "anmeldung");
      }
      antwort = await leitung.befehl("LOGIN " + zitieren(benutzer) + " " + zitieren(passwort));
    }
    if (antwort.status !== "OK") {
      throw new ImapFehler("Anmeldung abgelehnt: " + antwort.text.slice(0, 120), "anmeldung");
    }
    return antwort;
  }

  /* Anmelden und den Posteingang nur lesend öffnen. */
  async function oeffnen(leitung, wahl) {
    const gruss = (await leitung.antwort())[0] || "";
    if (!/^\* (OK|PREAUTH)/i.test(gruss)) throw new ImapFehler("Server lehnt ab: " + gruss.slice(0, 120), "verbindung");

    let faehig = faehigkeiten(gruss);
    if (!faehig) {
      const antwort = await leitung.befehl("CAPABILITY");
      faehig = [];
      for (const teile of antwort.unmarkiert) {
        const zeile = typeof teile[0] === "string" ? teile[0] : "";
        if (/^\* CAPABILITY /i.test(zeile)) faehig = zeile.slice(13).toUpperCase().split(/\s+/);
      }
    }

    if (!/^\* PREAUTH/i.test(gruss)) {
      const antwort = await anmelden(leitung, wahl.benutzer, wahl.passwort, faehig);
      // Nach der Anmeldung kennt der Server oft mehr (Gmail: X-GM-EXT-1).
      faehig = faehigkeiten(antwort.text) || faehig;
      if (!faehig.includes("X-GM-EXT-1") && /gmail|google/i.test(wahl.server || "")) {
        const neu = await leitung.befehl("CAPABILITY");
        for (const teile of neu.unmarkiert) {
          const zeile = typeof teile[0] === "string" ? teile[0] : "";
          if (/^\* CAPABILITY /i.test(zeile)) faehig = zeile.slice(13).toUpperCase().split(/\s+/);
        }
      }
    }
    const gmail = faehig.includes("X-GM-EXT-1");

    // EXAMINE statt SELECT: nur lesen, nichts verändert sich.
    const offen = await leitung.befehl("EXAMINE INBOX");
    if (offen.status !== "OK") throw new ImapFehler("Posteingang nicht lesbar: " + offen.text.slice(0, 120));
    let uidValiditaet = null;
    let uidNext = null;
    for (const teile of offen.unmarkiert) {
      const zeile = typeof teile[0] === "string" ? teile[0] : "";
      const v = zeile.match(/\[UIDVALIDITY (\d+)\]/i);
      const n = zeile.match(/\[UIDNEXT (\d+)\]/i);
      if (v) uidValiditaet = Number(v[1]);
      if (n) uidNext = Number(n[1]);
    }
    return { gmail, uidValiditaet, uidNext };
  }

  /* Holt neue Mails aus dem Posteingang.

     stand:  { uidValiditaet, letzteUid } vom letzten Lauf, oder leer
     wahl:   { benutzer, passwort, hoechstens, seitTagen, jetzt }

     Ohne Stand (oder wenn der Server seine UIDs neu vergeben hat) ist es
     ein "Erstlauf": dann kommen die neuesten Mails der letzten Tage, und
     alles Ältere wird übersprungen. Sonst die ältesten noch nicht
     gesehenen zuerst - was nicht mehr passt, kommt beim nächsten Lauf. */
  async function abholen(kanal, stand, wahl) {
    const leitung = new Leitung(kanal, wahl.fristMs);
    const hoechstens = wahl.hoechstens || 15;
    try {
      const { gmail, uidValiditaet, uidNext } = await oeffnen(leitung, wahl);

      const erstlauf = !stand || stand.letzteUid == null || stand.uidValiditaet == null
        || Number(stand.uidValiditaet) !== uidValiditaet;
      const letzte = erstlauf ? 0 : Number(stand.letzteUid);

      const jetzt = wahl.jetzt ? new Date(wahl.jetzt) : new Date();
      const suche = erstlauf
        ? "UID SEARCH SINCE " + suchdatum(new Date(jetzt.getTime() - (wahl.seitTagen || 3) * 86400000))
        : "UID SEARCH UID " + (letzte + 1) + ":*";
      const gefunden = await leitung.befehl(suche);
      if (gefunden.status !== "OK") throw new ImapFehler("Suche abgelehnt: " + gefunden.text.slice(0, 120));
      let uids = [];
      for (const teile of gefunden.unmarkiert) {
        const zeile = typeof teile[0] === "string" ? teile[0] : "";
        if (/^\* SEARCH/i.test(zeile)) {
          uids = uids.concat(zeile.slice(8).trim().split(/\s+/).filter(Boolean).map(Number));
        }
      }
      uids = [...new Set(uids)].filter(u => Number.isFinite(u) && u > letzte).sort((a, b) => a - b);

      const auswahl = erstlauf ? uids.slice(-hoechstens) : uids.slice(0, hoechstens);
      const mehrDa = !erstlauf && uids.length > hoechstens;

      const mails = [];
      if (auswahl.length) {
        const felder = "UID INTERNALDATE BODY.PEEK[HEADER.FIELDS (" + KOPFFELDER + ")] BODY.PEEK[TEXT]<0."
          + KOERPER_BYTES + ">" + (gmail ? " X-GM-THRID X-GM-MSGID" : "");
        const geholt = await leitung.befehl("UID FETCH " + auswahl.join(",") + " (" + felder + ")");
        if (geholt.status !== "OK") throw new ImapFehler("Abruf abgelehnt: " + geholt.text.slice(0, 120));
        for (const teile of geholt.unmarkiert) {
          const baum = zerlegen(teile);
          if (baum[0] !== "*" || String(baum[2]).toUpperCase() !== "FETCH" || !Array.isArray(baum[3])) continue;
          const daten = {};
          const liste = baum[3];
          for (let i = 0; i + 1 < liste.length; i += 2) {
            const name = String(liste[i]).toUpperCase();
            const wert = liste[i + 1];
            if (name === "UID") daten.uid = Number(wert);
            else if (name === "INTERNALDATE") daten.datum = internesDatum(wert);
            else if (name.startsWith("BODY[HEADER")) daten.kopf = wert || "";
            else if (name.startsWith("BODY[TEXT]")) daten.koerper = wert || "";
            else if (name === "X-GM-THRID") daten.gmFaden = String(wert);
            else if (name === "X-GM-MSGID") daten.gmNachricht = String(wert);
          }
          if (daten.uid && daten.uid > letzte) mails.push(daten);
        }
        mails.sort((a, b) => a.uid - b.uid);
      }

      let neueLetzteUid = letzte;
      if (erstlauf) {
        neueLetzteUid = Math.max(uidNext ? uidNext - 1 : 0, ...uids, 0);
      } else if (auswahl.length) {
        neueLetzteUid = auswahl[auswahl.length - 1];
      }

      try { await leitung.befehl("LOGOUT"); } catch (fehler) { /* egal, wir sind fertig */ }
      return { erstlauf, uidValiditaet, neueLetzteUid, mehrDa, gmail, mails };
    } finally {
      try { kanal.schliessen(); } catch (fehler) { /* schon zu */ }
    }
  }

  /* Holt EINE Mail ganz (für die Ansicht in der App), ebenfalls nur lesend.

     wahl: { benutzer, passwort, server, uid, uidValiditaet, hoechstensBytes }

     Ergebnis: { roh, groesse, gekuerzt } oder null, wenn es sie im
     Posteingang nicht mehr gibt (gelöscht, archiviert, verschoben) oder der
     Server seine UIDs neu vergeben hat - dann wäre unter derselben Nummer
     eine fremde Mail. Bei sehr großen Mails kommt nur der Anfang; der Text
     steht vor den Anhängen. */
  async function eineMail(kanal, wahl) {
    const leitung = new Leitung(kanal, wahl.fristMs);
    const grenze = wahl.hoechstensBytes || 2000000;
    try {
      const { uidValiditaet } = await oeffnen(leitung, wahl);
      let ergebnis = null;
      if (uidValiditaet === Number(wahl.uidValiditaet)) {
        const geholt = await leitung.befehl("UID FETCH " + Number(wahl.uid)
          + " (UID RFC822.SIZE BODY.PEEK[]<0." + grenze + ">)");
        if (geholt.status !== "OK") throw new ImapFehler("Abruf abgelehnt: " + geholt.text.slice(0, 120));
        for (const teile of geholt.unmarkiert) {
          const baum = zerlegen(teile);
          if (baum[0] !== "*" || String(baum[2]).toUpperCase() !== "FETCH" || !Array.isArray(baum[3])) continue;
          const daten = {};
          for (let i = 0; i + 1 < baum[3].length; i += 2) {
            const name = String(baum[3][i]).toUpperCase();
            if (name === "UID") daten.uid = Number(baum[3][i + 1]);
            else if (name === "RFC822.SIZE") daten.groesse = Number(baum[3][i + 1]);
            else if (name.startsWith("BODY[]")) daten.roh = baum[3][i + 1] || "";
          }
          if (daten.uid === Number(wahl.uid) && daten.roh) {
            ergebnis = { roh: daten.roh, groesse: daten.groesse || daten.roh.length,
                         gekuerzt: (daten.groesse || 0) > daten.roh.length };
          }
        }
      }
      try { await leitung.befehl("LOGOUT"); } catch (fehler) { /* egal, wir sind fertig */ }
      return ergebnis;
    } finally {
      try { kanal.schliessen(); } catch (fehler) { /* schon zu */ }
    }
  }

  wurzel.PostImap = { abholen, eineMail, zerlegen, internesDatum, suchdatum, ImapFehler, Leitung };
})(typeof globalThis !== "undefined" ? globalThis : this);
