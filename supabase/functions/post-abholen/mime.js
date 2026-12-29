/* =========================================================================
   Aus einer rohen Mail lesbaren Text machen (seit 26.12.2026).

   Die Abholfunktion holt per IMAP nur den Kopf und die ersten Kilobyte des
   Mail-Körpers. Darin steckt alles, was Mails so schwer lesbar macht:
   "=?UTF-8?B?...?=" im Betreff, base64 oder quoted-printable im Körper,
   mehrteilige Mails mit Text- und HTML-Fassung, Zeichensätze wie
   ISO-8859-1. Dieses Modul macht daraus einen Betreff, einen Absender und
   ein paar hundert Zeichen Klartext für Claude.

   Bytes werden als "Binärtext" herumgereicht: ein JavaScript-String mit
   einem Zeichen je Byte (0-255). So passen Längenangaben aus IMAP genau,
   und erst ganz am Ende wird mit dem richtigen Zeichensatz dekodiert.

   Läuft in Deno (Supabase) und in Node (Tests) - hängt sich deshalb an
   globalThis wie gruppen.js.
   ========================================================================= */

(function (wurzel) {
  "use strict";

  function bytesAus(binaer) {
    const bytes = new Uint8Array(binaer.length);
    for (let i = 0; i < binaer.length; i++) bytes[i] = binaer.charCodeAt(i) & 255;
    return bytes;
  }

  function binaerAus(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192)));
    }
    return s;
  }

  const ALIASE = { "latin1": "iso-8859-1", "ascii": "us-ascii", "utf8": "utf-8", "x-unknown": "utf-8" };

  /* Binärtext mit einem Zeichensatz in echten Text verwandeln. Unbekannte
     Zeichensätze fallen auf UTF-8 zurück, und wenn das nicht passt, auf
     Windows-1252 - das liest auch ISO-8859-1 richtig. */
  function dekodieren(binaer, zeichensatz) {
    const bytes = bytesAus(binaer);
    let name = String(zeichensatz || "utf-8").trim().toLowerCase().replace(/^"|"$/g, "");
    name = ALIASE[name] || name;
    if (name === "utf-8" || name === "us-ascii") {
      try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
      catch (fehler) { return new TextDecoder("windows-1252").decode(bytes); }
    }
    try { return new TextDecoder(name).decode(bytes); }
    catch (fehler) {
      try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
      catch (fehler2) { return new TextDecoder("windows-1252").decode(bytes); }
    }
  }

  function base64(text) {
    let sauber = String(text).replace(/[^A-Za-z0-9+/]/g, "");
    // Abgeschnittene Mails enden mitten in einem Viererblock: ein einzelnes
    // Zeichen ist wertlos, sonst mit "=" auffüllen.
    if (sauber.length % 4 === 1) sauber = sauber.slice(0, -1);
    while (sauber.length % 4) sauber += "=";
    try { return atob(sauber); } catch (fehler) { return ""; }
  }

  function quotedPrintable(text) {
    return String(text)
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }

  /* "=?UTF-8?B?SGFsbG8=?= =?UTF-8?Q?Welt?=" -> "HalloWelt" (Leerraum
     zwischen zwei kodierten Wörtern zählt nicht, RFC 2047). */
  function worteDekodieren(text) {
    return String(text || "")
      .replace(/(\?=)\s+(=\?)/g, "$1$2")
      .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, zeichensatz, art, inhalt) => {
        const roh = art.toUpperCase() === "B"
          ? base64(inhalt)
          : quotedPrintable(inhalt.replace(/_/g, " "));
        return dekodieren(roh, zeichensatz.split("*")[0]);
      });
  }

  /* Kopfzeilen -> { "subject": "...", ... }, kleingeschrieben, die erste
     gewinnt. Folgezeilen (mit Leerraum am Anfang) gehören zur Zeile davor.
     Der Kopf darf rohe UTF-8-Bytes enthalten; die werden erst hier zu Text. */
  function kopfZerlegen(binaer) {
    const text = dekodieren(binaer, "utf-8");
    const kopf = {};
    const zeilen = text.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ").split("\n");
    for (const zeile of zeilen) {
      const stelle = zeile.indexOf(":");
      if (stelle <= 0) continue;
      const name = zeile.slice(0, stelle).trim().toLowerCase();
      if (!(name in kopf)) kopf[name] = zeile.slice(stelle + 1).trim();
    }
    return kopf;
  }

  /* "text/plain; charset=\"utf-8\"" -> { typ: "text/plain", werte: { charset: "utf-8" } } */
  function inhaltsart(wert) {
    const teile = String(wert || "text/plain").split(";");
    const werte = {};
    for (const teil of teile.slice(1)) {
      const stelle = teil.indexOf("=");
      if (stelle < 0) continue;
      const name = teil.slice(0, stelle).trim().toLowerCase().replace(/\*$/, "");
      let inhalt = teil.slice(stelle + 1).trim();
      if (inhalt.startsWith("\"")) inhalt = inhalt.slice(1, inhalt.lastIndexOf("\"") > 0 ? inhalt.lastIndexOf("\"") : undefined);
      werte[name] = inhalt;
    }
    return { typ: teile[0].trim().toLowerCase() || "text/plain", werte };
  }

  const BENANNT = {
    amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", auml: "ä", ouml: "ö",
    uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", euro: "€", ndash: "–",
    mdash: "—", hellip: "…", bdquo: "„", ldquo: "“", rdquo: "”", eacute: "é", copy: "©",
  };

  function htmlZuText(html) {
    return String(html || "")
      .replace(/<(style|script|head)[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, zahl) => String.fromCodePoint(Number(zahl)))
      .replace(/&([a-z]+);/gi, (ganz, name) => (name in BENANNT ? BENANNT[name] : ganz));
  }

  function teilDekodieren(kopf, koerper) {
    const art = inhaltsart(kopf["content-type"]);
    const kodierung = String(kopf["content-transfer-encoding"] || "").trim().toLowerCase();
    const roh = kodierung === "base64" ? base64(koerper)
      : kodierung === "quoted-printable" ? quotedPrintable(koerper)
      : koerper;
    const text = dekodieren(roh, art.werte.charset);
    return art.typ === "text/html" ? htmlZuText(text) : text;
  }

  /* Bevorzugt text/plain, sonst text/html. Anhänge und Bilder werden
     übersprungen. Liefert "" wenn nichts Lesbares dabei ist. */
  function textAus(kopf, koerper, tiefe) {
    tiefe = tiefe || 0;
    const art = inhaltsart(kopf["content-type"]);
    if (art.typ.startsWith("multipart/")) {
      const grenze = art.werte.boundary;
      if (!grenze || tiefe > 4) return "";
      const stuecke = String(koerper).split("--" + grenze).slice(1);
      let html = "";
      for (const stueck of stuecke) {
        if (stueck.startsWith("--")) break;          // Schlussgrenze
        const inhalt = stueck.replace(/^\r?\n/, "");
        const trenner = inhalt.search(/\r?\n\r?\n/);
        const teilKopf = kopfZerlegen(trenner < 0 ? inhalt : inhalt.slice(0, trenner));
        const teilKoerper = trenner < 0 ? "" : inhalt.slice(trenner).replace(/^\r?\n\r?\n/, "");
        if (/attachment/i.test(teilKopf["content-disposition"] || "")) continue;
        const teilArt = inhaltsart(teilKopf["content-type"]).typ;
        if (teilArt.startsWith("multipart/")) {
          const innen = textAus(teilKopf, teilKoerper, tiefe + 1);
          if (innen) return innen;
        } else if (teilArt === "text/plain") {
          const text = teilDekodieren(teilKopf, teilKoerper);
          if (text.trim()) return text;
        } else if (teilArt === "text/html" && !html) {
          html = teilDekodieren(teilKopf, teilKoerper);
        }
      }
      return html;
    }
    if (art.typ === "text/plain" || art.typ === "text/html") return teilDekodieren(kopf, koerper);
    return "";
  }

  /* Dateiname eines Anhangs, auch in der Form filename*=UTF-8''M%C3%BCller.pdf */
  function dateiname(teilKopf) {
    const ablage = inhaltsart(teilKopf["content-disposition"] || "").werte;
    const name = ablage.filename || inhaltsart(teilKopf["content-type"]).werte.name || "";
    const erweitert = name.match(/^([\w-]+)'[^']*'(.+)$/);
    if (erweitert) {
      return dekodieren(erweitert[2].replace(/%([0-9A-Fa-f]{2})/g,
        (_, hex) => String.fromCharCode(parseInt(hex, 16))), erweitert[1]);
    }
    return worteDekodieren(name);
  }

  const BILD_HOECHSTENS = 400000;      // je eingebettetes Bild (base64-Zeichen)

  /* Geht alle Teile durch und sammelt Text, HTML, eingebettete Bilder und
     die Namen der Anhänge. Anders als textAus() wird nichts ausgewählt. */
  function sammeln(kopf, koerper, tiefe, topf) {
    const art = inhaltsart(kopf["content-type"]);
    const anhang = /^\s*attachment/i.test(kopf["content-disposition"] || "");
    if (art.typ.startsWith("multipart/")) {
      const grenze = art.werte.boundary;
      if (!grenze || tiefe > 6) return;
      for (const stueck of ("\r\n" + koerper).split("\n--" + grenze).slice(1)) {
        if (stueck.startsWith("--")) break;
        const inhalt = stueck.replace(/^[ \t]*\r?\n/, "");
        // Ein Teil ohne eigene Kopfzeilen beginnt gleich mit der Leerzeile.
        const ohneKopf = /^\r?\n/.test(inhalt);
        const trenner = ohneKopf ? 0 : inhalt.search(/\r?\n\r?\n/);
        const teilKopf = ohneKopf ? {} : kopfZerlegen(trenner < 0 ? inhalt : inhalt.slice(0, trenner));
        const teilKoerper = ohneKopf ? inhalt.replace(/^\r?\n/, "")
          : trenner < 0 ? "" : inhalt.slice(trenner).replace(/^\r?\n\r?\n/, "");
        sammeln(teilKopf, teilKoerper.replace(/\r$/, ""), tiefe + 1, topf);
      }
      return;
    }
    if (!anhang && art.typ === "text/plain") {
      const text = teilDekodieren(kopf, koerper);
      if (text.trim()) topf.text.push(text);
      return;
    }
    if (!anhang && art.typ === "text/html") {
      const kodierung = String(kopf["content-transfer-encoding"] || "").trim().toLowerCase();
      const roh = kodierung === "base64" ? base64(koerper)
        : kodierung === "quoted-printable" ? quotedPrintable(koerper) : koerper;
      topf.html.push(dekodieren(roh, art.werte.charset));
      return;
    }
    const name = dateiname(kopf);
    const cid = String(kopf["content-id"] || "").replace(/^\s*<|>\s*$/g, "");
    const daten = koerper.replace(/\s+/g, "");
    if (cid && /^image\/(png|jpe?g|gif|webp)$/.test(art.typ) && daten.length <= BILD_HOECHSTENS
        && /^base64$/i.test(String(kopf["content-transfer-encoding"] || "").trim())
        && /^[A-Za-z0-9+/]+=*$/.test(daten)) {
      topf.bilder.push({ cid, name, quelle: "data:" + art.typ + ";base64," + daten });
      return;
    }
    topf.anhaenge.push(name || (art.typ === "message/rfc822" ? "Weitergeleitete Mail"
      : art.typ === "text/calendar" ? "Termineinladung" : "Anhang ohne Namen"));
  }

  /* Eine ganze rohe Mail für die Ansicht in der App: Kopfangaben, Text,
     HTML (unverändert - unschädlich macht es die App beim Anzeigen) und
     die Namen der Anhänge. */
  function mailInhalt(binaer) {
    const trenner = binaer.search(/\r?\n\r?\n/);
    const kopf = kopfZerlegen(trenner < 0 ? binaer : binaer.slice(0, trenner));
    const koerper = trenner < 0 ? "" : binaer.slice(trenner).replace(/^\r?\n\r?\n/, "");
    const topf = { text: [], html: [], bilder: [], anhaenge: [] };
    sammeln(kopf, koerper, 0, topf);

    let html = topf.html.join("\n<hr>\n");
    for (const bild of topf.bilder) {
      const vorher = html;
      for (const form of new Set([bild.cid, encodeURIComponent(bild.cid)])) {
        html = html.split("cid:" + form).join(bild.quelle);
      }
      // Im HTML nicht verwendet? Dann ist es ein gewöhnlicher Anhang.
      if (html === vorher) topf.anhaenge.push(bild.name || "Bild");
    }
    const text = topf.text.length ? topf.text.join("\n\n") : htmlZuText(topf.html.join("\n"))
      .replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n");
    const von = absender(kopf.from || "");
    return {
      von: von.name, adresse: von.adresse,
      an: knapp(worteDekodieren(kopf.to || ""), 300),
      kopie: knapp(worteDekodieren(kopf.cc || ""), 300),
      betreff: knapp(worteDekodieren(kopf.subject || ""), 300),
      text: text.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim(),
      html,
      anhaenge: topf.anhaenge.map(n => knapp(n, 150)),
    };
  }

  /* "\"Müller, Anna\" <anna@example.org>" -> { name: "Müller, Anna", adresse: "anna@example.org" } */
  function absender(wert) {
    const text = worteDekodieren(wert);
    const winkel = text.match(/<([^>]*)>/);
    const adresse = (winkel ? winkel[1] : text).trim();
    let name = winkel ? text.slice(0, winkel.index).trim() : "";
    name = name.replace(/^"|"$/g, "").replace(/\\"/g, "\"").trim();
    return { name: name || adresse, adresse };
  }

  function knapp(text, laenge) {
    return String(text || "").replace(/\s+/g, " ").trim().slice(0, laenge);
  }

  wurzel.PostMime = {
    bytesAus, binaerAus, dekodieren, worteDekodieren, kopfZerlegen, inhaltsart,
    htmlZuText, textAus, mailInhalt, absender, knapp, base64, quotedPrintable,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
