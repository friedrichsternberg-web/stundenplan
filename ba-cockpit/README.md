# BA-Cockpit

Organisation der Bachelorarbeit (BWL Tourismus, HWR Berlin). Die App
organisiert nur. Sie erzeugt keine Texte und hat keine KI eingebaut. Alle
Prüfungen folgen festen Regeln.

**Adresse:** https://friedrichsternberg-web.github.io/stundenplan/ba-cockpit/

Auf dem iPhone in Safari öffnen, dann *Teilen → Zum Home-Bildschirm*.
Die App erscheint dann mit eigenem Symbol und ohne Browserleiste.

## Module

| Modul | Inhalt |
|---|---|
| Cockpit | Übersicht: Countdown mit laufenden Etappen, die drei nächsten Schritte, „Hakt gerade“, Kapitel mit Seiten, Termine, Abgabe-Checkliste. Fahrplan: Etappen mit Schritten |
| Literatur | Quellen, Zitate mit Kurzbeleg, Prüfung (Ampel je Baustein, Alter, Warnungen), Literaturverzeichnis, Zotero-Import (CSV) mit Vorschau |
| Schreiben | Gliederung mit Seitenregeln und einer Seite je Kapitel, Leseansicht der Word-Datei, Stilcheck (nur Markierung), Formalia, Selbstcheck nach den vier HWR-Bewertungsfeldern |
| Nachweise | Offene Fragen, KI-Verzeichnis, Gespräche, digitaler Anhang |
| Notizen | Brett für Gedanken: Notizfelder nebeneinander, am iPhone untereinander |

## Verhalten

- **Speicherfehler:** Das Formular bleibt mit allen Eingaben offen. Ein
  zweiter Versuch legt nichts doppelt an, weil neue Einträge ihre Kennung
  schon im Browser bekommen.
- **Seiten:** Haben Unterpunkte eigene Werte, zählt ihre Summe. Sonst zählt
  der Wert des Oberkapitels. Die Regel steht in `regeln/seiten.js` und noch
  einmal im Connector.
- **Fahrplan:** Etappen dürfen sich überlappen. Die App weist auf Überfälliges
  hin, sperrt aber nichts und schließt keine Etappe von selbst ab. Wird eine
  Etappe oder ein Kapitel gelöscht, bleiben die Schritte erhalten.
- **Nächste Schritte:** Zuerst Schritte mit Datum, das früheste vorn. Dann
  Schritte ohne Datum: eigene ohne Etappe, danach die laufender und
  überfälliger Etappen. Die Regel steht in `regeln/fahrplan.js`.
- **Hakt gerade:** höchstens fünf Hinweise, je Regel einer: überfällige
  Etappen, KI-Einträge ohne abgelegte KI-Erlaubnis, Fragen länger als
  14 Tage offen, Theoriebausteine ohne Kernquelle, Internetquellen ohne PDF
  oder Abrufdatum, Gespräche ohne Protokoll. Die Regeln stehen in
  `regeln/hinweise.js`.
- **Kapitelseite:** `#/schreiben/kapitel/<Kennung>` zeigt Schritte, offene
  Fragen, Zitate und Quellen eines Kapitels, bei Oberkapiteln mit den
  Unterpunkten. Quellen gehören dazu, wenn sie das Kapitel als Hauptkapitel
  haben oder dort ein Zitat von ihnen steht. Die Regeln stehen in
  `regeln/kapitel.js`.
- **Word:** Unter *Schreiben → Word* wird die Datei der Arbeit einmal
  ausgewählt. Chrome und Edge am PC merken sie sich, die App sieht alle fünf
  Sekunden nach, ob sie neu gespeichert wurde. Safari und Firefox können das
  nicht, dort öffnet man sie von Hand. Die App liest nur und ändert die Datei
  nie. Die Datei selbst bleibt im Browser des Geräts und wird beim Abmelden
  gelöscht. In die Datenbank gehen nur Überschriften, Seitenzahlen, Dateiname
  und Stand.
  - Erkannt werden die Formatvorlagen „Überschrift 1“ bis „Überschrift 9“.
    Verzeichnisse, Anhang und Erklärungen zählen nicht zu den Kapiteln.
  - Beim ersten Mal und bei einer anderen Datei fragt die App vorher. Danach
    folgen Titel, Reihenfolge und Ist-Seiten von selbst. Soll-Seiten und Status
    bleiben. Fehlt ein Kapitel in Word, bleibt es in der App stehen. Eine
    ältere Fassung ändert nichts.
  - Die Ansicht zeigt den Text Seite für Seite wie in Word, aber mit
    einheitlicher Schrift. Sie ist kein Druckbild.
  - Die Regeln stehen in `regeln/word.js`, das Lesen in `bausteine/word_*.js`.
- **Notizen:** Am PC legt ein Klick auf eine freie Stelle ein Feld an, Ziehen
  am Kopf verschiebt es, am rechten Rand ändert es die Breite. Alles rastet
  auf 20 Pixel ein und speichert sich selbst. Leere Felder verschwinden.
  *Aufräumen* rückt die Felder in Spalten und lässt sich zurücknehmen.
  Raster und Anordnung stehen in `regeln/notizen.js`.
- **HWR-Vorgaben:** Alle Zahlen stehen in `regeln/vorgaben_hwr.js`.
- **Zotero-Import:** Doppelte Quellen (gleiche DOI, sonst Titel und Jahr)
  werden übersprungen. Heißt ein Schlagwort aus `Manual Tags` wie ein
  Theoriebaustein, wird die Quelle ihm zugeordnet.
- **Sicherung:** *Sichern* in den Einstellungen (Zahnrad oben rechts) lädt alle Einträge als JSON-Datei. Das
  Datum der letzten Sicherung merkt sich jedes Gerät für sich. Eine neue
  Tabelle muss in `regeln/sicherung.js` stehen, sonst schlägt der Test fehl.
- **Darstellung:** In den Einstellungen Auto, Hell oder Dunkel. Auto folgt dem
  Gerät. Die Auswahl gilt je Gerät (`farbschema.js`). Alle Farben und das Glas
  stehen oben in `style.css`.
- **Bewegung:** Animationen stehen am Ende von `style.css`, der Rest in
  `bausteine/bewegung.js`. Ist am Gerät „Bewegung reduzieren“ oder
  „Transparenz reduzieren“ eingestellt, richtet sich die App danach.
- **Aktualisieren:** Nach mehr als zehn Sekunden im Hintergrund lädt die App
  neu, außer ein Formular ist offen. So erscheint sofort, was Claude
  eingetragen hat.

## Claude verbinden

Mit dem Connector kann Claude im Gespräch direkt eintragen, ergänzen und
abhaken: Quellen, Zitate, Etappen, Schritte, Termine, Fragen,
Gliederungspunkte, Checklisten, Gespräche, Anhang und KI-Einträge.

Beispiele:

- „Füge diese Quelle hinzu: https://doi.org/…“
- „Ergänze bei Kemperman die Seitenzahlen 45 bis 48.“
- „Hake ‚Forschungsfrage formulieren‘ ab.“
- „Neuer Schritt: Messplan zeigen, fällig am 15. März, Etappe Methodik.“

1. claude.ai öffnen, dann *Einstellungen → Connectors → Eigenen Connector hinzufügen*.
2. Name: `BA-Cockpit`. Adresse (steht auch in den Einstellungen zum Kopieren):
   `https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/ba-mcp`
3. *Verbinden* tippen. Es öffnet sich `verbinden.html`. Dort anmelden, falls
   nötig, und *Verbinden* tippen.

Trennen geht in den Einstellungen (*Claude → Trennen*).

Regeln, die Claude vom Connector mitbekommt:

- Er schreibt keine Texte für die Arbeit.
- Er speichert keine Firmenzahlen von Karls. Geldbeträge und Zahlen zu
  Umsatz, Kosten oder Gehältern lehnt der Server ab.
- Anlegen darf er direkt. Ändern und Abhaken auch, wenn du es selbst verlangst.
  Eigene Vorschläge muss er vorher zeigen.
- Löschen und Etappen abschließen nur nach deiner ausdrücklichen Bestätigung.
- Dieselbe Quelle legt der Server nicht zweimal an (gleiche DOI, sonst Titel
  und Jahr).

Quelltext: `supabase/functions/ba-mcp/index.ts`.

## Datenbank

Supabase, Tabellen mit Vorsilbe `ba_`. Jede Tabelle hat `user_id` und Row
Level Security: Jeder sieht nur seine eigenen Zeilen. Im Browser steht
nur der Publishable Key.

Die Migrationen liegen in `datenbank/`:

1. `001_schema.sql`: Tabellen
2. `002_startdaten.sql`: Startdaten
3. `003_fragen_leer.sql`: Fragen starten leer
4. `004_claude_verbindung.sql`: Codes und Schlüssel des Connectors, nur als Prüfsummen
5. `005_fahrplan.sql`: Etappen, neue Spalten der Schritte und die Vorbelegung
6. `006_kapitel.sql`: Kapitel für Zitate und Fragen
7. `007_word.sql`: Stand der Word-Datei und Kennung aus Word je Kapitel
8. `008_notizen.sql`: Notizbrett

## Tests

Die Regeldateien (`regeln/*.js`) werden mit festen Beispielen getestet,
siehe `tests/alle.sh`. `tests/test_ba_mcp.py` prüft den Connector von
außen.
