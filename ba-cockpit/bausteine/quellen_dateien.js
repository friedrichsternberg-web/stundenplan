/* =========================================================================
   Baustein: Dateien zu Quellen

   Hochladen, laden und löschen. Die PDF liegt im privaten Speicher
   "ba-quellen", ihr Eintrag in ba_quellen_dateien und der Text jeder Seite
   in ba_quellen_texte.

   Reihenfolge beim Hochladen: erst die Datei, dann der Eintrag, dann der
   Text. Bricht die Verbindung ab, macht ein zweiter Versuch mit derselben
   Kennung dort weiter, und nichts steht doppelt da.
   ========================================================================= */

"use strict";

const DATEI_SPALTEN = "id, erstellt_am, quelle_id, name, groesse, seiten, textseiten";
const TEXTSEITEN_JE_ANFRAGE = 40;

/* Die zuletzt geöffnete Datei bleibt im Arbeitsspeicher. So ist sie beim
   nächsten Treffer in derselben Datei sofort da. */
let zuletztGeladen = null;

const dateiSpeicher = kontext => kontext.datenbank.storage.from("ba-quellen");
const dateiPfad = (kontext, kennung) => `${kontext.sitzung.user.id}/${kennung}.pdf`;

/* Liest eine ausgewählte Datei, lädt aber noch nichts hoch. */
async function dateiVorbereiten(datei, melden) {
  if (!/\.pdf$/i.test(datei.name) && datei.type !== "application/pdf") throw new PdfFehler("Nur PDF-Dateien.");
  if (datei.size > HOECHSTE_DATEIGROESSE) throw new PdfFehler("Größer als 50 MB. Mehr nimmt der Speicher nicht an.");
  const dokument = await pdfOeffnen(datei);
  try {
    const texte = await pdfTexteLesen(dokument, melden);
    const angaben = await dokument.getMetadata().catch(() => null);
    return {
      id: crypto.randomUUID(),
      datei,
      name: datei.name,
      groesse: datei.size,
      seiten: dokument.numPages,
      titel: titelAusPdf(angaben && angaben.info && angaben.info.Title, datei.name),
      texte,
    };
  } finally {
    dokument.loadingTask.destroy();
  }
}

/* Speichert eine vorbereitete Datei bei einer Quelle und gibt ihren Eintrag
   zurück. Wirft einen PdfFehler, wenn etwas davon nicht geklappt hat. */
async function dateiHochladen(kontext, vorbereitet, quelle) {
  const { id, name, groesse, seiten, texte } = vorbereitet;
  const { error: speicherFehler } = await dateiSpeicher(kontext)
    .upload(dateiPfad(kontext, id), vorbereitet.datei, { contentType: "application/pdf", upsert: true });
  if (speicherFehler) throw new PdfFehler("Nicht hochgeladen. Bitte erneut versuchen.");

  const { data: eintrag, error: fehler } = await kontext.datenbank.from("ba_quellen_dateien")
    .upsert({ id, quelle_id: quelle.id, name, groesse, seiten }).select(DATEI_SPALTEN).single();
  if (fehler) throw new PdfFehler("Nicht gespeichert. Bitte erneut versuchen.");
  await dateiTexteSpeichern(kontext, eintrag, texte);

  const angaben = { pdf_vorhanden: true, pdf_dateiname: name };
  const { error: quellenFehler } = await kontext.datenbank.from("ba_quellen").update(angaben).eq("id", quelle.id);
  if (quellenFehler) throw new PdfFehler("Nicht gespeichert. Bitte erneut versuchen.");
  Object.assign(quelle, angaben);
  return eintrag;
}

/* Legt den Text der Seiten ab. Erst zum Schluss steht in "textseiten", wie
   viele es sind. Vorher gilt die Datei als nicht eingelesen. Kam sie über
   den Claude-Connector, fehlt bis dahin auch die Seitenzahl. */
async function dateiTexteSpeichern(kontext, eintrag, texte) {
  const zeilen = texte
    .map((text, stelle) => ({ datei_id: eintrag.id, seite: stelle + 1, text, suchtext: suchtext(text) }))
    .filter(zeile => zeile.suchtext.trim());
  for (let beginn = 0; beginn < zeilen.length; beginn += TEXTSEITEN_JE_ANFRAGE) {
    const { error: fehler } = await kontext.datenbank.from("ba_quellen_texte")
      .upsert(zeilen.slice(beginn, beginn + TEXTSEITEN_JE_ANFRAGE), { onConflict: "datei_id,seite" });
    if (fehler) throw new PdfFehler("Text nicht gespeichert. Bitte erneut versuchen.");
  }
  const { error: fehler } = await kontext.datenbank.from("ba_quellen_dateien").update({ textseiten: zeilen.length, seiten: texte.length }).eq("id", eintrag.id);
  if (fehler) throw new PdfFehler("Text nicht gespeichert. Bitte erneut versuchen.");
  Object.assign(eintrag, { textseiten: zeilen.length, seiten: texte.length });
}

/* Holt die PDF aus dem Speicher. */
async function dateiLaden(kontext, kennung) {
  if (zuletztGeladen && zuletztGeladen.kennung === kennung) return zuletztGeladen.datei;
  const { data: datei, error: fehler } = await dateiSpeicher(kontext).download(dateiPfad(kontext, kennung));
  if (fehler) throw new PdfFehler("Datei nicht geladen. Bitte erneut versuchen.");
  zuletztGeladen = { kennung, datei };
  return datei;
}

/* Holt den Text nach: bei Dateien, die Claude hinzugefügt hat, und wenn es
   beim Hochladen nicht geklappt hat. */
async function dateiEinlesen(kontext, eintrag, melden) {
  const dokument = await pdfOeffnen(await dateiLaden(kontext, eintrag.id));
  try {
    await dateiTexteSpeichern(kontext, eintrag, await pdfTexteLesen(dokument, melden));
  } finally {
    dokument.loadingTask.destroy();
  }
}

/* Löscht PDFs aus dem Speicher. Das kommt vor dem Löschen der Einträge:
   Klappt es nicht, steht der Eintrag noch da, und man kann es wiederholen.
   Andersherum bliebe eine Datei übrig, die niemand mehr findet. */
async function dateienAusSpeicherLoeschen(kontext, dateien) {
  if (!dateien.length) return true;
  const { error: fehler } = await dateiSpeicher(kontext).remove(dateien.map(datei => dateiPfad(kontext, datei.id)));
  return !fehler;
}

/* Löscht eine Datei samt Eintrag und Text. false bei einem Fehler. */
async function dateiLoeschen(kontext, eintrag, quelle) {
  if (!await dateienAusSpeicherLoeschen(kontext, [eintrag])) return false;
  const { error: fehler } = await kontext.datenbank.from("ba_quellen_dateien").delete().eq("id", eintrag.id);
  if (fehler) return false;
  quelle.dateien = quelle.dateien.filter(datei => datei.id !== eintrag.id);

  // "PDF vorhanden" fällt weg, wenn es zu dieser Datei gehörte.
  if (quelle.pdf_dateiname !== eintrag.name) return true;
  const [andere] = quelle.dateien;
  const angaben = { pdf_vorhanden: !!andere, pdf_dateiname: andere ? andere.name : null };
  const { error: quellenFehler } = await kontext.datenbank.from("ba_quellen").update(angaben).eq("id", quelle.id);
  if (quellenFehler) return false;
  Object.assign(quelle, angaben);
  return true;
}

/* Beim Abmelden: nichts Geladenes im Browser lassen. */
function quellenDateienVergessen() {
  zuletztGeladen = null;
  quellensuche.eingabe = "";
  quellenfilterLeeren();
  pdfSchliessen();
}

/* Ein Knopf, der die Dateiauswahl des Geräts öffnet. */
function pdfAuswahlKnopf(beschriftung, eigenschaften, beiAuswahl) {
  const dateifeld = element("input", { type: "file", accept: ".pdf,application/pdf", multiple: "", hidden: "" });
  dateifeld.addEventListener("change", () => {
    const dateien = [...dateifeld.files];
    // Leeren, damit dieselbe Datei noch einmal gewählt werden kann.
    dateifeld.value = "";
    if (dateien.length) beiAuswahl(dateien);
  });
  // Das Feld selbst ist keine Eingabe im Formular.
  dateifeld.addEventListener("input", ereignis => ereignis.stopPropagation());
  return element("span", {},
    element("button", { type: "button", ...eigenschaften, beiKlick: () => dateifeld.click() }, beschriftung),
    dateifeld);
}
