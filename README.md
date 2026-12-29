# Planer

So heißt die App seit 05.10.2026, vorher „Uni-Dashboard“. Oben steht
„Planer“, darunter der Stand (seit 05.10.2026 ohne die Zeile „Tourismus · Semester 5“).

**Das Symbol** (`symbol.png`, 512 × 512, Vorlage `symbol.svg`): ein
Planerblatt mit zwei Ringen und rotem Kopf auf blau-violettem Verlauf,
darauf drei Einträge mit den Streifenfarben von Montag, Dienstag und
Mittwoch aus der Liste. Randlos, weil iOS die Ecken selbst abrundet.
Neu gerendert wird es mit `qlmanage -t -s 1024 -o . symbol.svg` und
`sips -z 512 512`.

## Bewegung (seit 05.10.2026)

Bereichs-, Wochen- und Ansichtswechsel blenden die Karten gestaffelt ein
(die nächste Woche von rechts, die vorige von links). Fenster gleiten von
unten herein und wieder hinaus, das Symbol des gewählten Reiters hüpft,
ein abgehakter Haken springt kurz, Säulen und Fortschrittsbalken wachsen
beim Hereinkommen, der Punkt am laufenden Termin atmet, Knöpfe geben
beim Drücken nach.

Damit nichts langsamer wird oder im Weg steht:
- nur `opacity` und `transform`, 0,2 bis 0,45 Sekunden
- ausgelöst nur bei einer Handlung (`einblenden()` setzt eine Klasse,
  die nach 0,9 s wieder verschwindet), nicht beim Neuzeichnen durch den
  Abgleich alle 90 Sekunden
- ein schließendes Fenster lässt sofort durchtippen (`pointer-events: none`)
- das Abhaken wartet 0,26 s für den Hüpfer, blockiert aber nichts
- „Bewegung reduzieren“ in den Bedienungshilfen schaltet alles ab

**Was dauerhaft lebt:** vor dem Datum auf der Übersicht eine Sonne mit
langsam drehenden Strahlen (6 bis 19 Uhr) oder ein Mond mit zwei
funkelnden Sternen; am laufenden Termin ein Fortschrittsbalken und
ein atmendes „läuft“; am nächsten Termin
„in 25 Min.“, jede Minute neu; im Kalender eine Jetzt-Linie mit Punkt und
Wellenring, die jede Minute weiterwandert (`jetztLinieVerschieben()`,
ohne Neuzeichnen); die Säule der laufenden Woche im Trainings-Widget
atmet. Die Glanzlichter, die ab und zu über die Balken und die
Reiterleiste zogen, sind auf Wunsch wieder raus.

**Flüssiger seit 05.10.2026:**
- `allesZeichnen()` zeichnet nur den sichtbaren Bereich und merkt sich die
  anderen in `veralteteSeiten`; `seiteSetzen()` holt sie beim Hinwechseln
  nach. Übersicht und Plan werden beim Hinwechseln immer frisch
  gezeichnet (Zeitangaben, Kalender-Vermessung).
- Karten und Knöpfe haben keine Unschärfe mehr. Hinter ihnen liegt reines
  Schwarz oder Weiß, dort sieht man sie nicht, aber das iPhone rechnet sie
  bei jedem Scrollschritt. Reiterleiste und Fenster behalten sie.

Stundenplan der HWR, eigene Termine, To-dos und Notizen in einem – auf dem Handy, dem Laptop und im Apple Kalender.

Übersichts-App zum Studium: HWR-Stundenplan (Tourismus, Semester 6, Kurs),
eigene Notizen und To-dos, dazu eine macOS-Mitteilung, sobald sich am Plan
etwas ändert.

## Die Bereiche

| Reiter | zeigt |
|---|---|
| **Übersicht** | die Startseite: das Wichtigste aus allen Bereichen auf einem Blick |
| **Plan** | die Woche als Liste oder Kalender |
| **Training** | Trainings, Gewicht und Bestleistungen aus Gymbro (nur auf Friedrichs Geräten) |
| **Notizen** | das Notizbuch: freie Notizen, verknüpft mit Terminen und Modulen |
| **To-dos** | deine Notizen zum Abhaken, dazu Hinweise aus dem HWR-Plan |

An „To-dos" steht eine Zahl, sobald dort etwas offen ist. Einen Reiter
„Änderungen" gibt es nicht mehr: Neue Änderungen am Stundenplan meldet die
Übersicht mit einem großen Hinweis, und jede lässt sich dort einzeln
abhaken. Die ganze Liste steht im ⚙-Fenster unter **Änderungen am
Stundenplan**.

## Aussehen wie das BA-Cockpit (seit 23.12.2026)

Der Planer trägt jetzt dieselbe Gestaltung wie das BA-Cockpit
(`ba-cockpit/style.css`). Inhalt und Anordnung sind unverändert. Alles
steht als letzter Block in `style.css` („DESIGN WIE IM BA-COCKPIT“) und
überstimmt die älteren Regeln darüber. Die Farbwerte sind aus dem Cockpit
übernommen. Wer dort umfärbt, zieht sie hier nach.

- Hinter allem wieder ein weicher Verlauf aus vier Farbflecken (hell: blau,
  lila, mint, pfirsich; dunkel: dieselben Töne gedämpft auf Nachtblau). Er
  ersetzt das reine Weiß bzw. Schwarz aus dem Abschnitt darunter.
- Karten aus durchscheinendem Glas ohne Unschärfe, mit Innenlicht, weichem
  Schatten und einer Lichtkante, die oben links und unten rechts heller ist.
  Kartenköpfe in kleinen grauen Großbuchstaben, Rundung 24 px.
- Hauptknöpfe, „Als Nächstes“, erledigte Haken und kleine Marken als blauer
  Verlauf. Umschalter (Liste/Woche/Monat, Gruppe, Hell/Dunkel) als Rinne mit
  heller Kapsel. Eingabefelder mit leuchtendem Rand beim Tippen.
- Zahnrad und Neuladen oben rechts als runde Glasknöpfe mit Strichsymbolen.
- Auf dem Handy gleitet die Markierung in der Reiterleiste federnd zum
  gewählten Reiter (reines CSS über `:has()`, `--platz`/`--platzzahl`).
- Geblieben sind die Farben, die etwas bedeuten: Wochentage in der Liste,
  neu/geändert/entfällt, Notizen lila, Wichtiges rot, Arbeit grau.

## Liquid Glass (seit 02.10.2026)

Das Aussehen folgt den aktuellen Apple-Apps. Alles dazu steht als ein
Block am Ende von `style.css` („LIQUID GLASS“) und lässt sich dort in einem
Stück ändern oder zurücknehmen.

- Hintergrund reines Weiß (hell) bzw. Schwarz (dunkel), auf Wunsch ohne
  Farbverlauf. Darauf Karten aus mattem Glas: leicht durchscheinend, mit
  Unschärfe dahinter (`backdrop-filter`), feiner Kante und weichem
  Schatten. Hell sind sie ein Hauch grau, sonst verschwänden sie auf Weiß.
- Auf dem Handy schwebt die Reiterleiste unten als Glas-Kapsel mit
  Symbolen, am Rechner sitzt sie oben. Fenster sind Glas-Blätter mit
  Griff, Knöpfe Glas-Kapseln, Akzent ist das System-Blau.
- Unschärfe nur auf Karten, Leisten und Fenstern, nicht auf den vielen
  Kalenderkästchen, sonst wird das iPhone träge. Wo der Browser keine
  Unschärfe kann oder „Transparenz reduzieren“ an ist, werden die Flächen
  deckend.

## Ohne Erklärtexte, ohne Zoom-Versehen

Seit dem 26.09.2026 stehen in der App keine Platzhalter in Eingabefeldern
und keine Sätze mehr, die erklären, wie etwas geht. Was bleibt, sind
Zustände („8 von 21 Fächern im Plan“, „Nichts offen.“, „Meldet sich
Di 29.09., 18:00.“), Fehlermeldungen und die Hinweise aus dem
Uni-Plan-PDF. Wer etwas ergänzt, hält sich bitte daran; die
Erklärungen gehören in diese README.

Zoomen: `touch-action: manipulation` am `html` schaltet das Zoomen durch
doppeltes Tippen ab, Aufziehen mit zwei Fingern geht weiter. Außerdem
zoomt iOS beim Antippen eines Eingabefelds mit weniger als 16 Pixeln
Schrift von selbst hinein; die sechs Felder, die darunter lagen, sind auf
Touch-Geräten jetzt 16 Pixel groß (Liste am Ende von `style.css`). Ein
neues Eingabefeld also nie unter 16 Pixel setzen.

## Ein Stil für alle Bereiche

Seit dem 24.09.2026 sehen alle Reiter aus wie die Übersicht: Karten mit
abgesetztem Kopf, farbigem Symbol und weichem Schatten. `bereichKarte()` in
`app.js` baut sie; wer einen Bereich ergänzt, nimmt diese Funktion statt
eigener Überschriften.

- **Plan**: Die Tage haben eine Datumskachel, heute ausgefüllt; die
  Uhrzeit steht als Anfang groß, Ende klein darunter. (Eine Wochenkarte
  mit Stundenbalken gab es kurz, sie ist wieder raus.)
- **To-dos**: Kopf mit „5 offen · 1 überfällig“ und einem Balken, wie sich
  das Offene auf die Zeitgruppen verteilt. Jede Zeitgruppe ist eine Karte
  mit Farbpunkt, passend zum Balken.
- **Notizen**: Kopfkarte „Notizbuch“ mit Suchfeld und „+ Notiz“.
- **Training**: jede Karte mit eigenem Symbol, die Zahlenkacheln im
  Kartenstil.
- **Einstellungen**: jeder Abschnitt ein eigener Block mit Symbol.

## Die Übersicht

Die App geht mit der Übersicht auf. Jede Karte hat einen abgesetzten Kopf
mit farbigem Symbol, damit man sie ohne Lesen auseinanderhält.

- **Als Nächstes** (blau): die Vorlesung, die gerade läuft oder als
  nächste kommt. Antippen öffnet den Termin.
- **Änderungen am Stundenplan**: ein großer Kasten, nur wenn es ungesehene
  gibt. Jede Änderung hat einen Haken, mit der letzten verschwindet er.
- **Nächste To-dos** links, **Training** und darunter **Notizen** rechts.
  Beide Spalten sind gleich breit und enden unten bündig: die kürzere
  Seite streckt ihre letzte Karte (`.start-paar` im Stilblatt).
  To-dos zeigt die vier nächsten offenen, Überfälliges zuerst. Training
  zeigt die Zahl dieser Woche, acht Wochen als kleine Balken und den
  Trend: die letzten vier abgeschlossenen Wochen gegen die vier davor
  („Mehr als im Monat davor, Ø 2,5 statt 1,8 pro Woche“). Die laufende
  Woche zählt für den Trend nicht, sonst hieße es jeden Montag „weniger“.
- **Heute** über die ganze Breite: eine Zeitleiste mit den Terminen, die
  heute noch kommen (Uhrzeiten in fester Breite untereinander, der
  laufende mit gefülltem Punkt und „läuft“), ganztägige Einträge, und
  darunter die To-dos, die heute fällig oder überfällig sind. Eine
  Kurznotiz an einem kommenden Termin steht beim Termin und nicht doppelt
  als To-do.
- **Notizen**: die zwei obersten. **Hinweise im Plan** für die nächste
  Woche, nur wenn es welche gibt.

Auf dem Handy stehen die Karten untereinander, dort kommt **Heute** zuerst.

Die Übersicht rechnet nichts Eigenes aus. Sie nimmt dieselben Funktionen
wie die Bereiche selbst, sonst stünde oben irgendwann „2 To-dos" und im
Reiter etwas anderes. Solange sie offen ist, zeichnet sie sich jede
Minute neu, damit „läuft“ nicht stehenbleibt.

Welcher Reiter beim Öffnen kommt: der zuletzt benutzte, wenn das keine
Viertelstunde her ist, sonst die Übersicht.

## Uni-Plan: Theorie, Praxis, Arbeit und Urlaub

Friedrich studiert dual und wechselt alle paar Monate zwischen Hochschule
und Betrieb. Die Phasen stehen im Zeitplan des Fachbereichs Duales Studium
für den Studienjahrgang 2024 (PDF, Stand 09.02.2023), abgetippt in
`UNI_PLAN` in `app.js`: 15 Phasen in sechs Studienhalbjahren und die
Fristen (Praxistransferberichte, Studienarbeit, Transferprüfung,
Bachelorarbeit, Bachelorprüfung). Im PDF steht als Ende der mündlichen
Transferprüfung der „31.02.2027“; den Tag gibt es nicht, übernommen ist
der 31.01.2027 mit einem Hinweis.

**Arbeit.** In den Praxisphasen steht montags bis freitags „Arbeit
08:00–16:30“ im Plan (Liste, Kalender, Heute, Als Nächstes), in Grau.
Diese Einträge werden ausgerechnet, nicht gespeichert (`arbeitsTermine()`):
eine andere Arbeitszeit gilt sofort für alle Tage. Frei sind Wochenenden,
gesetzliche Feiertage und Urlaub. Feiertage gelten nach dem Ort des
Betriebs, voreingestellt Mecklenburg-Vorpommern (bundesweite Feiertage,
dazu Frauentag seit 2023 und Reformationstag); Berlin und Brandenburg sind
wählbar. Ostern rechnet `ostersonntag()`, daran hängen Karfreitag,
Ostermontag, Himmelfahrt und Pfingstmontag.

**Urlaub.** Unter ⚙ → Uni-Plan → „Uni-Plan und Urlaub“: von, bis, „+ Urlaub
eintragen“. Ein Urlaub ist ein eigener ganztägiger Termin mit dem Feld
`urlaub`, steht also auch im Kalender, wird abgeglichen und landet im
Kalender-Feed. Neben jedem Urlaub steht, wie viele Arbeitstage er kostet.

**Einstellungen abgleichen.** Arbeitszeit, An/Aus und Bundesland liegen als
ein Eintrag `einstellung-uniplan` im Abgleich, damit Handy und Laptop
dasselbe zeigen. Solange nie etwas geändert wurde, wird nichts
mitgeschickt.

**Widget „Studienphasen“.** Auf der Übersicht: die laufende Phase mit
„Woche 7 von 12“ und Fortschrittsbalken, darunter die nächsten fünf
Stationen mit „in 6 Wochen“. Vergangenes steht dort nicht. Die bunte
Leiste bis zum Studienende ist am 05.10.2026 auf Friedrichs Wunsch
rausgeflogen.

Nicht im Apple-Kalender-Feed: die Arbeit. Der Feed wird auf dem Server
gebaut und kennt den Uni-Plan nicht.

## Training aus Gymbro

Gymbro (gymbro.tyl3r.de) ist die Web-App, in der Friedrich und seine
Freunde ihre Trainings eintragen. Der Reiter **Training** zeigt daraus:
Trainings diese Woche und diesen Monat, wie viele Wochen in Folge, die
durchschnittliche Dauer eines Krafttrainings (Cardio und Laufen zählen
dort nicht mit), das letzte Training, die letzten Trainings nach Art,
neun Wochen als Balken mit dem Schnitt darunter, die Entwicklung über
sechs Monate (Anzahl und Dauer), die Aufteilung auf Push, Pull, Beine
usw., an welchen Wochentagen und zu welcher Tageszeit, das Gewicht seit
der ersten Messung, Bestwerte, Bestleistungen, Pläne und Ruhetage. Auf
der Übersicht steht eine kurze Karte davon.

**Vier Karten oben (seit 29.12.2026).**

- *Wochenziel*: ein Ring mit einem Stück je Training, Vorgabe vier, mit − und +
  zwischen eins und sieben. Das Ziel wird abgeglichen (`einstellung-wochenziel`).
  Frühere Wochen werden immer am heutigen Ziel gemessen.
- *Was ist dran?*: die Kraftart, die am längsten her ist, und die
  Muskelgruppen mit der längsten Pause. Es zählt nur, was in den 60 Tagen vor
  dem letzten Training vorkam.
- *Trainingskalender*: das Jahr als Kästchen, eine Farbe je Art. Zwei Arten
  an einem Tag teilen sich das Kästchen. Antippen zeigt das Training. Ab 2027
  lässt sich zwischen den Jahren blättern.
- *Monatsrückblick*: Trainings, Stunden und Gewicht gegen den Vormonat. Der
  laufende Monat wird nur bis zum gleichen Tag verglichen. In den ersten
  sieben Tagen steht dort von selbst der Vormonat.

Die Farben der Arten (`--art-push` usw.) sind so gewählt, dass sie auch bei
einer Rot-Grün-Schwäche auseinanderzuhalten sind. Laufen ist zusätzlich rund.

**Cardio ist Laufen (seit 17.10.2026).** Bei Friedrich ist jedes
Cardio-Training Laufen, in Gymbro trägt er oft beides ein. `gymbroEinheiten()`
macht aus `cardio`, `run` und `running` eine Art `run` („Laufen“), bei der
Trainingsart wie bei den Muskelgruppen, doppelte fallen weg.

**Der Wochenschnitt.** Verglichen werden die letzten vier
abgeschlossenen Wochen mit den vier davor; die laufende Woche zählt
nicht mit. Wochen vor dem ersten Training zählen ebenfalls nicht, sie
sind keine Wochen ohne Training, sondern Wochen ohne Gymbro. Bis
02.10.2026 zählten sie als Nullwochen, dadurch stand am Anfang
fälschlich „mehr als davor“. Die neun Säulen zeigen genau die Wochen,
mit denen gerechnet wird: blass die vier davor, kräftiger die letzten
vier, voll die laufende.

**Wie die Daten ankommen.** Die Seite fragt die Edge Function `training`
bei Supabase, und die holt mit dem Gymbro-Schlüssel `/api/v1/export` ab.
Der Schlüssel liegt als Secret `GYMBRO_TOKEN` in Supabase
(*Edge Functions → Secrets*) und sonst nirgends: die Seite und das
Repository sind öffentlich, dort wäre er für jeden lesbar. Fehlt das
Secret oder lehnt Gymbro es ab, sagt der Bereich genau das, statt leer zu
bleiben.

**Wer die Daten bekommt.** Nur ein Gerätecode, dessen Raum in
`sync.training_zugang` steht, und das ist nur Friedrichs. Alle anderen
Codes bekommen 403, für sie bleibt der Reiter unsichtbar. Krankmeldungen
werden gar nicht erst abgeholt. `tests/test_training.py` prüft von außen,
dass fremde Codes nichts bekommen und die Freigabeliste nicht lesbar ist.

**Die Felder.** Geprüft am echten Export (24.09.2026): Trainings haben
`arrivedAt`, `leftAt`, `gymId`, `trainingType`, `muscleGroups`, `rating`,
`notes` und `partners` (Liste mit `name`), die Gyms kommen als eigene
Liste `gyms` mit `id` und `label`, Gewicht als `date` und `weight`.
Bestleistungen, Pläne und Ruhetage waren leer; für sie probiert
`gymbroFeld()` mehrere übliche Namen durch. Fehlt ein Feld, bleibt die Stelle leer. Einträge, die kein
Objekt sind oder kein gültiges Datum haben, fallen weg, statt die ganze
Auswertung abstürzen zu lassen (das hat ein Test so gefunden).

**Alle Trainings.** Oben im Reiter führt „Alle Trainings" zur ganzen
Liste, nach Monaten, mit Gym, Muskelgruppen, Trainingspartnern und
Notiz. Filtern lässt sie sich nach Art (Push, Pull, Beine, Laufen …) und
nach Muskelgruppe, etwa um zu sehen, wann das letzte Beintraining war.

Abgeholt wird beim Öffnen der Übersicht oder des Reiters, höchstens alle
zehn Minuten, und über ↻ jederzeit. Der letzte Stand bleibt auf dem Gerät
gespeichert und ist auch ohne Netz zu sehen.

## Wo das Projekt liegt — und warum nicht in „Dokumente"

Der Ordner liegt unter `~/stundenplan-dashboard`. In `~/Documents` liegt nur
eine Verknüpfung darauf.

Das hat einen Grund: macOS schützt `Dokumente`, `Schreibtisch` und
`Downloads`. Ein Programm, das *du* startest, darf dort lesen — ein
Hintergrund-Job, den launchd startet, nicht. Lag das Projekt in `Dokumente`,
scheiterte der Job mit `Operation not permitted`. Die Alternative wäre,
`/usr/bin/python3` pauschal Festplattenvollzugriff zu geben — ein deutlich
zu großer Hammer für einen Stundenplan.

Wenn du den Ordner verschiebst, danach einmal
`bash benachrichtigung-einschalten.sh` neu ausführen: der Hintergrund-Job
merkt sich den vollen Pfad.

## Die zwei Ansichten

**Modulnotizen (seit 14.10.2026).** „+ Notiz“ an einer Vorlesung legt eine
kurze Notiz zum ganzen Modul an: eine Zeile, kein Titel, kein Häkchen. Sie
steht an jeder Vorlesung dieses Moduls, in der Liste, im
Kalenderkästchen (mit ✎), im Terminfenster und unter „Heute“, aber
**nicht** im Reiter Notizen. In der Liste gibt es den Knopf im
Bearbeiten-Modus und im Tagesfenster, im Kalender im Terminfenster. Nach
dem Hinzufügen bleibt das Feld offen für die nächste; leer abschicken
oder Esc schließt es. × löscht.

Vorher gab es zwei Knöpfe, „+ Notiz“ (an genau dieser Vorlesung) und
„+ Notiz zum Modul“, und beide legten eine Notiz im Notizbuch an. Sie
sind zu diesem einen zusammengelegt. Notizen aus dem Notizbuch, die mit
einem Termin oder Modul verknüpft sind, stehen weiter im Terminfenster.

Gespeichert als eigene Art `modulnotiz` mit `fach` (der Titel des
Termins) und `inhalt`; ältere Fassungen heben sie beim Abgleich
unverändert auf.

**Wochentagsfarben in der Liste (seit 05.10.2026).** Jeder Wochentag hat
eine feste Farbe: Mo blau, Di lila, Mi grün, Do orange, Fr pink, Sa
türkis, So indigo. Sie färbt den Streifen links an der Tageskarte, den
Kopf (getönt) und die Datumskachel. Heute erkennt man zusätzlich am
blauen Rahmen. Die Klasse `tag-wt-N` (N wie `getDay()`) setzt
`tagKarteBauen()`.

**Ganztägiges im Kalender (seit 05.10.2026).** Die Ganztagszeile ist ein
eigenes kleines Raster über den Tagesspalten. Ein mehrtägiger Termin ist
ein einziger Balken über seine Tage (Urlaub, Prüfungszeitraum), mit Titel
in bis zu zwei Zeilen (Handy: drei) und darunter Zeitspanne bzw. Ort.
Was nicht nebeneinander passt, liegt in Bahnen übereinander: erst die
längsten Termine, dann eintägige, dann To-dos. Geht ein Termin über den
Wochenrand hinaus, fehlt dort die Rundung. `ganztagsZeileBauen()` baut die
Zeile, Abschnitt 18 in `tests/test_ansicht.js` prüft die Bahnen.

**Alles auf einen Blick.** Die Stundenhöhe ist nicht mehr fest. Nach dem
Zeichnen misst `kalenderHoeheAnpassen()`, wo das Zeitraster anfängt (also
nach Kopf, Wochenleiste und der je nach Woche verschieden hohen
Ganztagszeile) und wo unten die Reiterleiste beginnt, und teilt den Rest
durch die Stunden. Grenzen: Handy 30 bis 48, Rechner 34 bis 64 Bildpunkte
pro Stunde. Wird das Fenster höher oder niedriger, zeichnet der Kalender
neu.

Im **Kalender** öffnet ein Tippen auf einen Tag (oben im Kopf oder in der
Ganztagszeile) das Tagesfenster. Darin steht genau die Karte, die die Liste
für diesen Tag zeigt, mit allen Knöpfen: + To-do, + Termin, und an jedem
Termin + Notiz und + To-do. Ein To-do im Kalender antippen öffnet es dort
zum Bearbeiten. Ein Termin im Kalender antippen öffnet das Terminfenster; dort
stehen dieselben Knöpfe (+ Notiz, + To-do bzw. To-do bearbeiten), und ein
vorhandenes To-do lässt sich direkt abhaken. Bearbeitet wird im
Tagesfenster, man bleibt also im Kalender. Beide Ansichten bauen die Tageskarte mit derselben Funktion
`tagKarteBauen()`, damit sie nicht wieder auseinanderlaufen. Im
Bearbeiten-Modus trägt jeder Tag im Kalender ein kleines Plus.

In den Kalenderkästchen fehlt die Modulnummer („Schlüsselkompetenzen V“
statt „34 - Schlüsselkompetenzen V“), sonst bliebe in den schmalen Spalten
vom Namen nichts übrig.

Im **Kalender** stehen immer alle sieben Tage, Samstag und Sonntag auch
dann, wenn dort nichts eingetragen ist. In der **Liste** fehlen leere
Wochenenden weiterhin, dort wären sie nur zwei Zeilen „Keine
Veranstaltung“.

In der **Liste** steht in der laufenden Woche immer der heutige Tag oben.
Die vergangenen Tage dieser Woche sind eingeklappt; ein Knopf darüber holt
sie zurück („▸ 2 vergangene Tage dieser Woche anzeigen"). In anderen Wochen
ist nichts eingeklappt — wer zurückblättert, will ja gerade das Vergangene
sehen. „Heute" klappt wieder zu. Im **Kalender** bleibt alles, wie es ist:
dort stehen die Tage nebeneinander und kosten keinen Platz nach unten.


Oben rechts schaltest du um; die Wahl bleibt im Browser gespeichert.

- **Liste** — ein Kasten je Tag, Termine untereinander. Auf dem Handy am
  angenehmsten und gut zum schnellen Nachschauen.
- **Kalender** — Tage als Spalten, Uhrzeit senkrecht. Die Höhe eines
  Kästchens entspricht der Dauer, dadurch sieht man Lücken und lange Blöcke
  sofort. Ein roter Strich zeigt „jetzt".

In **jedem** Kästchen steht die Uhrzeit, und zwar als erste Zeile. Das war
zwischenzeitlich anders — die Idee war, den knappen Platz lieber dem Raum zu
geben, weil man die Zeit ja an der Achse ablese. Stimmt aber nicht: die
Rasterlinien liegen im Stundentakt, und ob ein Termin um 9:45 oder 10:00
beginnt, sieht man daran nicht. Die Mindesthöhe eines Kästchens ist deshalb
so gewählt, dass Uhrzeit und Titel immer hineinpassen.

Beide zeigen dieselbe Woche; die Pfeile gelten für beide.

**Gleichzeitige Termine** stehen im Kalender nebeneinander statt
übereinander; `spaltenVerteilen()` in `app.js` erledigt das.

Aktuell überlappt in Friedrichs Plan nichts mehr — die Fälle waren genau die
parallelen Gruppen TM+HD/TM+SP, und TM+HD ist ausgeblendet. Die Logik bleibt
trotzdem drin: nächstes Semester oder bei einem zusätzlichen Wahlpflichtfach
tritt der Fall wieder auf, und ohne die Aufteilung läge ein Termin unsichtbar
unter dem anderen. Geprüft wird sie mit erfundenen Terminen, nicht mit dem
echten Plan — sonst würde der Test stillschweigend nichts mehr messen.

## Kurznotizen und To-dos

Zu jedem Termin lässt sich ein kurzer Text hinterlegen: „heute online",
„Abgabe bis Freitag", „fällt aus" — alles, was nicht im HWR-System steht.
Eine Zeile lang, abhakbar, und sie steht im Kalenderkästchen. Das ist die
**Kurznotiz**; die längeren Notizen stehen im [Notizbuch](#das-notizbuch).

**Angelegt** wird sie im Plan über den Knopf **Bearbeiten**. Erst dann
erscheinen unter jedem Termin zwei Knöpfe. Das ist Absicht: bei 133
Terminen stünden sonst über zweihundert Knöpfe herum, für eine Handvoll
Einträge. Vorhandenes ist immer sichtbar und immer anklickbar, auch ohne
Bearbeiten-Modus.

| Knopf | legt an |
|---|---|
| **+ To-do** | die Kurznotiz: eine Zeile, abhakbar, steht im Kalenderkästchen und im Reiter To-dos |
| **+ Notiz** | eine Notiz im Notizbuch, gleich mit diesem Termin verknüpft: langer Text, kein Häkchen |

Bis zum 22.09.2026 stand dort ein einziger Knopf, und der hieß „+ Notiz",
legte aber die Kurznotiz an — man drückte auf „Notiz" und bekam ein To-do.
Solange es nur eine Sorte gab, fiel das nicht weiter auf; seit es das
Notizbuch gibt, sind es zwei Dinge und brauchen zwei Knöpfe.

Notizen aus dem Notizbuch, die an **genau diesem Termin** hängen, stehen in
der Liste als kleine Marke darunter und öffnen sich per Klick. Modulweite
Notizen bleiben dort draußen: sie gelten für alle Termine des Fachs und
stünden sonst unter jeder einzelnen Vorlesung — bei zwanzig Terminen
zwanzigmal derselbe Text. Im Fenster eines angetippten Termins stehen sie
dagegen mit dabei, dort wiederholt sich nichts.

Innerhalb jeder Zeitgruppe stehen sie **streng nach Datum und Uhrzeit**;
ein Stern zieht nichts mehr nach vorn (seit 02.10.2026).

**Gesammelt** werden sie im Reiter **To-dos**, und zwar nach Zeit sortiert
in Fächern:

| Fach | Was hineinkommt |
|---|---|
| **Überfällig** | Datum liegt vor heute, noch nicht abgehakt — rot |
| **Heute** | |
| **Morgen** | |
| **Diese Woche** | ab übermorgen bis Sonntag |
| **Nächste Woche** | Montag bis Sonntag darauf |
| **Später** | alles danach |
| **Ohne Termin im Plan** | Notizen, deren Vorlesung die HWR entfernt hat |
| **Erledigt** | zugeklappt, aufklappbar |

Eine flache Datumsliste war ab einem Dutzend Einträgen unübersichtlich: man
sah nicht mehr, was drängt. Vor allem Überfälliges ging unter — es stand zwar
oben, hob sich aber nicht ab.

„Diese Woche" wird von **heute** aus gerechnet, nicht ab Montag. Am Freitag
heißt „diese Woche" noch Samstag und Sonntag; die Tage davor stehen unter
Überfällig, wo sie hingehören.

Wichtiges steht innerhalb seines Fachs oben. Nicht darüber hinaus: eine
wichtige Aufgabe in drei Wochen soll nicht über dem stehen, was heute
ansteht.

Die Fachüberschriften kleben beim Scrollen oben fest, damit man bei zwanzig
Aufgaben nicht die Orientierung verliert. Bearbeiten geht dort genauso wie
im Plan.

Darunter stehen die **Hinweise aus dem Stundenplan** — Termine, bei denen die
HWR selbst etwas vermerkt hat (ONLINE, Klausur, Exkursion). Die sind
zusammengefasst: der 4. September besteht aus sechs Zeitblöcken, die alle
„online" sind, und steht deshalb als **eine** Zeile da statt als sechs.

**Wichtiges markieren.** Im Bearbeitungsfeld gibt es einen Haken „★ Wichtig".
Markierte Einträge stehen im To-do-Bereich ganz oben, bekommen einen Stern
und eine rote statt violette Kennfarbe. Beim Abhaken verlieren sie die
Hervorhebung wieder — eine erledigte Aufgabe soll nicht so laut dastehen wie
eine offene.

**Im Kalender** erscheinen freie Aufgaben in einer schmalen Ganztagszeile
zwischen Tageskopf und Zeitraster. Sie haben keine Uhrzeit; sie ins Raster zu
setzen wäre erfunden. Die Zeile taucht nur auf, wenn in der Woche wirklich
etwas liegt. Bei Vorlesungen mit Notiz steht ein ✎ im Terminkästchen —
beziehungsweise ein ★, wenn die Notiz als wichtig markiert ist.

### Platz im Kalenderraster

Ein 45-Minuten-Kästchen ist keine 50 Bildpunkte hoch, und auf dem iPhone
teilen sich fünf Spalten 375 Bildpunkte Breite. Da passt nicht alles hinein.
Drei Regeln teilen den Platz auf:

1. **Umbrochen wird an Wortgrenzen, mit Trennstrich.** Vorher stand im CSS
   `overflow-wrap: anywhere`, das trennt an beliebiger Stelle — heraus kam
   „Schlüsselkompete / nzen V". Jetzt sorgen `break-word` und `hyphens: auto`
   für „Schlüsselkompeten-zen V".
2. **Was nicht mehr hineinpasst, endet mit drei Pünktchen** statt waagerecht
   durchgeschnitten zu werden. Wie viele Zeilen erlaubt sind, **misst der
   Browser** — `kalenderTexteAnpassen()` in `app.js` fragt nach den
   tatsächlichen Höhen, statt sie im JavaScript nachzubauen. Ein erster
   Versuch mit fest eingetragenen Zeilenhöhen vergaß die Raum- und
   Hinweiszeile unter dem Titel: zwölf von achtzehn Kästchen liefen unten
   über.
3. **Rangfolge bei Platzmangel:** Uhrzeit und zwei Titelzeilen bleiben immer,
   danach weicht der Raum, dann der HWR-Hinweis. Passt die Zeitspanne nicht
   in die Spaltenbreite, bleibt nur die Anfangszeit stehen — „08:00–09:3"
   sieht aus wie eine Angabe und ist doch keine.

**Ein Tippen auf ein Kästchen zeigt alles**: vollständiger Titel, Zeit, Raum,
Dozent, Gruppe, HWR-Hinweis, deine Notiz. Am Rechner half bisher der
Hinweistext beim Überfahren mit der Maus — auf dem Handy gibt es den nicht,
und damit war die Kalenderansicht dort halb blind.

### To-dos ohne Vorlesung

„Bibliotheksbuch zurückgeben" hängt an keinem Termin. So etwas legst du im
Reiter **To-dos** über **+ Neues To-do** an, oder im Plan über *Bearbeiten*
→ **+ To-do für diesen Tag**. Sie haben einen Tag, aber keine Uhrzeit, und
stehen im Plan unten im jeweiligen Tageskasten.

Beim Fälligkeitsdatum stehen vier Knöpfe: **Heute**, **Morgen**,
**Übermorgen**, **Nächster Montag**. Ein Datumsfeld ist auf dem Handy drei
Drehrädchen, und „morgen" ist das, was man in neun von zehn Fällen meint —
dafür sollte man nicht durch einen Kalender blättern müssen.

„Nächster Montag" heißt immer der **kommende**, nie heute. Steht man an
einem Montag und tippt darauf, ist eine Aufgabe für heute nicht gemeint;
dafür gibt es den Knopf daneben.

Sie brauchen einen **eigenen Speicher** (`stundenplan.aufgaben`) und nicht
bloß einen weiteren Eintrag bei den Notizen: eine Notiz gehört zu genau einem
Termin, an einem Tag können aber beliebig viele davon liegen — deshalb eine
Liste statt einer Zuordnung. Ihre Kennungen beginnen mit `eigen-`, dadurch
lassen sie sich überall von den HWR-Terminen (`sked.de…`) unterscheiden.

Liegt an einem Samstag oder Sonntag ein To-do, wird dieser Tag im Plan
angezeigt, obwohl dort keine Vorlesung ist — sonst käme man nicht daran.

#### Im Code heißt es weiter „Aufgabe"

Auf dem Bildschirm steht seit dem 22.09.2026 überall **To-do**; im Code
heißt dasselbe Ding weiter `aufgabe` — `SPEICHER_AUFGABEN`,
`aufgabeSetzen()`, die Vorsilbe `eigen-` und das Feld `"art": "aufgabe"`
im Abgleich.

Das ist Absicht. Den Code umzubenennen hieße, auch `"art": "aufgabe"` zu
ändern, und dieses Wort steht in der Ablage bei Supabase, auf jedem deiner
Geräte und in jeder Sicherung. Ein Umbenennen wäre eine Stunde Arbeit, ein
Wanderungsschritt für vorhandene Einträge und ein Risiko — für null
Gegenwert. Die Beschriftung zu ändern kostet nichts.

Abschnitt 9 von `tests/test_ansicht.js` prüft die eine Richtung, auf die es
ankommt: dass auf dem Bildschirm nirgends mehr „Aufgabe" steht. Bezeichner
wie `data-aufgabe-neu` werden vor dem Vergleich herausgeschnitten — sie
sind Code, kein Text.

Gespeichert wird nach der **Termin-Kennung** (`sked.de1200291`), nicht nach
Datum und Uhrzeit. Dadurch bleibt die Notiz am Termin kleben, auch wenn der
Raum wechselt oder die Vorlesung verschoben wird.

**Zwei Grenzen, die man kennen muss:**

- Die Notizen liegen im Browser, nicht in einer Datei. Was du am Mac
  schreibst, steht **nicht** auf dem iPhone und umgekehrt. Für einen Abgleich
  bräuchte es einen Server mit Anmeldung.
- iOS-Safari räumt den Speicher von Webseiten auf, die sieben Tage lang nicht
  benutzt wurden. Als Web-App auf dem Home-Bildschirm passiert das in der
  Praxis selten, garantiert ist es aber nicht. Für „Abgabe nächste Woche"
  taugt es, für die einzige Kopie einer wichtigen Information nicht.

Sie landen bewusst **nicht** in `daten/meine-termine.ics`: die Datei wird bei
jedem Abgleich neu geschrieben, eine Notiz darin wäre sofort wieder weg.

## Auf mehreren Geräten

Notizen und Aufgaben lagen anfangs nur im Browser des jeweiligen Geräts. Was
am Laptop eingetragen wurde, kannte das Handy nicht. Seit dem Geräteabgleich
sehen beide dasselbe.

**Einrichten** über das ⚙ oben rechts. Auf dem ersten Gerät „Abgleich
einschalten" — dabei entsteht ein 25-stelliger Code. Auf jedem weiteren Gerät
denselben Code eintragen, oder bequemer: „Link kopieren", sich den Link selbst
schicken und antippen.

Beim Verbinden werden die Einträge beider Geräte **zusammengeführt**. Es geht
nichts verloren, auch nicht, wenn auf beiden schon etwas stand.

**Der Code ist der Schlüssel.** Bewahr ihn auf, etwa im Passwortspeicher. Wer
ihn hat, sieht deine Notizen — und ohne ihn kommst du an die abgelegten
Einträge nicht mehr heran, falls ein Browser einmal geleert wird.

### Warum kein Login

Die Seite liegt öffentlich auf GitHub. Der Zugangsschlüssel zur Ablage steht
damit für jeden lesbar im Quelltext — so ist er auch gedacht. Er allein gibt
aber nichts frei:

- Die Tabelle liegt in einem Datenbankschema, das die Web-Schnittstelle gar
  nicht veröffentlicht. Direkt ansprechen lässt sie sich nicht.
- Erreichbar ist sie nur über zwei Funktionen, und die verlangen deinen Code.
  Der steht nirgends im Quelltext, sondern nur auf deinen Geräten.
- 25 Stellen aus einem Alphabet ohne verwechselbare Zeichen sind rund 124 Bit.
  Raten scheidet aus.

Der Vorteil gegenüber einer richtigen Anmeldung: kein Passwort, keine
Bestätigungsmail, nichts zu tippen außer einmal pro Gerät.

### Wenn der Code wechselt

Am 05.10.2026 wurde der Abgleich neu eingerichtet, und es entstand ein
neuer Code (neuer Raum, alle Einträge zusammengeführt). Zwei Dinge hingen
aber am alten Code und fielen still aus: die Freigabe für den Reiter
Training (`sync.training_zugang`) und die Anmeldung der Geräte für
Benachrichtigungen (`sync.push_geraete`). Erinnerungen aus dem neuen Raum
kamen dadurch nicht an, die Abendübersicht kam aus dem alten Stand.
Behoben am 14.10.2026: der neue Raum ist freigegeben (der alte bleibt es
auch), die drei Geräte hängen am neuen Raum.

Damit das nicht wieder passiert:
- `Melden.nachziehen()` merkt sich, unter welchem Code das Gerät für
  Benachrichtigungen angemeldet ist, und meldet es beim Start und nach
  jedem Codewechsel still unter dem neuen an.
- Ein gemerktes „kein Trainingszugang“ gilt nur für den Code, mit dem es
  kam. Bei einem anderen Code fragt die App sofort neu.
- Die Trainings-Freigabe selbst muss nach einem Codewechsel weiterhin von
  Hand für den neuen Raum eingetragen werden (Absicht: sie gibt
  Gymbro-Daten frei, das soll keine App von sich aus tun können).

### Warum zusammenführen und nicht überschreiben

Der naheliegende Weg wäre „wer zuletzt speichert, gewinnt". Der verliert aber
Daten: schreibst du am Laptop eine Notiz, während das Handy noch den alten
Stand hat, würde der nächste Handy-Stand deine Notiz auslöschen — lautlos.

Deshalb wird pro **Eintrag** entschieden, nicht pro Gesamtstand. Jede Notiz
und jede Aufgabe trägt einen eigenen Zeitstempel; beim Zusammenführen gewinnt
die jüngere Fassung. Zwei Geräte können gleichzeitig etwas eintragen, ohne
sich gegenseitig zu löschen.

Damit die Zeitstempel vergleichbar sind, holt sich jedes Gerät bei jedem
Abgleich die Uhrzeit des Servers und rechnet seinen eigenen Uhrenversatz
heraus. Ohne das gewänne schlicht das Gerät, dessen Uhr am weitesten vorgeht.

**Löschen** braucht einen eigenen Eintrag — einen Grabstein. Ohne ihn wäre
„hier steht nichts" nicht von „davon weiß ich noch nichts" zu unterscheiden,
und eine gelöschte Aufgabe käme beim nächsten Abgleich vom anderen Gerät
zurück. Grabsteine verfallen nach 120 Tagen; das deckt auch die
Semesterferien ab.

**Gleichzeitiges Schreiben** fängt eine Fassungsnummer ab. Wer mit einem
veralteten Stand schreiben will, wird abgewiesen und bekommt den aktuellen
Stand mitgeliefert, führt zusammen und versucht es erneut.

### Wann abgeglichen wird

- beim Öffnen der App
- sobald du sie wieder in den Vordergrund holst (der wichtigste Fall: genau
  dann hast du gerade am anderen Gerät etwas eingetragen)
- 1,2 Sekunden nach einer Eingabe
- alle 90 Sekunden, solange die App offen und sichtbar ist
- wenn das Netz zurückkommt

Ohne Netz funktioniert alles weiter, nur eben lokal. Der nächste Abgleich
holt es nach.

## Benachrichtigungen

Bisher stand eine Änderung nur im Dashboard – man musste sie also
nachschlagen, um sie zu erfahren. Genau das sollte das Projekt eigentlich
abschaffen. Jetzt meldet sich die App von selbst: Ausfall, Raumwechsel,
verschobene Zeit, neuer Termin.

**Einrichten** über das ⚙ oben rechts, unter dem Geräteabgleich. Voraussetzung
ist ein eingerichteter Gerätecode – die Anmeldung hängt daran, sonst könnte
sich jeder eintragen, der die Seite findet.

**Auf dem iPhone geht das nur als App vom Home-Bildschirm.** Im normalen
Safari-Tab gibt es keine Benachrichtigungen, und Safari sagt auch nicht warum.
Deshalb prüft `melden.js` das vorher und schreibt den Grund hin, statt einen
Knopf zu zeigen, der nichts tut.

Ein **Probeknopf** verschickt eine Testmeldung über denselben Weg wie der
Ernstfall – über Supabase und Apples Push-Dienst, nicht als lokale Attrappe.
Sonst wüsste man erst beim nächsten echten Ausfall, ob die Kette hält.

### Der Weg einer Meldung

```
abgleich.py  findet eine Änderung in einem belegten Fach
   ↓  schreibt meldung.json (außerhalb des veröffentlichten Ordners)
GitHub-Automatik  hängt das Geheimnis an und ruft Supabase auf
   ↓
Edge Function  verschlüsselt und übergibt an Apples Push-Dienst
   ↓
iPhone  weckt sw.js, das die Mitteilung anzeigt
```

Der Versand steht im Arbeitsablauf **ganz am Ende, nach dem Hochladen**.
Sonst käme die Mitteilung an, während GitHub Pages noch den alten Stand
ausliefert – man tippt sie an und sieht den Raum von gestern.

### Was wo liegt

| Geheimnis | Wo | Wozu |
|---|---|---|
| VAPID-Schlüssel (öffentlich) | `melden.js`, im Quelltext | Damit weiß der Browser, wem er Meldungen abnimmt |
| VAPID-Schlüssel (privat) | Edge Function bei Supabase | Unterschreibt jede Meldung |
| Melde-Geheimnis | GitHub Actions Secrets | Nur damit darf die Automatik Meldungen auslösen |
| Gerätecode | Nur auf deinen Geräten | Bestimmt, welche Geräte beliefert werden |

Fehlt das Melde-Geheimnis in den Secrets, überspringt die Automatik den
Versand mit einem Hinweis im Protokoll, statt zu scheitern. Der Stundenplan
ist wichtiger als die Mitteilung darüber.

### Warum der Service Worker nichts zwischenspeichert

`sw.js` behandelt nur Benachrichtigungen – kein `fetch`-Zuhörer, kein
Zwischenspeicher. Das ist Absicht: dieses Projekt hat schon einmal einen
halben Tag damit verbracht, dass GitHub Pages Dateien zehn Minuten behalten
darf und Handy und Laptop verschiedene Fassungen zeigten. Dagegen steht die
Versionsprüfung in `app.js`. Ein zweiter Zwischenspeicher mit eigenen Regeln,
den man nur über den Service Worker wieder loswird, würde das untergraben –
und der Fehler wäre schwer zu finden, weil ein Neuladen nicht hilft.

Aus demselben Grund bekommt `sw.js` als einzige Datei **keine Versionsnummer**
an die Adresse: ein Service Worker wird über seinen Pfad angemeldet, und mit
wechselndem `?v=…` wäre es bei jeder Veröffentlichung ein anderer.

## Claude als Assistent (Connector, seit 19.10.2026)

Der Planer ist ein **eigener Connector für Claude**. Über Friedrichs
Claude-Pro-Abo (Browser, Mac, iPhone-App, auch per Sprache) kann Claude im
Planer lesen und anlegen: „Leg mir für Donnerstag ein To-do an“, „Notiz zu
Controlling: Laptop mitbringen“, „Was steht morgen an?“. Keine API-Kosten.

**Adresse:** `https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/planer-mcp`
(Quelltext `supabase/functions/planer-mcp/index.ts`, ohne Geheimnisse).

**Werkzeuge (17):** lesen: Überblick, Termine, To-dos, Notizen, Module,
Einkaufszettel, Gedächtnis · anlegen: To-do, Termin, Notiz, Modulnotiz,
Einkauf, Gedächtnis, abhaken · ändern/löschen (als zerstörerisch markiert,
Claude fragt immer nach): To-do ändern, Termin ändern, Eintrag löschen.
HWR-Termine sind nicht änderbar. Die Arbeit aus dem Uni-Plan kennt der
Server nicht.

**Anmeldung:** OAuth 2.1 mit dynamischer Registrierung und PKCE, wie Claude
es verlangt (feste Kopfzeilen sind laut Anthropic noch Beta für wenige
Organisationen, Geheimnisse in der Adresse rät Anthropic ab). Registrieren
darf sich nur, wer als Rücksprung `claude.ai`/`claude.com` (oder localhost)
angibt. Die Anmeldeseite ist `verbinden.html` auf GitHub Pages, weil
Supabase auf seiner Adresse keine Webseiten ausliefert: ein Klick, wenn
der Planer im selben Browser eingerichtet ist, sonst der 8-stellige
Verbindungscode aus ⚙ → Claude (10 Minuten gültig, einmal benutzbar).
Gespeichert werden nur SHA-256-Prüfsummen von Codes und Schlüsseln.
Zugelassen sind nur Räume in `sync.mcp_zugang`; nach einem Codewechsel
muss der neue Raum dort eingetragen werden.

**Schreiben:** dieselbe Form wie der Geräteabgleich (`{ v: 2, eintraege }`,
`geaendert` in ms), mit Fassungsprüfung und bis zu vier Versuchen. Die
Geräte übernehmen es beim nächsten Abgleich.

**Gedächtnis:** Einträge der Art `gedaechtnis` (Text in `inhalt`), die
Claude anlegt, wenn Friedrich etwas Dauerhaftes über sich sagt. In ⚙ →
Claude zu sehen und mit × zu löschen.

**Tests:** `tests/test_planer_mcp.py` prüft von außen (kein Zugriff ohne
Anmeldung, keine fremden Registrierungen, fremde Codes 403, Datenbank-
funktionen gesperrt). Der volle Ablauf (Registrieren, Anmelden mit
Verbindungscode, PKCE, alle Werkzeuge, Erneuern, Trennen) wurde am
19.10.2026 mit einem Testraum durchgespielt und der Testraum danach gelöscht.

## Post: alle Postfächer im Planer (seit 14.10.2026, IMAP seit 26.12.2026)

Alle Mails aus Gmail, dem HWR-Postfach und dem Family-Postfach stehen
im Planer: als Karte „Post“ auf der Übersicht (Wichtiges und Uni) und im
Fenster „Alle“ (alles der letzten 30 Tage, filterbar nach Gruppe und
Postfach). Noten, Fristen und persönlich Wichtiges kommen sofort als
Benachrichtigung aufs Handy.

```
Gmail · HWR · Family  (IMAP, nur lesend: EXAMINE + BODY.PEEK)
   ↓  alle 5 Min. pg_cron "post-abholen" (Minute 2, 7, 12 …)
Edge Function "post-abholen"
   ↓  Claude sortiert: noten · fristen · privat · uni · unwichtig
   ↓  + ein Satz je Mail; melden ja/nein
sync.post_eintraege (Kopfdaten + Satz, 30 Tage)   → stundenplan-melden (Push)
   ↓
Edge Function "post" (nur lesen, mit Gerätecode, nur Räume in sync.post_zugang)
   ↓
Planer: Karte „Post“ und Fenster „Alle“
```

**Entscheidungen vom 26.12.2026:** Abgeholt wird auf dem Server, nicht
über eine Weiterleitung an Gmail. Gespeichert werden nur Postfach,
Absender, Betreff, Zeit, Gruppe, Link und Claudes Satz, 30 Tage, kein
Mailtext (der geht nur an Claude: Kopf und die ersten 1500 Zeichen).
Gemeldet werden nur Noten, Fristen und persönlich Wichtiges, nie Uni-
Rundmails oder Unwichtiges. Das HWR-Postfach wird mit dem zentralen
HWR-Passwort abgeholt (das Risiko ist bekannt, siehe unten).

**Nur lesend:** Die Funktion öffnet den Posteingang mit `EXAMINE` und
holt Mails mit `BODY.PEEK` – nichts wird als gelesen markiert,
verschoben oder gelöscht. Gemerkt wird je Postfach nur die letzte UID
(`sync.post_stand`), keine Passwörter.

### Einrichten

Alles steht als **Supabase-Secret** (Dashboard → Edge Functions →
Secrets), nie im Repository oder in einem Chat. Je Postfach ein Kürzel:

| Secret | Gmail | HWR | Family |
|---|---|---|---|
| `POST_<K>_BENUTZER` | volle Gmail-Adresse | `s_…` (ohne @…) | Anmeldename beim Anbieter |
| `POST_<K>_PASSWORT` | **App-Passwort** (16 Zeichen) | HWR-Passwort | Passwort |
| `POST_<K>_SERVER` | – (imap.gmail.com) | – (imap.stud.hwr-berlin.de) | IMAP-Server des Anbieters |
| `POST_<K>_NAME` | freiwillig | freiwillig | freiwillig (Standard „Family“) |
| `POST_<K>_WEBMAIL` | – (Link öffnet Gmail) | freiwillig, z. B. Webmail-Adresse | freiwillig |

Dazu `ANTHROPIC_API_KEY` (Claude) und freiwillig `POST_MODELL`.
`POST_<K>_PORT` nur, wenn der Server nicht 993 nutzt (nur TLS, kein
STARTTLS).

- **Gmail:** In Google zuerst die Bestätigung in zwei Schritten
  einschalten, dann unter myaccount.google.com/apppasswords ein
  App-Passwort „Planer“ anlegen. IMAP ist in Gmail seit 2025 immer an.
  Das App-Passwort lässt sich dort jederzeit widerrufen.
- **HWR:** Das HWR-Passwort ist das zentrale (Moodle,
  Prüfungsverwaltung). App-Passwörter gibt es nicht, und die
  IT-Richtlinien der HWR verbieten womöglich, es in einem fremden Dienst
  zu hinterlegen – Friedrichs Entscheidung, auf eigenes Risiko. Nach
  jedem Passwortwechsel bei der HWR `POST_HWR_PASSWORT` neu setzen. Bis
  dahin zeigt die App „Anmeldung abgelehnt“, und die Funktion versucht es
  nur alle 6 Stunden, damit das Konto nicht gesperrt wird.
- **Family:** IMAP-Server steht in den Hilfeseiten des Anbieters
  (oft `imap.<domain>` oder der Server des Hosters).

Ein neues Postfach wird beim nächsten Lauf erkannt. Beim ersten Lauf
holt die Funktion die Mails der letzten drei Tage (höchstens 15) und
meldet davon nichts – sonst gäbe es beim Einrichten einen Schwall.

### Kosten und Modell

Standard ist `claude-opus-5-6` (braucht 30 Tage Datenaufbewahrung bei
Anthropic). Alle neuen Mails eines Laufs gehen in einem Aufruf an
Claude (niedriger Aufwand, feste JSON-Form). Bei 30 bis 50 Mails am Tag
grob 5 bis 10 € im Monat; mit `POST_MODELL=claude-haiku-5-5` deutlich
unter 1 €. Ohne Schlüssel sortieren feste Stichwort-Regeln (dann ohne
Satz).

### Ansicht in der App (neu seit 29.12.2026)

- **Postfächer filtern:** Alle, Gmail, Uni, Family, in der Karte auf der
  Übersicht und im Fenster. Namen, Symbole und Reihenfolge stehen in
  `POST_KONTEN` (`app.js`). Die Zahl zählt Ungeöffnetes der letzten sieben
  Tage ohne Sonstiges (`postIstNeu`).
- **Alle gelesen:** setzt die Zahl auf null, für das gewählte Postfach oder
  unter „Alle“ für alle. Direkt danach geht es rückgängig. Gemerkt wird das
  nur auf dem jeweiligen Gerät, im Postfach bleibt die Mail ungelesen.
- **Zeilen:** Symbol der Gruppe, Absender, Claudes Satz, rechts ein Symbol
  für das Postfach. Den Betreff zeigt die Zeile nur, solange es keinen Satz
  gibt. Je Tag eine Karte, Sonstiges liegt darin eingeklappt.
- **Ganze Mail:** Antippen holt sie frisch per IMAP (Funktion `post`,
  Aktion `mail`), nur lesend. Der Text wird weiterhin nirgends gespeichert,
  auch nicht auf dem Gerät. Holen lässt sich nur, was in der eigenen Liste
  steht. Archivierte oder gelöschte Mails liegen nicht mehr im Posteingang
  und lassen sich nicht mehr ganz anzeigen.
- **Fremdes HTML** läuft in einem `iframe` mit `sandbox` ohne Skripte, wird
  vorher bereinigt (`postHtmlEntschaerfen`) und darf nichts nachladen.
  Bilder aus dem Netz kommen erst nach „Bilder laden“, weil Absender daran
  sehen, dass die Mail geöffnet wurde.

`post` braucht beim Aufspielen `imap.js` und `mime.js` aus `post-abholen`
neben der `index.ts`. Am 29.12.2026 liegen dort um Kommentare und
ungenutzte Teile gekürzte Fassungen. `post-abholen` selbst läuft noch mit
dem Stand davor; das Herausziehen von `oeffnen()` ändert daran nichts.

### Ohne API-Guthaben: nachsortieren über das Claude-Abo (seit 29.12.2026)

Friedrich nutzt keinen `ANTHROPIC_API_KEY`. Beim Abholen sortieren deshalb
die Stichwort-Regeln, und gemeldet wird, was sie als Note oder Frist
erkennen. Täglich um 9, 14 und 19 Uhr geht eine geplante Cloud-Aufgabe in
Claude („Post im Planer nachsortieren“, Haiku 5.5, zählt aufs Pro-Abo) die
neuen Einträge durch und setzt Gruppe und Satz.

- Sie bekommt nur den Planer-Connector, mit `post_neue_lesen` und
  `post_einordnen` (in `planer-mcp`). Kein Zugriff auf Postfächer.
- Sie sieht nur Absender und Betreff, der Mailtext wird nicht gespeichert.
- Jede Mail wird genau einmal eingeordnet (Spalte `geprueft`).
- Was sie als Note, Frist oder persönlich wichtig einordnet, meldet die
  Datenbank danach aufs Handy (`post_wichtiges_melden`): eine Mail einzeln,
  mehrere als eine gemeinsame Meldung, keine Mail zweimal. Das
  Melde-Geheimnis dafür liegt im Supabase-Vault unter `stundenplan_melden`.
- Datenbank: `supabase/post_nachsortieren.sql`.
- Verwalten: claude.ai/code/routines

### Robust

- Scheitert Claude vorübergehend (429/5xx), wird nichts gespeichert und
  der Stand nicht weitergerückt; der nächste Lauf versucht es erneut.
  Wartet eine Mail schon eine halbe Stunde, sortieren die Regeln.
- Abgelehnt (Sicherheitsfilter) springt serverseitig ein anderes Modell
  ein; sonst sortieren die Regeln.
- Ein Postfach, das klemmt, hält die anderen nicht auf. Die App zeigt
  den Fehler unter „Alle“ und als Hinweis auf der Karte.
- `sync.post_lauf` sperrt für 4 Minuten, damit sich zwei Läufe nicht
  überholen. Mails älter als 6 Stunden melden nicht mehr.

### Geheimnisse der Funktion

`supabase/functions/post-abholen/geheim.ts` liegt **nicht** im
Repository (steht in `.gitignore`). Darin das Geheimnis, mit dem sich
der Cron-Job ausweist, und das Melde-Geheimnis für `stundenplan-melden`.
Wer die Funktion neu hochlädt, nimmt die Datei aus dem bisherigen Stand
(Dashboard → Edge Functions → post-abholen → Code).

### Tests

`tests/test_post_abholen.js` prüft ohne Netz: Mails entschlüsseln
(Zeichensätze, mehrteilig, abgeschnitten), IMAP gegen einen
Spielzeug-Server (nur `EXAMINE`/`BODY.PEEK`, die `n:*`-Falle, Stand,
neue UIDVALIDITY, falsches Passwort, Umlaute im Passwort) und die
Regeln fürs Melden. `tests/test_post.py` prüft am echten Server, dass
fremde Codes nichts lesen, niemand ohne Geheimnis abholen lässt und die
Datenbankfunktionen gesperrt sind.

Bis 26.12.2026 sortierte ein Google-Apps-Script in Gmail
(`gmail/post.gs`, nie eingeschaltet). Das ist entfernt; das Secret
`POST_GEHEIMNIS` wird nicht mehr gebraucht.

## Neue Mail melden

> **Seit 26.12.2026 überholt:** „Post“ (oben) holt das HWR-Postfach auf dem
> Server ab und meldet nur noch Wichtiges. Läuft `postfach.py` auf dem Mac
> weiter, kommt jede HWR-Mail doppelt aufs Handy. Abschalten mit
> `bash postfach-ausschalten.sh`, sobald das HWR-Postfach in „Post“
> eingerichtet ist.

Das HWR-Postfach wird alle fünf Minuten angeschaut. Kommt etwas Neues und
Ungelesenes an, meldet sich das Handy mit Absender und Betreff.

**Gespeichert wird nichts.** Keine Mail landet in der App, bei Supabase oder
sonstwo. Das Skript merkt sich genau zwei Zahlen: welche Nachricht zuletzt
gesehen wurde, und zu welchem Postfachstand die Zählung gehört.

**Gelesen wird auch nichts.** Der Abruf benutzt `BODY.PEEK`, das ist die
Fassung, die den Gelesen-Haken nicht setzt. Ohne PEEK wäre nach dem ersten
Lauf das ganze Postfach als gelesen markiert.

### Warum das nur auf dem Mac läuft

Der HWR-Login ist derselbe für Moodle und die Prüfungsverwaltung. Ihn auf
einem fremden Server zu hinterlegen hieße, das ganze Hochschulkonto an einem
Ort zu bündeln. Deshalb liegt das Passwort im **macOS-Schlüsselbund**, von
Friedrich selbst eingetragen, und verlässt den Rechner nicht.

Der Preis: nachts und unterwegs kommt keine Meldung, der Mac muss an und
angemeldet sein. Die Stundenplan-Meldungen sind davon unberührt, die laufen
über GitHub und Supabase rund um die Uhr.

```bash
bash postfach-einschalten.sh
```

Das Skript fragt Benutzernamen und Passwort ab, legt beides mit `security`
im Schlüsselbund ab und richtet den Hintergrund-Job ein. Vorher macht es
einen ersten Lauf, der nur den jetzigen Stand merkt und **nichts meldet** —
sonst kämen beim Einschalten so viele Mitteilungen, wie ungelesene Mails im
Postfach liegen. iOS drosselt eine App, die im Schwall meldet, und dann käme
später auch das Wichtige nicht mehr durch.

### Was doch das Haus verlässt

Der Text der Benachrichtigung: Absender und Betreff. Er läuft über Supabase
und Apples Push-Dienst. Gespeichert wird er bei beiden nicht, aber er geht
dort durch. Wer das nicht will, setzt in `postfach.py` oben
`NUR_ANZAHL_MELDEN = True` — dann steht in der Meldung nur „2 neue Mails".

### Die drei Fallen, um die es geht

1. **`UID n:*` liefert in IMAP immer mindestens eine Nachricht**, auch wenn
   keine mit einer Nummer ab n existiert. Ein Bereich darf nach der Norm
   nicht leer sein, also gibt der Server die höchste vorhandene zurück. Ohne
   Nachprüfung käme alle fünf Minuten dieselbe alte Mail.
2. **Der erste Lauf darf nichts melden.** Siehe oben.
3. **Ändert sich UIDVALIDITY**, hat der Server neu durchnummeriert. Die
   gemerkte Zahl bedeutet dann etwas anderes.

Alle drei stecken in eigenen Funktionen (`neue_nummern`, `zu_meldende`,
`muss_neu_anfangen`) und werden von `tests/test_postfach.py` geprüft — ohne
Postfach und ohne Passwort.

### Was der Test noch prüft

Dass das Passwort nirgends hingeht. Nicht als Zeichenkettensuche, sondern am
**Syntaxbaum**: gesucht wird, ob die Variable `passwort` jemals als Wert in
einen Aufruf wandert, der etwas ausgibt oder schreibt.

Ein erster Anlauf suchte nur nach dem Wort und schlug sofort an, weil in
einer Fehlermeldung „Passwort im Schlüsselbund prüfen" steht. Das Wort ist
harmlos, die Variable nicht.

Beim Melde-Geheimnis gilt eine andere Regel: es **muss** verschickt werden,
sonst weist sich der Mac nicht aus. Es darf nur nicht ins Protokoll, das
tagelang auf der Platte liegt.

## Eigene Termine

Seit dem 21.09.2026 ist die App nicht mehr nur ein Stundenplan. Neben den
HWR-Veranstaltungen kann alles hinein, was sonst noch ansteht: Zahnarzt,
Geburtstag, Schicht, Zugfahrt.

Angelegt wird über **+ Termin** in der Werkzeugleiste, oder im
Bearbeiten-Modus über **+ Termin an diesem Tag**. Ein Termin hat Anfang und
Ende, wahlweise ganztägig, dazu Ort, Notiz und eine Wichtig-Markierung.

Eigene Termine sind **grün**, HWR-Termine blau, HWR-Hinweise orange. Man
sieht also auf einen Blick, was aus dem offiziellen Plan kommt und was man
selbst eingetragen hat.

### Warum sie dieselbe Form haben wie HWR-Termine

`eigeneTermineAlsPlan()` bringt sie in genau das Format, das aus
`daten/plan.js` kommt. Das ist der Kniff, der den Umbau klein gehalten hat:
Listenansicht, Kalenderraster, die Überlappungsrechnung für nebeneinander
liegende Termine und das Detailfenster arbeiten alle mit dieser einen Form.
Keine dieser vier Stellen musste angefasst werden.

### Die Vorsilbe `termin-`

Freie Aufgaben heißen seit Monaten `eigen-…`, und der Abgleich erkennt sie
genau daran. Ein Termin mit derselben Vorsilbe wäre beim Einlesen zur
Aufgabe gemacht worden – und Anfang und Ende wären weg gewesen. Deshalb
`termin-…`.

### Ein Eintrag aus der Zukunft wird nicht weggeworfen

Die unangenehmste Falle beim Abgleich, und sie ist nicht offensichtlich:

Legt eine spätere Fassung der App eine neue Art von Eintrag an, und ein
Gerät mit einer älteren Fassung gleicht ab, dann versteht die alte Fassung
diese Einträge nicht. Würde sie sie beim Zurückschreiben weglassen, wären
sie auf **allen** Geräten gelöscht – durch ein Gerät, das nur nicht
aktuell war.

`abgleichUebernehmen()` hebt deshalb auf, was es nicht kennt, und
`abgleichSammeln()` reicht es unverändert zurück. Ein Löschvermerk kann es
trotzdem begraben. Geprüft in `tests/test_planer.js`, Abschnitt 4.

## Das Notizbuch

Seit dem 22.09.2026 gibt es den Bereich **Notizen**. Er funktioniert wie die
Notizen-App von Apple: eine Liste, ein Fenster zum Schreiben, und ganz oben
eine **große fette Überschrift** — daran erkennt man eine Notiz beim
Überfliegen der Liste wieder.

Im Fenster sind es zwei Felder, gespeichert wird **ein** Text, dessen erste
Zeile die Überschrift ist. Ein `<textarea>` kann seine erste Zeile nicht
anders formatieren als die übrigen; dafür bräuchte es ein
`contenteditable`, und das bringt auf dem Handy mehr Ärger mit als es wert
ist. Zwei Felder sind ehrlicher und obendrein bedienbarer — die
Tabulatortaste springt von der Überschrift in den Text.

**Gespeichert wird beim Tippen**, eine knappe Sekunde nach dem letzten
Anschlag. Einen Speichern-Knopf gibt es nicht mehr; „Fertig" schließt nur
noch. Vorher gab es beide, und sie taten dasselbe. Wichtiger als die
Aufgeräumtheit: wischt man die App auf dem iPhone weg, während eine Notiz
offen ist, gibt es kein „Fertig" — bis dahin war das Getippte dann weg.
Beim Speichern wird nur die Liste dahinter neu gezeichnet, nie das Fenster
selbst, sonst spränge der Cursor mitten im Satz aus dem Textfeld.

`zettelTeile()` zerlegt, `zettelZusammensetzen()` fügt wieder zusammen. Die
beiden müssen genau ineinander aufgehen, sonst wanderte bei jedem Öffnen
und Schließen eine Zeile nach oben; Abschnitt 13 von `tests/test_zettel.js`
prüft das, indem es zweimal hintereinander zerlegt.

### Zwei Sorten Notiz, und warum beide bleiben

Die App kennt jetzt zwei Dinge, die man „Notiz" nennen könnte, und das ist
kein Versehen:

| | **Kurznotiz** | **Notiz** (Notizbuch) |
|---|---|---|
| hängt an | genau einem Termin | nichts, oder beliebig vielen Dingen |
| Länge | eine Zeile | so lang wie nötig |
| steht in | Kalenderkästchen und To-dos | Bereich „Notizen" |
| Beispiel | „11:25 Beginn" | „Klausurvorbereitung" mit drei Absätzen |

Im Terminfenster stehen beide untereinander. Damit man sie dort nicht
verwechselt, heißt die erste dort ausdrücklich **Kurznotiz**.

### Verknüpfungen

Das ist der eigentliche Zweck des Bereichs. Eine Notiz kann auf drei Dinge
zeigen:

| Symbol | Verweis | bedeutet |
|---|---|---|
| ▦ | **Modul** | gilt für alle Termine dieses Fachs |
| ◷ | **Termin** | gilt für genau diese eine Veranstaltung |
| ✎ | **Notiz** | zeigt auf eine andere Notiz |

Angelegt werden sie über **+ Verknüpfen** im Notizfenster, aus einer
Auswahlliste — nicht durch Tippen einer Syntax. Auf dem Handy wäre
`[[Modulname]]` von Hand einzugeben eine Zumutung, und ein vertippter Name
zeigt ins Leere, ohne dass man es merkt.

Gespeichert wird ein Verweis als Zeichenkette mit Doppelpunkt, etwa
`fach:34 - Schlüsselkompetenzen V`. Nicht als Objekt mit zwei Feldern: der
Abgleich entscheidet bei gleichem Zeitstempel über einen **Textabdruck** des
Eintrags, und ein verschachteltes Objekt landete dort als
`[object Object]` — zwei verschiedene Verweise sähen gleich aus.

Aus demselben Grund wird die Liste immer **sortiert** gespeichert. Sonst
hinge das Ergebnis des Abgleichs davon ab, in welcher Reihenfolge man die
Verknüpfungen angetippt hat.

### Die Rückrichtung

Tippt man einen Termin im Kalender an, stehen im Fenster darunter die
Notizen, die dazu gehören — sowohl die an diesem einen Termin als auch die
am ganzen Modul. An jeder steht, welche von beiden es ist.

Ein Termin **erbt** also die Notizen seines Moduls. Andersherum wäre es
nutzlos: welcher der zwanzig Termine eines Moduls gemeint ist, weiß man
beim Notieren meistens selbst nicht.

Von dort führen drei Knöpfe weiter: eine neue Notiz zu diesem Termin, eine
zum Modul, und „Alle Notizen zum Modul" — das filtert den Notizbereich auf
dieses Fach.

### Warum der Text im Feld `inhalt` steht und nicht in `text`

Das ist die unscheinbarste und wichtigste Entscheidung an der ganzen
Sache. Der Abgleich sortiert jeden eingehenden Eintrag ein, und eine
Fassung der App, die das Notizbuch noch nicht kennt, macht aus **jedem
Eintrag mit einem Feld `text`** eine Notiz an einem Termin. Eine Notiz aus
dem Notizbuch würde dort also zur Termin-Notiz gemacht, ihre Verknüpfungen
fielen weg — und beim nächsten Hochladen wäre das der neue Stand, auf
allen Geräten.

Ohne `text` greift stattdessen die Regel für Unbekanntes: aufheben und
unverändert zurückgeben. Ein altes Gerät reicht das Notizbuch damit durch,
ohne es anzufassen.

`tests/test_zettel.js` spielt diese alte Fassung Zeile für Zeile nach,
statt sich darauf zu verlassen.


### Anheften, Verschieben, Einkaufszettel

- **Anheften**: die Stecknadel rechts auf jeder Karte, oder „📌 Anheften“ im
  Notizfenster. Angeheftete Notizen stehen im Abschnitt „Angeheftet“ ganz
  oben. Wer angeheftet oder abgelöst wird, steht im neuen Abschnitt zuerst.
- **Verschieben**: eine Notiz knapp eine halbe Sekunde gedrückt halten, bis
  sie sich hebt, dann nach oben oder unten ziehen. Bewegt sich der Finger
  vorher, ist es Scrollen. Die Reihenfolge steht im Feld `position` und wird
  abgeglichen; nur Notizen, deren Platz sich ändert, gehen dabei durch den
  Abgleich. Beim Suchen oder Filtern ist Verschieben aus, weil dann Notizen
  dazwischen fehlen. Neue Notizen stehen oben. „Wichtig“ sortiert nicht mehr
  nach oben, das würde jede selbst gewählte Reihenfolge umwerfen.
- **Einkaufszettel**: oben im Notizbuch, fest angeheftet. Artikel eintippen,
  Enter oder „Hinzufügen“; die Tastatur bleibt offen für den nächsten.
  Abhaken schiebt den Artikel nach „Gekauft“, „Gekaufte entfernen“ räumt
  auf. Jeder Artikel ist ein eigener Eintrag (`art: "einkauf"`, Text im
  Feld `inhalt` wie beim Notizbuch), damit gleichzeitiges Abhaken auf Handy
  und Laptop nichts überschreibt. Das Eingabefeld wird nie neu gezeichnet,
  ein halb getippter Artikel übersteht also jeden Abgleich.
## Erinnerungen

Seit dem 22.09.2026 kann sich ein To-do oder ein eigener Termin per
Push-Benachrichtigung melden. Eingestellt wird das beim Eintrag selbst.

| Bei einem To-do | Bei einem Termin mit Uhrzeit |
|---|---|
| Am Tag, 9:00 | 15 Minuten vorher |
| Am Tag, 18:00 | 1 Stunde vorher |
| Am Vortag, 18:00 | 3 Stunden vorher |
| 3 Tage vorher, 18:00 | 1 Tag vorher, gleiche Zeit |
| 1 Woche vorher, 18:00 | Am Vortag, 18:00 / 1 Woche vorher |

Zwei Listen, weil ein To-do keine Uhrzeit hat: „eine Stunde vorher" — vor
wann? Ein ganztägiger Termin bekommt aus demselben Grund die linke Liste.
Unter der Auswahl steht immer, **wann das konkret ist** („Meldet sich
Mi 23.09., 18:00") — sonst müsste man selbst nachrechnen, und genau das
ist die Frage beim Einstellen.

### Zwei Felder, nicht eins

Gespeichert wird beides:

```
erinnerungVorgabe  "vortag18"           ← was du ausgewählt hast
erinnerung         "2026-09-24T18:00"   ← wann das konkret ist
```

Die **Vorgabe**, damit die Erinnerung mitwandert, wenn du das
Fälligkeitsdatum verschiebst. Schiebst du ein To-do von Freitag auf
Montag, rechnet `aufgabeSetzen()` die Erinnerung bei jedem Speichern neu
aus — ohne dass du daran denken musst.

Der **Zeitpunkt**, damit der Server nichts rechnen muss. Er vergleicht
zwei Zeichenketten, fertig. Die Alternative wäre gewesen, nur die Vorgabe
zu speichern und den Server rechnen zu lassen — dann stünde dieselbe
Rechnerei zweimal da, einmal in JavaScript und einmal in TypeScript, und
liefe beim nächsten Umbau auseinander.

### Warum die Zeit als Text verglichen wird

Die Angabe ist **Ortszeit ohne Zeitzone**: `2026-09-24T18:00` heißt
18 Uhr in Berlin. Der Server holt sich die Berliner Zeit im selben Format
und vergleicht mit `<`. Das sieht nach einer Abkürzung aus, ist aber die
verlässlichere Rechnung: die Sommerzeit gibt es an dieser Stelle gar nicht
erst. Wer in UTC rechnet, muss zweimal im Jahr richtig liegen, und zwar in
beide Richtungen.

Aus demselben Grund werden **Tage und Minuten nie vermischt**. „Einen Tag
vorher" verschiebt nur das Datum, „eine Stunde vorher" nur die Uhrzeit.
`tagVerschieben()` rechnet dabei über 12:00 UTC — ab Mitternacht gerechnet
landet man in der Nacht der Zeitumstellung beim Vortag.

### Wer verschickt

Nicht die App und nicht GitHub, sondern **pg_cron in der Datenbank**: alle
fünf Minuten ruft sie die Edge Function `erinnern` auf. Die GitHub-Automatik
läuft laut GitHub nur „nach Möglichkeit" und kam beim Ausprobieren schon
zwanzig Minuten zu spät — für den Stundenplan egal, für eine Erinnerung um
08:00 nicht.

`erinnern` liest alle Räume, sucht fällige Erinnerungen, **vermerkt sie vor
dem Verschicken** und reicht sie an `stundenplan-melden` weiter. Der
Vermerk kommt zuerst, weil der umgekehrte Weg bei einem Fehlschlag alle
fünf Minuten dieselbe Meldung auf den Sperrbildschirm schöbe. Eine
verpasste Erinnerung ist ärgerlich, eine Dauerschleife ist schlimmer.

Der Vermerk liegt in einer eigenen Tabelle, nicht am Eintrag. Sonst
schriebe der Server in einen Raum, während das Handy es auch tut, und die
Fassungsprüfung schlüge fehl.

### Das Lebenszeichen

Beim Einrichten rief der Zeitplan `extensions.http_post()` auf — die
Funktion liegt aber in `net`. Der Auftrag lief alle fünf Minuten an und
scheiterte jedes Mal, **und meldete sich bei niemandem**. Es wäre einfach
nie eine Erinnerung gekommen, und man hätte gedacht, man habe keine
gestellt.

Das ist die unangenehmste Sorte Fehler: einer, der wie Abwesenheit
aussieht. Seitdem schreibt jeder Lauf seine Zeit weg, und zwei Stellen
lesen sie:

- das ⚙-Fenster unter **Erinnerungen** („Läuft. Zuletzt vor 3 Min.")
- `tests/test_erinnern.py`, der abbricht, wenn der letzte Lauf über eine
  Viertelstunde her ist

Die Abfrage ist bewusst öffentlich — sie verrät nichts außer der Zahl der
Sekunden. Wäre sie geschützt, könnte die App sie nicht anzeigen, und genau
dort gehört sie hin.

## Abendübersicht um 20 Uhr (seit 05.10.2026)

Jeden Abend beim ersten Lauf ab 20:00 kommt eine Benachrichtigung
„Morgen und übermorgen“, etwa:

```
Morgen, Di 06.10.: 08:45 WPF - Social Innovation (6A.014)
Übermorgen, Mi 07.10.: 18:00 Besprechung Symbio
Noch offen: 1 To-do
```

Je Tag: Ganztägiges, HWR-Termine und eigene Termine nach Uhrzeit
(aufeinanderfolgende Blöcke desselben Fachs zusammengezogen), To-dos des
Tages, höchstens fünf Dinge, dann „+n weitere“. Darunter, wie viele
To-dos von heute und früher noch offen sind.

Verschickt wird sie von der Edge Function `erinnern`, die ohnehin alle
fünf Minuten läuft. Den HWR-Plan holt sie aus `daten/plan.js` auf GitHub
Pages (ohne nicht belegte Fächer und Gruppen), Termine und To-dos aus dem
Raum. Ein Vermerk `abendvorschau` je Tag in `sync.erinnerung_gesendet`
sorgt dafür, dass sie nur einmal kommt. Nach 22:00 wird nichts mehr
nachgeholt. Ist `plan.js` nicht erreichbar, wird nichts geschickt und
fünf Minuten später neu versucht, sonst stünde „frei“ an einem
Vorlesungstag.

**Abschalten** unter ⚙ → Benachrichtigungen → „Abendübersicht um 20 Uhr“.
Der Schalter ist der abgeglichene Eintrag `einstellung-abend`
(`an: "ja"/"nein"`), gilt also für alle Geräte. Fehlt er, ist sie an.
Probelauf ohne Versand: `erinnern` mit `probe: "ja"`, `abend: "probe"`
und `raum_anfang` aufrufen.

Die Arbeit aus dem Uni-Plan steht nicht darin: der Server kennt den
Uni-Plan nicht.

## Hell oder dunkel

Im ⚙-Fenster steht unter **Aussehen** eine Wahl: Automatisch, Hell, Dunkel.
„Automatisch" folgt dem Gerät, also am iPhone auch dessen Zeitschaltung.

Technisch hängt die Farbe am Attribut `data-thema` des `<html>`-Elements,
nicht mehr an `@media (prefers-color-scheme: dark)`. Gesetzt wird es an
zwei Stellen:

1. von einem kurzen Skript **im Kopf der `index.html`**, noch vor dem
   Stilblatt — sonst blitzte die App bei jedem Start weiß auf, bevor sie
   dunkel wird;
2. danach von `themaAnwenden()` in `app.js`.

Das Skript im Kopf kann die Konstante `SPEICHER_THEMA` nicht benutzen,
`app.js` ist da noch nicht geladen. Der Schlüsselname steht dort also
ausgeschrieben. Benennt ihn jemand um, funktioniert die App weiter und
blitzt nur bei jedem Start — genau die Sorte Fehler, die man monatelang
hinnimmt. Abschnitt 9 von `tests/test_zettel.js` vergleicht deshalb beide
Stellen miteinander.

## Apple Kalender

**Alles in einem Kalender**: der Stundenplan der HWR, deine eigenen Termine
und die offenen Aufgaben. Die Adresse steht im ⚙-Fenster unter **Apple
Kalender**.

Wer den HWR-Kalender schon separat abonniert hat, sollte das alte Abo
entfernen – sonst steht jede Vorlesung doppelt drin. Mit `&plan=0` an der
Adresse bleibt der Stundenplan draußen, dann sind zwei Abos in Ordnung.

```
webcal://copydwpdqpnwjvknsakz.supabase.co/functions/v1/kalender?code=<dein Code>
```

Geliefert wird das von einer Edge Function bei Supabase. Sie läuft rund um
die Uhr; der Mac muss nicht an sein.

### Warum ein Fehler hier laut sein muss

Ein Abonnement ist kein gewöhnlicher Abruf. Die Kalender App **ersetzt bei
jedem Mal ihren gesamten Inhalt** durch das, was zurückkommt. Käme einmal
ein Kalender ohne Vorlesungen, weil die Plandatei gerade nicht erreichbar
war, verschwänden alle Vorlesungen aus dem Kalender – bis zum nächsten
erfolgreichen Abruf, und der kann Stunden später sein.

Beim Ausprobieren kam genau das einmal vor: ein Abruf lieferte null
Vorlesungen, während fünf weitere sauber durchliefen. Seitdem versucht die
Funktion es zweimal und meldet danach lieber einen Fehler. Ein „Abo nicht
erreichbar" ist unangenehm, ein stillschweigend geleerter Stundenplan ist
schlimmer.

**Es geht nur in eine Richtung**, von der App in den Kalender. Was in der
Kalender App eingetragen wird, kommt nicht zurück. Für zwei Richtungen
bräuchte es ein iCloud-Passwort, und das nehme ich nicht an – aus demselben
Grund wie beim HWR-Login.

Wie oft die Kalender App nachschaut, entscheidet Apple. Der Feed bittet um
stündlich (`REFRESH-INTERVAL`), garantiert ist das nicht. In der Kalender
App lässt sich das unter *Einstellungen → Accounts → Abonnements* ändern.

**Der Code steckt in der Abo-Adresse.** Anders geht es nicht: die Kalender
App kann sich nicht ausweisen, sie ruft eine Adresse ab und fertig. Wer die
Adresse hat, sieht die Termine.

Erledigte Aufgaben kommen bewusst nicht mit. Im Kalender steht, was noch
ansteht; hakt man etwas ab, verschwindet es beim nächsten Abruf von selbst.

### Drei Fallen in einer Kalenderdatei

1. **Komma und Semikolon trennen Felder.** „Essen mit Mama, Papa" wäre ohne
   Maskierung zwei Einträge.
2. **75 Oktett pro Zeile, nicht 75 Zeichen.** Ein Umlaut braucht zwei Byte.
   Wer nach Zeichen zählt, zerschneidet irgendwann einen mittendrin, und die
   Datei ist unlesbar. `tests/test_kalenderfeed.py` prüft das mit einem
   Titel, der genau dort umbricht.
3. **Das Ende eines ganztägigen Termins ist ausschließend.** Ein Termin am
   25. endet am 26. Wer denselben Tag einsetzt, bekommt einen Termin ohne
   Dauer, den manche Kalender gar nicht zeigen.

## Benutzen

**Dashboard ansehen:** `index.html` doppelklicken. Kein Server nötig.

**Von Hand nachschauen:**

```bash
python3 abgleich.py
```

**Automatisch im Hintergrund prüfen (alle 30 Minuten):**

```bash
bash benachrichtigung-einschalten.sh
```

Wieder abschalten mit `benachrichtigung-ausschalten.sh`.

## Aufs Handy

Zwei Wege, die sich ergänzen — beide brauchen, dass die Dateien im Netz
liegen (siehe „Veröffentlichen" unten):

**Dashboard als Web-App.** Die GitHub-Pages-Adresse in Safari öffnen →
Teilen-Knopf → *Zum Home-Bildschirm*. Sie startet dann ohne Adressleiste,
mit eigenem Symbol.

**Termine im iPhone-Kalender.** Einstellungen → Kalender → Accounts →
Account hinzufügen → Andere → *Kalenderabo hinzufügen*, dann die Adresse von
`daten/meine-termine.ics` eintragen. Diese Datei enthält nur die Fächer, die
du belegst, und nur deine Kursgruppe — 133 statt 313 Termine.

## Wer was macht

Zwei voneinander unabhängige Läufe, jeder mit einer Aufgabe:

| | wo | Aufgabe |
|---|---|---|
| **Mac** | launchd, alle ~30 Min | vergleicht und **benachrichtigt dich** |
| **GitHub** | Actions, alle 30 Min | vergleicht und **aktualisiert die Seite** |

Der Mac lädt nichts mehr hoch. Beide führen ihren eigenen `stand.json` und
kommen unabhängig zum selben Ergebnis.

**Getrennte Zweige, damit sich beide nicht überschreiben:**

- `main` — Quellcode. Hier wird entwickelt. Erzeugte Dateien sind ignoriert.
- `gh-pages` — das Ergebnis. Schreibt **nur** die Automatik. GitHub Pages
  liefert von hier aus.

Lägen beide im selben Zweig, würde jedes `git pull` auf dem Mac zu
Konflikten in `daten/plan.js` führen.

Die Anzeigedateien werden nur neu geschrieben, wenn sich am Inhalt wirklich
etwas geändert hat — sonst höchstens alle vier Stunden
(`AUFFRISCHEN_NACH_STUNDEN` in `abgleich.py`). Andernfalls entstünde allein
durch den Zeitstempel bei jedem Lauf ein Commit.

Hier stand zuerst 24 Stunden. Das war zu lang: änderte sich am Plan tagelang
nichts, zeigte das Dashboard „zuletzt geprüft: vorgestern", obwohl die
Prüfung lief — das sieht nach einem Ausfall aus, ist aber keiner.

Von Hand auslösen: Actions → *Stundenplan aktualisieren* → *Run workflow*.

**Der Zeitplan ist unzuverlässig — gemessen, nicht vermutet.** GitHub führt
auf kostenlosen Repositories Zeitplan-Termine nur „nach Möglichkeit" aus. Am
10./11.08. liefen von rund 34 geplanten Terminen **sechs**, mit Lücken von
drei bis fünf Stunden — alle erfolgreich, nur eben verworfen statt verspätet.

Deshalb steht der Zeitplan auf **viertelstündlich**, obwohl drei bis vier
Läufe am Tag genügen: wer häufig plant, bekommt öfter einen Zuschlag.
Verworfene Termine kosten nichts, sie starten gar nicht erst.

Bleibt die Automatik trotzdem länger aus, zeigt das Dashboard es an: der
Stand im Kopf wird ab zwölf Stunden farbig hervorgehoben. Von Hand auslösen
geht immer über Actions → *Run workflow*.

**Zeitzonen:** GitHub-Server laufen in UTC. `jetzt_berlin()` in `abgleich.py`
rechnet deshalb immer auf Berliner Zeit um — sonst stünde im Dashboard nach
einem Lauf bei GitHub eine zwei Stunden alte Uhrzeit.

## Zwischenspeicher — die häufigste Fehlerquelle

GitHub Pages erlaubt dem Browser, **jede Datei zehn Minuten zu behalten**,
und zwar jede für sich. Daraus folgen zwei Dinge:

1. Nach einer Änderung sieht man sie nicht sofort.
2. Schlimmer: der Browser kann die neue `index.html` mit der alten `app.js`
   mischen. Dann sucht alter Code nach Bausteinen, die es noch nicht gibt,
   bricht ab — und die Seite bleibt leer.

Dagegen hängt die Automatik beim Veröffentlichen eine Versionsnummer an:
`app.js?v=a1b2c3d4`, die Kennung des Commits. Sie ändert sich genau dann,
wenn sich am Quellcode etwas getan hat. Damit passen HTML, Code und Aussehen
immer zusammen.

Die `index.html` selbst kann trotzdem bis zu zehn Minuten alt sein — auf
Pages lassen sich die Kopfzeilen nicht einstellen. Dafür gibt es den Knopf
**↻** oben rechts: er ruft die Seite mit einem neuen Anhängsel auf, wodurch
sie als andere Adresse gilt und komplett frisch geladen wird. Auf dem
Home-Bildschirm ist das der einzige Weg, weil es dort keine Adressleiste gibt.

Bewusst **kein Service Worker**: der könnte das sauberer lösen, kann sich
aber auch selbst festfahren und eine alte Fassung dauerhaft festhalten. Das
wäre ein schlimmeres Problem als zehn Minuten Wartezeit.

## Woher die Daten kommen

Die Moodle-Seite `fb2-stundenplan/stundenplan.php` ist nur ein Auswahlmenü.
Dahinter liegen statische Dateien nach festem Namensschema — und die sind
**ohne Login abrufbar**:

```
https://moodle.hwr-berlin.de/fb2-stundenplan/fb2-stundenplaene/tourismus/semester6/kurs.ics
```

Es werden also keine Zugangsdaten gespeichert und keine gebraucht.

Zwei Eigenheiten dieser Datei, die im Code berücksichtigt sind:

- **Jeder Termin hat eine feste Kennung** (`sked.de1200291`). Deshalb lässt
  sich sauber unterscheiden, ob ein Termin *verschoben* wurde oder ob ein
  alter wegfiel und ein neuer dazukam.
- **Sie enthält nur ein rollierendes Zeitfenster** von etwa zwölf Wochen.
  Termine, die hinten herausfallen, sind nicht abgesagt — sie stehen nur
  nicht mehr drin. `plaene_vergleichen()` in `abgleich.py` kennt die
  Fenstergrenzen und meldet solche Randfälle bewusst nicht.

## Zeiten, die im Plan falsch stehen

Manches trägt die HWR falsch ein. *Nachhaltiges Wirtschaften (Do)* beginnt
donnerstags um 8:45, im Plan steht bei den ersten fünf Terminen aber 8:00 —
ab dem 17.09. dann korrekt 8:45. Solche Ausreißer zieht `ZEITKORREKTUREN`
in `abgleich.py` gerade.

**Die Korrektur greift nur für die Anzeige.** `korrekturen_anwenden()` gibt
eine neue Liste zurück; gespeichert und verglichen wird weiter der
Originalplan. Täte man es andersherum, meldete jeder Abgleich eine Änderung,
die es nie gab — oder schlimmer, eine echte Änderung ginge unter.

**Jede Einstellung, die die Anzeige beeinflusst, gehört in
`anzeige_einstellungen()`** — Fächerliste, Gruppenliste, Zeitkorrekturen.
Der gespeicherte Stand merkt sich diese Sammlung; weicht sie ab, werden die
Anzeigedateien neu geschrieben, auch wenn der Plan selbst gleich blieb.

Das ist kein Schmuck: genau daran ist das Projekt zweimal gescheitert. Erst
kannte die Prüfung die Fächerliste nicht, dann die Zeitkorrekturen — in
beiden Fällen blieb die alte Anzeige stehen und die Änderung schien nicht
anzukommen. Wer künftig eine Einstellung ergänzt, trägt sie nur dort ein.

Das Feld `von` verhindert doppeltes Verschieben: korrigiert die HWR die Zeit
irgendwann selbst auf 8:45, passt die Regel nicht mehr und tut nichts.
Korrigierte Termine tragen im Dashboard einen Vermerk und in der
Kalenderdatei eine Zeile in der Beschreibung — die abweichende Zeit soll
nicht heimlich passieren.

## Tests

```bash
bash tests/alle.sh
```

Einzeln:

```bash
python3 tests/test_korrektur.py
```

```bash
python3 tests/test_erkennung.py
```

```bash
osascript -l JavaScript tests/test_abgleich.js
```

```bash
osascript -l JavaScript tests/test_ansicht.js
```

```bash
python3 tests/test_abgleich_ablage.py
```

```bash
python3 tests/test_melden.py
```

```bash
osascript -l JavaScript tests/test_planer.js
```

```bash
osascript -l JavaScript tests/test_zettel.js
```

```bash
python3 tests/test_erinnern.py
```

```bash
python3 tests/test_kalenderfeed.py
```

```bash
python3 tests/test_postfach.py
```

`test_korrektur.py` prüft die Zeitkorrekturen. `test_erkennung.py` prüft, ob
Änderungen und Ausfälle im Stundenplan noch erkannt werden — und ebenso
wichtig, dass am Rand des gleitenden Zeitfensters **kein** Fehlalarm
entsteht. `test_abgleich.js` prüft das
Zusammenführen zweier Stände — die Stelle, an der Daten verlorengehen
könnten. `test_ansicht.js` prüft die Zeitfächer im To-do-Bereich, die
Karte „Als Nächstes" und die Übersicht: richtiger Tag in der Karte
„Heute", kein dringendes To-do fehlt, nichts Kaputtes auf dem Bildschirm. `test_abgleich_ablage.py` prüft die echte Ablage:
Berechtigungen, Sperre beim gleichzeitigen Schreiben, Abschottung der Räume
gegeneinander. `test_melden.py` prüft die Benachrichtigungen – vor allem,
dass die Push-Adressen mit dem öffentlichen Schlüssel **nicht** lesbar sind:
wer sie hat, kann dem Handy Mitteilungen schicken.

Der wichtigste Einzeltest ist Nummer 5 in `test_ansicht.js`: er verteilt 733
Einträge — jeden Tag von einem Jahr davor bis ein Jahr danach — auf die
Zeitfächer und prüft, dass die Summe wieder 733 ergibt und kein Eintrag
doppelt vorkommt. Fiele einer durch alle Bedingungen, verschwände er lautlos
aus der Anzeige, und es fehlte nichts, was man vermissen könnte.

Der Ablage-Test läuft gegen den echten Server und benutzt dafür zwei feste
Testräume, die er bei jedem Lauf überschreibt. Mit deinen Daten hat er
nichts zu tun.

**Warum osascript und nicht node:** auf diesem Mac liegt kein node. Der
eingebaute JavaScript-Interpreter genügt für Rechenprüfungen. Promises laufen
dort mangels Ereignisschleife nicht durch — deshalb wird der Netzteil in
Python gegen den echten Server geprüft und nicht gegen eine Attrappe.

**Die Tests wurden gegengeprüft.** In `sync.js` wurden nacheinander sechs
Fehler absichtlich eingebaut, um zu sehen, ob die Tests anschlagen. Fünf
wurden erkannt, einer nicht: die Prüfung „das Jüngere gewinnt" war grün,
obwohl die Zeitregel ausgebaut war — die Ersatzregel für Gleichstände kam bei
diesen Testdaten zufällig zum selben Ergebnis. Der Fall steht jetzt so da,
dass nur die Zeitregel zum richtigen Ergebnis führt (eine Aufgabe, die am
einen Gerät abgehakt und am anderen später wieder ausgehakt wird).

Mehrere Fehler fanden sich erst beim Ausprobieren im Browser und haben
seitdem eigene Tests: die Zuhörer für den regelmäßigen Abgleich wurden nicht
angehängt, solange noch kein Code gesetzt war; ein Code-Link, der auf eine
bereits offene Seite trifft, löste kein Neuladen aus und wurde deshalb
ignoriert; und in der Karte „Als Nächstes" stand `[object Object]` statt der
Notiz — ein Überbleibsel davon, dass eine Notiz früher ein bloßer Text war
und später ein Objekt wurde.

Beim Ausmessen der Kalenderkästchen ist zweimal eine Messung grün gewesen,
die gar nichts gemessen hat: einmal, weil der Kalender im Hintergrund lag und
alle Höhen null waren, einmal, weil `scrollHeight` bei `overflow: hidden` nie
kleiner als das Element selbst wird und die Rechnung deshalb immer genau eine
Zeile ergab. Beides sah nach einem Ergebnis aus. Seitdem prüft jede Messung
zuerst, ob sie überhaupt etwas misst.

Die Tests gehören ins Repository, nicht in einen temporären Ordner. Eine
frühere Sammlung lag im Sitzungs-Zwischenspeicher und war beim
Sitzungswechsel weg.

## Semesterwechsel

In `abgleich.py` ganz oben `SEMESTER` ändern, z. B. auf `"semester7"`, und
`NICHT_BELEGTE_FAECHER` / `NICHT_BELEGTE_GRUPPEN` auf das neue Angebot
umstellen. `daten/stand.json` muss nicht mehr gelöscht werden: der Stand
merkt sich seit dem 18.12.2026 die Adresse des Plans (`quelle`). Passt sie
nicht zur neuen, fängt der Abgleich wie beim ersten Lauf neu an, statt den
ganzen alten Plan als „entfallen" zu melden. Der Änderungsverlauf bleibt.

**Semester 6** (01.02. bis 09.04.2027, umgestellt am 18.12.2026):
- Belegt: Markt / Staat / Globalisierung, Hotelmanagement II (Frisch und
  Specht), Nationale und internationale Leistungsanbieter II, TM-ITB-Projekt,
  als WPF Supply Chain Management.
- Markt / Staat / Globalisierung hat Gruppe 1 (Yollu-Tok) und Gruppe 2
  (Knobloch). Die Gruppe steht noch nicht fest, deshalb sind beide sichtbar.
  Sobald sie feststeht, die andere in `NICHT_BELEGTE_GRUPPEN` eintragen.

### Fehlendes Wahlpflichtfach (`WPF_NACHTRAG`)

Supply Chain Management fehlt im Plan noch. Die HWR hält für die WPF einen
Block „29 - Wahlpflicht III" frei: die zehn Dienstage, an denen die WPF
laufen, jeweils 08:00 bis 13:00. Solange kein Termin „Supply Chain" im Titel
trägt, zeigen Dashboard und Kalender diese Blöcke als „WPF - Supply Chain
Management" mit dem Vermerk ✎ „Noch nicht im HWR-Plan …".

Trägt die HWR das Fach ein, verschwinden die Platzhalter beim nächsten
Abgleich von selbst. Dann stehen die echten Termine mit Raum und Dozent da,
und es kommt die übliche Mitteilung über neue Termine. Wie die
Zeitkorrekturen wirkt das nur auf die Anzeige, verglichen wird der
Originalplan. Steht das Fach im Plan, kann der Eintrag weg. Geprüft in
`tests/test_nachtrag.py`.

## Dateien

| Datei | Wofür |
|---|---|
| `abgleich.py` | holt den Plan, vergleicht, benachrichtigt |
| `index.html` · `style.css` · `app.js` | das Dashboard |
| `sync.js` | der Geräteabgleich: Netz, Zusammenführen, Grabsteine |
| `gruppen.js` | deine Gruppe bei parallel gelesenen Modulen, für App und Server |
| `supabase/functions/kalender/` | Quelltext des Kalender-Abos (ohne Geheimnisse) |
| Edge Function `kalender` | liefert eigene Termine als Kalender-Abo |
| `melden.js` | Benachrichtigungen an- und abmelden |
| `sw.js` | nimmt Benachrichtigungen entgegen (sonst nichts) |
| `manifest.json` | beschreibt die Seite als App |
| `tests/alle.sh` | ruft alle Testsammlungen nacheinander auf |
| `tests/test_nachtrag.py` | Fehlendes WPF als Platzhalter, Semesterwechsel |
| `tests/test_zettel.js` | Notizbuch, Erinnerungen, Datums-Schnellwahl |
| `tests/test_erinnern.py` | Läuft der Erinnerungs-Zeitplan noch? |
| Edge Function `erinnern` | verschickt fällige Erinnerungen, alle 5 Min. |
| `daten/plan.js` | die Daten fürs Dashboard (erzeugt) |
| `daten/stand.json` | zuletzt gesehener Stand für den Vergleich (erzeugt) |
| `daten/protokoll.log` | Ausgaben des Hintergrund-Jobs (erzeugt) |
| `benachrichtigung-*.sh` | Hintergrund-Job für den Stundenplan ein-/ausschalten |
| `postfach.py` | schaut ins HWR-Postfach und meldet neue Mails |
| `postfach-*.sh` | Mail-Benachrichtigung ein-/ausschalten |
| `.github/workflows/aktualisieren.yml` | die GitHub-Automatik |
| `daten/meine-termine.ics` | Kalenderdatei fürs iPhone, nur belegte Fächer (erzeugt) |
| `symbol.png` | Symbol für den Home-Bildschirm |

`daten/plan.js` ist bewusst eine `.js`- und keine `.json`-Datei: so kann
`index.html` per Doppelklick geöffnet werden. Browser verbieten aus
Sicherheitsgründen, dass eine lokal geöffnete Seite Dateien nachlädt — ein
`<script>`-Tag ist davon aber ausgenommen.

## Welche Fächer du belegst

Der Kursplan enthält das **gesamte** WPF-Angebot des Semesters und obendrein
beide Gruppen der Module, die parallel gelesen werden. Zwei Listen in
`abgleich.py` schneiden das zurecht — beide an **einer** Stelle, denn sie
steuern zugleich, was das Dashboard ausblendet (sie werden nach
`daten/plan.js` mitgeschrieben) und worüber du benachrichtigt wirst:

| Liste | schließt aus | Beispiel |
|---|---|---|
| `NICHT_BELEGTE_FAECHER` | ganze Module, nach Titel | *WPF - Supply Chain Management* |
| `NICHT_BELEGTE_GRUPPEN` | Kursgruppen, nach Text im Dozentenfeld | `TM+HD` |

Die zweite Liste war nötig, weil das Modul *4 - Management* parallel in zwei
Gruppen läuft. Beide heißen exakt gleich; sie unterscheiden sich nur in der
Dozentenangabe (`Bergmann, TM+SP` gegenüber `Knoll, TM+HD`). Ein Filter nach
Titel kann sie nicht trennen.

`ist_belegt()` in `abgleich.py` wendet beide an — eine einzige Funktion,
damit keine Stelle versehentlich anders filtert als die andere. Im Dashboard
macht `fremdeGruppe()` dasselbe, und zwar **vor** dem Fächerfilter: sonst
stünde im Filterfenster „23 Termine" bei einem Modul, von dem du nur 12
besuchst.

Belegt sind aktuell 10 Fächer mit **133 von 313 Terminen**: alle
Pflichtmodule außer Personalmanagement, davon Management nur in der Gruppe
TM+SP, plus die Wahlpflichtfächer *Nachhaltiges Wirtschaften (Do)* und
*Social Innovation*.

### Deine Gruppe (seit 18.12.2026)

Im Fächerfilter stünden parallele Gruppen als ein einziger Eintrag, weil
sie gleich heißen. Deshalb gibt es unter ⚙ → **Fächer** für jedes Modul,
das in mehreren Gruppen läuft, eine eigene Zeile **Deine Gruppe:**
„Beide · Gruppe 1 · Yollu-Tok · Gruppe 2 · Knobloch“. Die Module erkennt
die App selbst am Dozentenfeld („Gruppe 1“, „Gruppe 2“ oder Kürzel wie
„TM+SP“). Im nächsten Semester muss dafür nichts eingestellt werden.

Anders als der Fächerfilter gilt die Wahl **überall**: Sie ist der
abgeglichene Eintrag `einstellung-gruppen` im Raum, wie der Schalter der
Abendübersicht. Damit wirkt sie auf

| Wo | Wie |
|---|---|
| App, alle Geräte | `fremdeGruppe()` blendet die andere Gruppe aus |
| Kalender-Abo | Funktion `kalender` lässt deren Termine weg |
| Abendübersicht | Funktion `erinnern` filtert je Raum |
| Meldungen bei Planänderungen | `abgleich.py` gibt jede Änderung mit Modul und Dozent mit, `stundenplan-melden` streicht je Raum, was die andere Gruppe betrifft. Bleibt nichts übrig, kommt keine Meldung. |
| Claude | `planer-mcp` zeigt Termine der anderen Gruppe nicht |

Die Regel steht einmal in `gruppen.js`, die App und alle vier Funktionen
benutzen dieselbe Datei. Beim Aufspielen einer dieser Funktionen muss
`gruppen.js` deshalb als zweite Datei daneben liegen, bei `erinnern` und
`planer-mcp` zusätzlich `vorkommen.js`. Ein Termin ohne Gruppenangabe
(gemeinsame Vorlesung, Klausur) bleibt immer sichtbar, und ohne Wahl ist
alles wie vorher.

Am 18.12.2026 aufgespielt: `kalender`, `erinnern`, `stundenplan-melden`.
`planer-mcp` ist im Repository geändert, aber noch nicht aufgespielt. Bis
dahin sieht Claude beide Gruppen.

Die feste Liste `NICHT_BELEGTE_GRUPPEN` in `abgleich.py` bleibt daneben
bestehen, für eine Gruppe, die für immer heraus soll.

Änderungen an nicht belegten Fächern werden **trotzdem vollständig
aufgezeichnet**: im Änderungsverlauf und im Protokoll, dort mit `(stumm)`
gekennzeichnet. Es unterbleibt nur die Mitteilung.

Der Filter im Dashboard überschreibt die Anzeige für diesen einen Browser.
Er steht im ⚙-Fenster unter **Fächer** („9 von 21 Fächern stehen in
deinem Plan", darunter **Fächer auswählen**). Früher war er ein Knopf über
dem Plan, aber man braucht ihn einmal im Semester und nicht jeden Tag.
Die Mitteilungen richten sich immer nach der Liste in `abgleich.py`.

## Grenzen

- **Die Benachrichtigung** kommt nur, wenn der Mac an, angemeldet und wach ist. Für
  „Raum geändert, Vorlesung ist morgen" reicht das; für eine Meldung um
  6 Uhr morgens, während der Mac aus ist, nicht.
- Ein **neu hinzukommendes** Wahlpflichtfach steht nicht in der Liste und
  wird deshalb angezeigt und gemeldet. Das ist Absicht: lieber einmal zu
  viel sehen als etwas verpassen.
- **Der Fächerfilter wird nicht abgeglichen**, nur Notizen und Aufgaben. Die
  Auswahl ist eher eine Geräteeinstellung, und ein stiller Wechsel wäre
  verwirrender als ein zweites Häkchensetzen.
- **Ohne den Code kommst du nicht an die abgelegten Einträge.** Es gibt
  absichtlich keine Hintertür — sonst wäre die Absicherung keine. Der Code
  steht im ⚙-Fenster; er gehört in den Passwortspeicher.
- **Die Ablage liegt bei Supabase im kostenlosen Tarif.** Solche Projekte
  schlafen nach sieben ruhigen Tagen ein. Damit das in den Semesterferien
  nicht passiert, schickt die GitHub-Automatik bei jedem Lauf ein
  Lebenszeichen mit.
- **Die Einträge liegen unverschlüsselt in der Datenbank.** Von außen kommt
  ohne Code niemand heran, Supabase als Betreiber grundsätzlich schon. Für
  Vorlesungsnotizen ist das vertretbar; eine Verschlüsselung hätte bedeutet,
  dass ein verlorener Code die Daten endgültig unlesbar macht.
