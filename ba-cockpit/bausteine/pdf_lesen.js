/* =========================================================================
   Baustein: PDF öffnen und lesen

   Das übernimmt pdf.js von Mozilla, dieselbe Bibliothek, mit der Firefox
   PDFs anzeigt. Sie ist etwa 2 MB groß und wird deshalb erst geladen, wenn
   zum ersten Mal eine PDF gebraucht wird. Die Versionsnummer ist fest,
   damit ein Update die App nicht unbemerkt verändert.
   ========================================================================= */

"use strict";

const PDFJS_ADRESSE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/";

/* Ein Fehler, dessen Text so in der Oberfläche erscheinen darf. */
class PdfFehler extends Error {}

let pdfjsVersprechen = null;

function pdfjsLaden() {
  if (!pdfjsVersprechen) {
    pdfjsVersprechen = import(PDFJS_ADRESSE + "legacy/build/pdf.min.mjs").then(pdfjs => {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_ADRESSE + "legacy/build/pdf.worker.min.mjs";
      return pdfjs;
    }).catch(() => {
      // Beim nächsten Versuch noch einmal laden.
      pdfjsVersprechen = null;
      throw new PdfFehler("PDF-Anzeige nicht geladen. Internetverbindung prüfen.");
    });
  }
  return pdfjsVersprechen;
}

/* Öffnet eine PDF (File oder Blob). Am Ende "loadingTask.destroy()" aufrufen,
   das gibt den Speicher frei. */
async function pdfOeffnen(datei) {
  const pdfjs = await pdfjsLaden();
  const aufgabe = pdfjs.getDocument({
    data: new Uint8Array(await datei.arrayBuffer()),
    // Zeichensätze, Schriften und Bildformate, die einer PDF fehlen können.
    cMapUrl: PDFJS_ADRESSE + "cmaps/",
    cMapPacked: true,
    standardFontDataUrl: PDFJS_ADRESSE + "standard_fonts/",
    wasmUrl: PDFJS_ADRESSE + "wasm/",
    iccUrl: PDFJS_ADRESSE + "iccs/",
  });
  try {
    return await aufgabe.promise;
  } catch (fehler) {
    aufgabe.destroy();
    throw new PdfFehler(fehler.name === "PasswordException"
      ? "Die PDF ist mit einem Passwort geschützt."
      : "Die Datei ist keine lesbare PDF.");
  }
}

/* Liest den Text aller Seiten. "melden(seite, seiten)" zeigt den Fortschritt. */
async function pdfTexteLesen(dokument, melden = () => {}) {
  const texte = [];
  for (let nummer = 1; nummer <= dokument.numPages; nummer++) {
    melden(nummer, dokument.numPages);
    const seite = await dokument.getPage(nummer);
    texte.push(seitentext((await seite.getTextContent()).items));
    seite.cleanup();
  }
  return texte;
}
