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
| Literatur | Quellen mit Lesestatus und Filter, Zitate mit Kurzbeleg, Prüfung (Ampel je Baustein, Alter, Warnungen), Literaturverzeichnis, Zotero-Import (CSV) mit Vorschau, PDFs hochladen, lesen und durchsuchen |
| Schreiben | Gliederung mit Seitenregeln und einer Seite je Kapitel, Leseansicht der Word-Datei, Stilcheck (nur Markierung), Formalia, Selbstcheck mit den Punkten der HWR-Gutachtenvorlage |
| Empirie | Erhebungstage mit Stand je Auslastung, Gespräche mit Protokoll und Einwilligung, Liste der benötigten Daten |
| Nachweise | Offene Fragen, KI-Erlaubnis und KI-Verzeichnis, digitaler Anhang |
| Notizen | Mehrere Boards für Gedanken, links als Spalte. Je Board Notizfelder nebeneinander, am iPhone untereinander |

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
  ausgewählt. Chrome und Edge am PC merken sie sich, die App sieht alle zwei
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
  - *In Word öffnen* startet Word mit der Arbeit. Das geht nur, wenn die Datei
    in OneDrive liegt. Einmalig in Word *Datei → Informationen → Pfad kopieren*
    und in der App einfügen. Änderungen erscheinen, sobald Word gespeichert hat
    und OneDrive die Datei auf diesem PC aktualisiert hat.
  - Die Ansicht zeigt den Text Seite für Seite wie in Word, aber mit
    einheitlicher Schrift. Sie ist kein Druckbild.
  - Die Regeln stehen in `regeln/word.js`, das Lesen in `bausteine/word_*.js`.
- **Notizen:** Am PC legt ein Klick auf eine freie Stelle ein Feld an, Ziehen
  am Kopf verschiebt es, am rechten Rand ändert es die Breite. Alles rastet
  auf 20 Pixel ein und speichert sich selbst. Leere Felder verschwinden.
  *Aufräumen* rückt die Felder in Spalten und lässt sich zurücknehmen.
  Raster und Anordnung stehen in `regeln/notizen.js`.
- **Boards:** Der Stift am offenen Board benennt es um oder löscht es, ein
  Doppelklick auf den Namen auch. Zieht man eine Notiz auf ein anderes Board in
  der Spalte, wandert sie dorthin. Mit einem Board verschwinden seine Notizen.
  Notizen ohne Board nimmt die App ins erste auf.
- **PDFs der Quellen:** Unter *Literatur → Quellen* mit *PDF* auswählen, ins
  Fenster ziehen oder im Formular einer Quelle anhängen, bis 50 MB je Datei.
  Die App schlägt die passende Quelle vor. Word-Dateien vorher als PDF
  speichern.
  - Die Dateien liegen im privaten Speicher `ba-quellen` bei Supabase, nur für
    das eigene Konto lesbar. Der kostenlose Plan hat insgesamt 1 GB.
  - Die Suche geht über alle PDFs. Alle Wörter müssen auf derselben Seite
    stehen, Text in Anführungszeichen genau so. Groß und klein, Umlaute und
    Worttrennungen spielen keine Rolle. Reine Scans enthalten keinen Text und
    sind nicht durchsuchbar.
  - Gelesen und angezeigt werden sie mit pdf.js von Mozilla, das erst beim
    ersten PDF geladen wird. Die Regeln stehen in `regeln/quellensuche.js` und
    noch einmal im Connector.
- **Mehrere Quellen bearbeiten:** *Auswählen* über der Liste, Quellen
  ankreuzen, unten Status, Lesestatus oder Baustein setzen. Ein Baustein kommt
  dazu, vorhandene bleiben. Ausgeblendete Quellen ändern sich nie mit.
- **Ohne Zitat:** Im Verzeichnis sind Quellen gekennzeichnet, zu denen im Reiter
  *Zitate* noch nichts steht. Kopiert werden sie trotzdem, ohne die Kennzeichnung.
- **Suche über alles:** Die Lupe oben rechts oder am Laptop die Taste `/`.
  Durchsucht Quellen (Titel, Autoren, Jahr, Kernaussage), Zitate, Kapitel,
  Schritte, Fragen, Erhebungstage, Gespräche, Datenzugang, KI-Einträge, Anhang
  und Notizen. Antippen öffnet genau diesen Eintrag. Alle Wörter müssen
  vorkommen, Text in Anführungszeichen genau so. Gesucht wird im Browser über die beim Öffnen geladenen Einträge. Der
  Text der PDFs steht nur in der Suche unter *Literatur → Quellen*. Die Regeln
  stehen in `regeln/suche.js`.
- **Adressen einzelner Einträge:** `#/nachweise/fragen/<Kennung>` öffnet gleich
  das Formular. Das geht auch mit `ki` und `anhang`, mit `#/empirie/tage/…`,
  `#/empirie/gespraeche/…`, `#/empirie/datenzugang/…`,
  `#/literatur/quellen/…`, `#/literatur/zitate/…`, `#/cockpit/fahrplan/…` (Schritt)
  und `#/notizen/notiz/…`.
- **Empirie:** Erhebungstage, Gespräche und Datenzugang. Sie organisiert die
  Erhebung, Ergebnisse stehen nie in der App. Oben steht je Auslastung, wie
  viele Tage erledigt sind; ausgefallene zählen nicht mit. Eine Audiodatei ohne
  Einwilligung ist rot gekennzeichnet. `#/nachweise/gespraeche` leitet weiter.
- **Keine Zahlen von Karls:** Geldbeträge, Zahlen zu Umsatz, Kosten oder
  Gehältern und Besucherzahlen nimmt die App nicht an, außer bei Quellen und
  Zitaten. Stichworte, Jahre und Stichproben („30 Besucher befragen“) sind
  erlaubt. Die Regeln stehen in `regeln/firmenzahlen.js` und noch einmal im
  Connector.
- **KI-Erlaubnis:** Unter *Nachweise → KI* steht der Status mit Datum. Solange
  sie nicht erteilt ist, steht das bei neuen Einträgen dabei, gesperrt wird
  nichts. Als Nachweis zählt erst die Datei im digitalen Anhang mit der Art
  „KI-Erlaubnis“ und dem Haken „abgelegt“.
- **HWR-Vorgaben:** Alle Zahlen stehen in `regeln/vorgaben_hwr.js`.
- **Zotero-Import:** Doppelte Quellen (gleiche DOI, sonst Titel und Jahr)
  werden übersprungen. Heißt ein Schlagwort aus `Manual Tags` wie ein
  Theoriebaustein, wird die Quelle ihm zugeordnet.
- **Sicherung:** *Sichern* in den Einstellungen (Zahnrad oben rechts) lädt alle Einträge als JSON-Datei. Das
  Datum der letzten Sicherung merkt sich jedes Gerät für sich. Eine neue
  Tabelle muss in `regeln/sicherung.js` stehen, sonst schlägt der Test fehl.
  Die PDFs selbst und ihr Text sind nicht dabei.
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
Gliederungspunkte, Checklisten, Erhebungstage, Gespräche, Datenzugang, Anhang,
KI-Einträge, Notizen und Boards. Außerdem fügt er PDFs zu Quellen hinzu und
durchsucht sie.

Zu Beginn holt sich Claude einen Überblick: Abgabe, Seitenstand, KI-Erlaubnis,
laufende Etappen, überfällige und nächste Schritte und was gerade hakt.

Beispiele:

- „Füge diese Quelle hinzu: https://doi.org/…“
- „Ergänze bei Kemperman die Seitenzahlen 45 bis 48.“
- „Hake ‚Forschungsfrage formulieren‘ ab.“
- „In welchen Quellen steht etwas zu Warteschlangen?“
- „Lad diese PDF zu Kim/Kim: https://…“
- „Lad alle PDFs aus dem Ordner BA-Literatur zu ihren Quellen hoch.“
- „Neuer Schritt: Messplan zeigen, fällig am 15. März, Etappe Methodik.“

**PDFs hinzufügen.** Es gibt zwei Wege, beide bis 50 MB je Datei:

- **Link:** Der Server lädt die PDF selbst. Das geht überall, aber nur mit dem
  direkten Link zu einer frei zugänglichen PDF.
- **Datei vom PC:** Claude holt je Datei eine Upload-Adresse, die zwei Stunden
  und nur für diese Datei gilt, und schickt sie mit `curl` dorthin. Dafür
  braucht Claude Zugriff auf den Ordner und auf `copydwpdqpnwjvknsakz.supabase.co`,
  etwa in Claude Code auf dem PC. Sonst die PDFs in der App ins Fenster ziehen.

Öffnen lassen sich die PDFs sofort. Seitenzahl und Suchtext ergänzt die App:
beim ersten Öffnen oder für alle auf einmal mit *Einlesen* bei den Quellen.

**Verbinden:**

1. claude.ai öffnen, dann *Einstellungen → Connectors → Eigenen Connector hinzufügen*.
2. Name: `BA-Cockpit`. Adresse (steht auch in den Einstellungen zum Kopieren):
   `https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/ba-mcp`
3. *Verbinden* tippen. Es öffnet sich `verbinden.html`. Dort anmelden, falls
   nötig, und *Verbinden* tippen.

Trennen geht in den Einstellungen (*Claude → Trennen*).

Regeln, die Claude vom Connector mitbekommt:

- Er schreibt keine Texte für die Arbeit.
- Er speichert keine Zahlen von Karls. Geldbeträge, Zahlen zu Umsatz, Kosten
  oder Gehältern und Besucherzahlen lehnt der Server ab.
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
9. `009_quellen_dateien.sql`: Speicher für PDFs, ihr Text und die Suche
10. `010_boards.sql`: mehrere Boards für Notizen
11. `011_word_adresse.sql`: Adresse der Arbeit in OneDrive
12. `012_lesestand.sql`: Lesestatus und Kernaussage je Quelle
13. `013_empirie.sql`: Erhebungstage, Datenzugang und Einwilligung bei Gesprächen
14. `014_nachweise.sql`: KI-Erlaubnis, Chatverlauf je KI-Eintrag und Punkte im Selbstcheck
15. `015_dateien_ohne_seitenzahl.sql`: PDFs, die Claude hinzufügt, bekommen ihre
    Seitenzahl erst beim Einlesen

## Tests

Die Regeldateien (`regeln/*.js`) werden mit festen Beispielen getestet,
siehe `tests/alle.sh`. `tests/test_ba_mcp.py` prüft den Connector von
außen. `tests/test_ba_mcp_regeln.js` achtet darauf, dass jede seiner Anfragen
nur deine Einträge betrifft.
