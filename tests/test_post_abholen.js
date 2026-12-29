/* =========================================================================
   Prüft die Bausteine der Funktion post-abholen ohne echtes Postfach:

   1. mime.js   - Betreff, Absender und Text aus rohen Mails
   2. imap.js   - gegen einen Spielzeug-IMAP-Server hier im Test:
                  nur lesend (EXAMINE, BODY.PEEK), richtiger Stand, die
                  "n:*"-Falle, abgelehnte Anmeldung, Literale in Stücken
   3. logik.js  - Claudes Antwort prüfen, Regeln, wer gemeldet wird

   Aufruf:  node tests/test_post_abholen.js
   ========================================================================= */
"use strict";
const path = require("path");
const net = require("net");
const ORDNER = path.join(__dirname, "..", "supabase", "functions", "post-abholen");
require(path.join(ORDNER, "mime.js"));
require(path.join(ORDNER, "imap.js"));
require(path.join(ORDNER, "logik.js"));
const M = globalThis.PostMime;
const I = globalThis.PostImap;
const L = globalThis.PostLogik;

let fehler = 0;
function pruefe(name, bedingung, zusatz) {
  console.log((bedingung ? "  ok     " : "  FEHLER ") + name + (bedingung || zusatz === undefined ? "" : "  -> " + JSON.stringify(zusatz)));
  if (!bedingung) fehler++;
}

/* UTF-8-Text als Binärtext (ein Zeichen je Byte), wie er aus IMAP kommt. */
function roh(text) { return M.binaerAus(new TextEncoder().encode(text)); }

/* ------------------------------------------------------------------------ */
function mimeTests() {
  console.log("MIME");

  pruefe("Betreff base64 UTF-8",
    M.worteDekodieren("=?UTF-8?B?UHLDvGZ1bmdzZXJnZWJuaXM=?=") === "Prüfungsergebnis");
  pruefe("Betreff Q ISO-8859-1 mit Unterstrich",
    M.worteDekodieren("=?ISO-8859-1?Q?R=FCckmeldung_bis_15.01.?=") === "Rückmeldung bis 15.01.");
  pruefe("zwei kodierte Wörter hintereinander",
    M.worteDekodieren("=?UTF-8?Q?Gr=C3=BC?= =?UTF-8?Q?=C3=9Fe?= aus Berlin") === "Grüße aus Berlin");

  const von = M.absender("=?UTF-8?Q?M=C3=BCller=2C_Anna?= <anna@example.org>");
  pruefe("Absender Name dekodiert", von.name === "Müller, Anna", von);
  pruefe("Absender Adresse", von.adresse === "anna@example.org");
  pruefe("Absender ohne Namen", M.absender("noreply@hwr-berlin.de").name === "noreply@hwr-berlin.de");
  pruefe("Absender in Anführungszeichen", M.absender("\"Prüfungsamt HWR\" <pa@hwr-berlin.de>").name === "Prüfungsamt HWR");

  const kopf = M.kopfZerlegen(roh("Subject: Hallo\r\n Welt\r\nContent-Type: text/plain;\r\n charset=\"iso-8859-1\"\r\nContent-Transfer-Encoding: quoted-printable\r\n"));
  pruefe("Folgezeilen im Kopf", kopf.subject === "Hallo Welt", kopf);
  pruefe("Zeichensatz aus Inhaltsart", M.inhaltsart(kopf["content-type"]).werte.charset === "iso-8859-1");
  pruefe("quoted-printable Latin-1",
    M.textAus(kopf, "Sch=F6ne Gr=FC=DFe,=\r\n bis bald").trim() === "Schöne Grüße, bis bald");

  const mehrteilig = [
    "--abc",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from("Deine Note in Statistik: 1,7").toString("base64"),
    "--abc",
    "Content-Type: text/html; charset=utf-8",
    "",
    "<p>HTML</p>",
    "--abc--",
  ].join("\r\n");
  pruefe("multipart/alternative nimmt text/plain",
    M.textAus({ "content-type": "multipart/alternative; boundary=\"abc\"" }, mehrteilig).trim() === "Deine Note in Statistik: 1,7");

  const nurHtml = ["--x", "Content-Type: text/html; charset=utf-8", "",
    "<html><head><style>p{color:red}</style></head><body><p>Frist&nbsp;am <b>15.01.</b></p><p>Gr&uuml;&szlig;e</p></body></html>",
    "--x--"].join("\r\n");
  const htmlText = M.knapp(M.textAus({ "content-type": "multipart/alternative; boundary=x" }, roh(nurHtml)), 200);
  pruefe("nur HTML wird zu Text, ohne Stil", htmlText === "Frist am 15.01. Grüße", htmlText);

  const verschachtelt = ["--aussen", "Content-Type: multipart/alternative; boundary=innen", "",
    "--innen", "Content-Type: text/plain; charset=utf-8", "", "Innerer Text äöü", "--innen--",
    "--aussen", "Content-Type: application/pdf", "Content-Disposition: attachment; filename=a.pdf", "",
    "JVBERi0=", "--aussen--"].join("\r\n");
  pruefe("verschachtelt multipart/mixed -> alternative -> plain",
    M.textAus({ "content-type": "multipart/mixed; boundary=aussen" }, roh(verschachtelt)).trim() === "Innerer Text äöü");

  const abgeschnitten = Buffer.from("Ein ziemlich langer Text über die Klausur").toString("base64").slice(0, 30);
  pruefe("abgeschnittenes base64 bricht nicht",
    M.textAus({ "content-type": "text/plain", "content-transfer-encoding": "base64" }, abgeschnitten).startsWith("Ein ziemlich lang"));
  pruefe("kaputtes UTF-8 fällt auf Windows-1252 zurück", M.dekodieren("Gr\xfc\xdfe", "utf-8") === "Grüße");
  pruefe("unbekannter Zeichensatz bricht nicht", M.dekodieren("abc", "x-erfunden") === "abc");
}

function mailInhaltTests() {
  console.log("Ganze Mail zerlegen");
  const b64 = t => Buffer.from(t).toString("base64");
  const mail = M.mailInhalt(roh([
    "From: =?UTF-8?Q?M=C3=BCller=2C_Anna?= <anna@example.org>", "To: friedrich@example.org",
    "Subject: =?UTF-8?Q?Gr=C3=BC=C3=9Fe?=", "Content-Type: multipart/mixed; boundary=\"aussen\"", "",
    "Vorspann, den niemand sehen soll", "--aussen", "Content-Type: multipart/alternative; boundary=aussen2", "",
    "--aussen2", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64("Hallo Welt, schöne Grüße"),
    "--aussen2", "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: quoted-printable", "",
    "<p>Sch=C3=B6n</p><img src=3D\"cid:logo@x\">", "--aussen2--",
    "--aussen", "Content-Type: image/png; name=logo.png", "Content-Transfer-Encoding: base64", "Content-ID: <logo@x>", "", "iVBORw0KGgo=",
    "--aussen", "Content-Type: application/pdf", "Content-Disposition: attachment; filename*=UTF-8''Pr%C3%BCfung.pdf",
    "Content-Transfer-Encoding: base64", "", b64("geheimer Anhang"), "--aussen--", ""].join("\r\n")));
  pruefe("Text dekodiert", mail.text === "Hallo Welt, schöne Grüße", mail.text);
  pruefe("HTML dekodiert, Bild eingebettet", mail.html === "<p>Schön</p><img src=\"data:image/png;base64,iVBORw0KGgo=\">", mail.html);
  pruefe("nur das PDF ist ein Anhang", mail.anhaenge.join() === "Prüfung.pdf", mail.anhaenge);
  pruefe("Absender und Betreff", mail.von === "Müller, Anna" && mail.adresse === "anna@example.org" && mail.betreff === "Grüße");
  const nurHtml = M.mailInhalt(roh("Subject: x\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<style>p{}</style><p>Eins</p><p>Zwei &amp; drei</p>"));
  pruefe("nur HTML: Textfassung daraus", nurHtml.text === "Eins\nZwei & drei", nurHtml.text);
  pruefe("ohne Inhaltsart ist es Text", M.mailInhalt("Subject: x\r\n\r\nHallo").text === "Hallo");
  pruefe("abgeschnittene Mail geht nicht kaputt", M.mailInhalt("Content-Type: multipart/mixed; boundary=a\r\n\r\n--a\r\nContent-Type: text/plain\r\n\r\nAnfang").text === "Anfang");
}

/* ------------------------------------------------------------------------ */
/* Ein Spielzeug-IMAP-Server. Merkt sich jeden Befehl, damit der Test sieht,
   dass nichts verändert wird. */

function spielServer(art, mails, wahl) {
  wahl = wahl || {};
  const befehle = [];
  const annehmen = sock => {
    let puffer = "";
    const senden = text => {
      // In kleinen Stücken, damit der Leser Literale über Paketgrenzen zusammensetzen muss.
      const bytes = Buffer.from(text, "latin1");
      for (let i = 0; i < bytes.length; i += 37) sock.write(bytes.subarray(i, i + 37));
    };
    const gmail = art === "gmail";
    const gross = gmail ? "IMAP4rev1 UNSELECT IDLE NAMESPACE X-GM-EXT-1 SASL-IR AUTH=PLAIN"
      : "IMAP4rev1 SASL-IR LOGIN-REFERRALS ID ENABLE IDLE LITERAL+ AUTH=PLAIN AUTH=LOGIN";
    senden(gmail ? "* OK Gimap ready for requests\r\n" : "* OK [CAPABILITY " + gross + "] Dovecot ready.\r\n");
    sock.on("data", stueck => {
      puffer += stueck.toString("latin1");
      let stelle;
      while ((stelle = puffer.indexOf("\r\n")) >= 0) {
        const zeile = puffer.slice(0, stelle);
        puffer = puffer.slice(stelle + 2);
        befehle.push(zeile);
        const [marke, ...rest] = zeile.split(" ");
        const befehl = rest.join(" ");
        if (/^CAPABILITY$/i.test(befehl)) {
          senden("* CAPABILITY " + (gmail ? gross.replace("X-GM-EXT-1 ", "") : gross) + "\r\n" + marke + " OK done\r\n");
        } else if (/^AUTHENTICATE PLAIN /i.test(befehl)) {
          const [, benutzer, passwort] = Buffer.from(befehl.slice(19), "base64").toString("utf8").split("\u0000");
          if (benutzer === "friedrich" && passwort === (wahl.passwort || "geheim")) {
            senden(marke + " OK [CAPABILITY " + gross + "] Logged in\r\n");
          } else {
            senden(marke + " NO [AUTHENTICATIONFAILED] Authentication failed.\r\n");
          }
        } else if (/^EXAMINE INBOX$/i.test(befehl)) {
          senden("* " + mails.length + " EXISTS\r\n* OK [UIDVALIDITY " + (wahl.uidValiditaet || 77) + "] UIDs valid\r\n"
            + "* OK [UIDNEXT " + (Math.max(0, ...mails.map(m => m.uid)) + 1) + "] next\r\n"
            + marke + " OK [READ-ONLY] Examine completed\r\n");
        } else if (/^UID SEARCH /i.test(befehl)) {
          let uids = mails.map(m => m.uid);
          const bereich = befehl.match(/UID (\d+):\*/);
          if (bereich) {
            uids = uids.filter(u => u >= Number(bereich[1]));
            // Die RFC-Falle: "n:*" liefert immer mindestens die letzte Mail.
            if (!uids.length && mails.length) uids = [mails[mails.length - 1].uid];
          }
          senden("* SEARCH" + uids.map(u => " " + u).join("") + "\r\n" + marke + " OK Search completed\r\n");
        } else if (/^UID FETCH /i.test(befehl)) {
          const gewollt = befehl.match(/^UID FETCH ([\d,]+) /i)[1].split(",").map(Number);
          let antwort = "";
          mails.forEach((m, i) => {
            if (!gewollt.includes(m.uid)) return;
            const ganz = befehl.match(/BODY\.PEEK\[\]<0\.(\d+)>/);
            if (ganz) {
              const alles = roh(m.kopf + m.text);
              const stueck = alles.slice(0, Number(ganz[1]));
              antwort += "* " + (i + 1) + " FETCH (UID " + m.uid + " RFC822.SIZE " + alles.length
                + " BODY[]<0> {" + stueck.length + "}\r\n" + stueck + ")\r\n";
              return;
            }
            const k = roh(m.kopf);
            const t = roh(m.text);
            antwort += "* " + (i + 1) + " FETCH (UID " + m.uid + " INTERNALDATE \"" + m.datum + "\" "
              + "BODY[HEADER.FIELDS (FROM TO CC SUBJECT DATE)] {" + k.length + "}\r\n" + k
              + " BODY[TEXT]<0> {" + t.length + "}\r\n" + t
              + (gmail ? " X-GM-THRID 1790000000000000123 X-GM-MSGID 1790000000000000456" : "") + ")\r\n";
          });
          senden(antwort + marke + " OK Fetch completed\r\n");
        } else if (/^LOGOUT$/i.test(befehl)) {
          senden("* BYE Logging out\r\n" + marke + " OK Logout completed\r\n");
          sock.end();
        } else {
          senden(marke + " BAD unbekannt\r\n");
        }
      }
    });
  };
  // Mit wahl.tls ({ key, cert }) spricht er TLS - für den Gesamtlauf mit Deno.
  const server = wahl.tls ? require("tls").createServer(wahl.tls, annehmen) : net.createServer(annehmen);
  return new Promise(ja => server.listen(0, "127.0.0.1", () => ja({ server, befehle, port: server.address().port })));
}

function knotenKanal(port) {
  return new Promise((ja, nein) => {
    const sock = net.connect(port, "127.0.0.1", () => ja({
      lesen() {
        if (stuecke.length) return Promise.resolve(stuecke.shift());
        if (zu) return Promise.resolve(null);
        return new Promise(r => { wartend = r; });
      },
      schreiben(bytes) { sock.write(Buffer.from(bytes)); return Promise.resolve(); },
      schliessen() { sock.destroy(); },
    }));
    const stuecke = [];
    let wartend = null;
    let zu = false;
    sock.on("data", d => {
      const b = new Uint8Array(d);
      if (wartend) { const w = wartend; wartend = null; w(b); } else stuecke.push(b);
    });
    sock.on("end", () => { zu = true; if (wartend) { const w = wartend; wartend = null; w(null); } });
    sock.on("error", nein);
  });
}

const MAILS = [
  { uid: 101, datum: "23-Dec-2026 08:00:00 +0100",
    kopf: "From: Moodle <noreply@moodle.hwr-berlin.de>\r\nSubject: Neue Mitteilung\r\n\r\n", text: "Kurs ändert sich" },
  { uid: 105, datum: "26-Dec-2026 09:41:07 +0100",
    kopf: "From: =?UTF-8?Q?Pr=C3=BCfungsamt?= <pa@hwr-berlin.de>\r\nSubject: =?UTF-8?B?Tm90ZW5iZWthbm50Z2FiZQ==?=\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n",
    text: "Ihre Note in Statistik wurde veröffentlicht. {7}\r\nkeine Falle" },
];

async function imapTests() {
  console.log("IMAP: Erstlauf (HWR-Art, Fähigkeiten im Gruß)");
  let s = await spielServer("hwr", MAILS);
  let r = await I.abholen(await knotenKanal(s.port), null,
    { benutzer: "friedrich", passwort: "geheim", jetzt: "2026-12-26T12:00:00Z", seitTagen: 3 });
  s.server.close();
  pruefe("Erstlauf erkannt", r.erstlauf === true);
  pruefe("UIDVALIDITY gelesen", r.uidValiditaet === 77);
  pruefe("zwei Mails geholt", r.mails.length === 2, r.mails.map(m => m.uid));
  pruefe("Stand steht auf der letzten UID", r.neueLetzteUid === 105);
  pruefe("Literal mit '{7}' im Text bleibt ganz", r.mails[1].koerper.endsWith("keine Falle"));
  pruefe("INTERNALDATE in UTC", r.mails[1].datum === "2026-12-26T08:41:07.000Z", r.mails[1].datum);
  pruefe("nur EXAMINE, nie SELECT", s.befehle.some(b => / EXAMINE INBOX$/.test(b)) && !s.befehle.some(b => / SELECT /i.test(b)));
  pruefe("nur BODY.PEEK (setzt kein 'gelesen')", s.befehle.filter(b => /FETCH/.test(b)).every(b => /BODY\.PEEK\[/.test(b) && !/BODY\[/.test(b)));
  pruefe("nichts verändert (kein STORE/COPY/MOVE/EXPUNGE)", !s.befehle.some(b => /STORE|COPY|MOVE|EXPUNGE|DELETE/i.test(b)));
  pruefe("Anmeldung per AUTHENTICATE PLAIN", s.befehle.some(b => / AUTHENTICATE PLAIN /.test(b)));
  pruefe("Passwort steht nicht im Klartext in den Befehlen", !s.befehle.some(b => b.includes("geheim")));
  pruefe("Suche seit drei Tagen", s.befehle.some(b => / UID SEARCH SINCE 23-Dec-2026$/.test(b)), s.befehle);

  const beschrieben = L.beschreiben({ ...r.mails[1], uidValiditaet: 77 },
    { schluessel: "HWR", name: "HWR", webmail: "" }, 1);
  pruefe("beschreiben: Absender", beschrieben.absender === "Prüfungsamt", beschrieben);
  pruefe("beschreiben: Betreff", beschrieben.betreff === "Notenbekanntgabe");
  pruefe("beschreiben: Kennung", beschrieben.kennung === "HWR-77-105");
  pruefe("beschreiben: Uni erkannt", beschrieben.uni === true);
  pruefe("beschreiben: ohne Webmail kein Link", beschrieben.link === "");

  console.log("IMAP: nächster Lauf ohne neue Mail (die 'n:*'-Falle)");
  s = await spielServer("hwr", MAILS);
  r = await I.abholen(await knotenKanal(s.port), { uidValiditaet: 77, letzteUid: 105 },
    { benutzer: "friedrich", passwort: "geheim" });
  s.server.close();
  pruefe("kein Erstlauf", r.erstlauf === false);
  pruefe("die alte Mail 105 kommt NICHT noch einmal", r.mails.length === 0, r.mails.map(m => m.uid));
  pruefe("Stand bleibt 105", r.neueLetzteUid === 105);
  pruefe("kein FETCH ohne neue Mails", !s.befehle.some(b => /FETCH/.test(b)));

  console.log("IMAP: viele neue Mails - älteste zuerst, Rest beim nächsten Mal");
  const viele = [];
  for (let u = 200; u < 220; u++) {
    viele.push({ uid: u, datum: "26-Dec-2026 10:00:00 +0100", kopf: "Subject: Nr " + u + "\r\n\r\n", text: "x" });
  }
  s = await spielServer("hwr", viele);
  r = await I.abholen(await knotenKanal(s.port), { uidValiditaet: 77, letzteUid: 199 },
    { benutzer: "friedrich", passwort: "geheim", hoechstens: 15 });
  s.server.close();
  pruefe("15 geholt", r.mails.length === 15);
  pruefe("die ältesten zuerst", r.mails[0].uid === 200 && r.mails[14].uid === 214);
  pruefe("mehr da", r.mehrDa === true);
  pruefe("Stand 214", r.neueLetzteUid === 214);

  console.log("IMAP: Server vergibt UIDs neu (UIDVALIDITY anders)");
  s = await spielServer("hwr", MAILS, { uidValiditaet: 99 });
  r = await I.abholen(await knotenKanal(s.port), { uidValiditaet: 77, letzteUid: 500 },
    { benutzer: "friedrich", passwort: "geheim", jetzt: "2026-12-26T12:00:00Z" });
  s.server.close();
  pruefe("gilt als Erstlauf", r.erstlauf === true && r.uidValiditaet === 99);

  console.log("IMAP: Gmail-Art (Fähigkeiten erst nach CAPABILITY, Fadennummer)");
  s = await spielServer("gmail", MAILS);
  r = await I.abholen(await knotenKanal(s.port), { uidValiditaet: 77, letzteUid: 101 },
    { benutzer: "friedrich", passwort: "geheim", server: "imap.gmail.com" });
  s.server.close();
  pruefe("eine neue Mail", r.mails.length === 1 && r.mails[0].uid === 105);
  pruefe("Gmail erkannt", r.gmail === true);
  pruefe("X-GM-THRID gefragt", s.befehle.some(b => /X-GM-THRID/.test(b)));
  const gm = L.beschreiben({ ...r.mails[0], uidValiditaet: 77 }, { schluessel: "GMAIL", name: "Gmail" }, 1);
  pruefe("Gmail-Link aus Fadennummer (hex)",
    gm.link === "https://mail.google.com/mail/u/0/#all/" + BigInt("1790000000000000123").toString(16), gm.link);

  console.log("IMAP: eine Mail ganz holen");
  const zugang = { benutzer: "friedrich", passwort: "geheim", uid: 105, uidValiditaet: 77 };
  s = await spielServer("hwr", MAILS);
  let eine = await I.eineMail(await knotenKanal(s.port), zugang);
  s.server.close();
  pruefe("Mail ist da und ungekürzt", eine && eine.gekuerzt === false, eine);
  pruefe("Text samt Umlauten", M.mailInhalt(eine.roh).text.startsWith("Ihre Note in Statistik wurde veröffentlicht. {7}"));
  pruefe("auch hier nur EXAMINE und BODY.PEEK", s.befehle.some(b => / EXAMINE INBOX$/.test(b))
    && s.befehle.filter(b => /FETCH/.test(b)).every(b => /BODY\.PEEK\[/.test(b)) && !s.befehle.some(b => /STORE|SELECT /i.test(b)));
  s = await spielServer("hwr", MAILS);
  eine = await I.eineMail(await knotenKanal(s.port), { ...zugang, hoechstensBytes: 60 });
  s.server.close();
  pruefe("große Mail: nur der Anfang, als gekürzt markiert", eine.roh.length === 60 && eine.gekuerzt === true);
  s = await spielServer("hwr", MAILS);
  eine = await I.eineMail(await knotenKanal(s.port), { ...zugang, uid: 104 });
  s.server.close();
  pruefe("gelöschte Mail: null", eine === null);
  s = await spielServer("hwr", MAILS, { uidValiditaet: 99 });
  eine = await I.eineMail(await knotenKanal(s.port), zugang);
  s.server.close();
  pruefe("UIDs neu vergeben: null und kein Abruf", eine === null && !s.befehle.some(b => /FETCH/.test(b)));

  console.log("IMAP: falsches Passwort");
  s = await spielServer("hwr", MAILS, { passwort: "richtig" });
  let ausnahme = null;
  try {
    await I.abholen(await knotenKanal(s.port), null, { benutzer: "friedrich", passwort: "falsch" });
  } catch (e) { ausnahme = e; }
  s.server.close();
  pruefe("Anmeldefehler als solcher erkannt", ausnahme && ausnahme.art === "anmeldung", ausnahme && ausnahme.message);
  pruefe("nach Ablehnung keine weiteren Befehle", !s.befehle.some(b => /EXAMINE|SEARCH|FETCH/.test(b)));

  console.log("IMAP: Umlaute im Passwort");
  s = await spielServer("hwr", MAILS, { passwort: "Grüße§1" });
  r = await I.abholen(await knotenKanal(s.port), { uidValiditaet: 77, letzteUid: 105 },
    { benutzer: "friedrich", passwort: "Grüße§1" });
  s.server.close();
  pruefe("Anmeldung mit Umlauten klappt", r.erstlauf === false);
}

/* ------------------------------------------------------------------------ */
function logikTests() {
  console.log("Logik");
  const mails = [
    { nr: 1, betreff: "Notenbekanntgabe", text: "", uni: true, automatisch: false, eingegangen: "2026-12-26T11:00:00Z", kennung: "HWR-1-1", absender: "PA", postfach: "HWR" },
    { nr: 2, betreff: "50% Rabatt", text: "Newsletter", uni: false, automatisch: true, eingegangen: "2026-12-26T11:00:00Z", kennung: "GMAIL-1-2", absender: "Shop", postfach: "Gmail" },
    { nr: 3, betreff: "Kommst du Sonntag?", text: "Sag Bescheid", uni: false, automatisch: false, eingegangen: "2026-12-26T11:00:00Z", kennung: "FAMILY-1-3", absender: "Mama", postfach: "Family" },
  ];
  const urteile = L.urteileLesen(JSON.stringify({ mails: [
    { nr: 1, gruppe: "noten", melden: true, zusammenfassung: "Note 1,7 in Statistik." },
    { nr: 2, gruppe: "unwichtig", melden: true, zusammenfassung: "Werbung." },
    { nr: 9, gruppe: "privat", melden: true, zusammenfassung: "gibt es nicht" },
  ] }), mails);
  pruefe("Note übernommen", urteile[1].gruppe === "noten" && urteile[1].melden === true);
  pruefe("Unwichtiges wird nie gemeldet, auch wenn Claude es sagt", urteile[2].melden === false);
  pruefe("fehlende Mail nach Regeln", urteile[3] && urteile[3].gruppe === "unwichtig");
  pruefe("erfundene Nummer ignoriert", !(9 in urteile));
  pruefe("kaputtes JSON -> Regeln", L.urteileLesen("{kaputt", mails)[1].gruppe === "noten");
  pruefe("uni wird nie gemeldet",
    L.urteileLesen(JSON.stringify({ mails: [{ nr: 1, gruppe: "uni", melden: true, zusammenfassung: "" }] }), mails)[1].melden === false);

  const jetzt = "2026-12-26T12:00:00Z";
  pruefe("frische Note wird gemeldet", L.melden(mails[0], urteile[1], false, jetzt) === true);
  pruefe("im Erstlauf wird nichts gemeldet", L.melden(mails[0], urteile[1], true, jetzt) === false);
  pruefe("alte Mail (7 Std.) wird nicht gemeldet",
    L.melden({ ...mails[0], eingegangen: "2026-12-26T05:00:00Z" }, urteile[1], false, jetzt) === false);
  const n = L.nachricht(mails[0], urteile[1]);
  pruefe("Benachrichtigung: Titel", n.titel === "🎓 Note: Notenbekanntgabe", n);
  pruefe("Benachrichtigung: Text mit Postfach und Satz", n.text === "PA (HWR) · Note 1,7 in Statistik.", n);

  pruefe("Regel: Frist", L.regelUrteil({ betreff: "Rückmeldung bis 15.01.", text: "", uni: true, automatisch: false }).gruppe === "fristen");
  pruefe("Regel: Newsletter mit 'Frist' bleibt unwichtig",
    L.regelUrteil({ betreff: "Nur noch kurze Frist: 20% sparen", text: "", uni: false, automatisch: true }).gruppe === "unwichtig");

  const anfrage = JSON.parse(L.anfrage(mails));
  pruefe("Anfrage an Claude enthält Text, aber keine Kennung", anfrage.mails[0].text === "" && !("kennung" in anfrage.mails[0]));
  pruefe("Schema kennt alle fünf Gruppen", L.SCHEMA.properties.mails.items.properties.gruppe.enum.length === 5);
}

module.exports = { spielServer, MAILS };
if (require.main === module) (async () => {
  mimeTests();
  mailInhaltTests();
  await imapTests();
  logikTests();
  console.log(fehler ? "\n" + fehler + " FEHLER" : "\nAlles in Ordnung.");
  process.exit(fehler ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
