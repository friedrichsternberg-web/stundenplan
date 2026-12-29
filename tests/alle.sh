#!/bin/bash
# Alle Testsammlungen nacheinander. Bricht beim ersten Fehlschlag ab.
#
# Aufruf:  bash tests/alle.sh
#
# Der letzte Test spricht mit der echten Ablage bei Supabase und braucht
# deshalb Netz. Er benutzt zwei feste Testraeume und ueberschreibt sie bei
# jedem Lauf - mit deinen eigenen Eintraegen hat er nichts zu tun.

cd "$(dirname "$0")/.." || exit 1
set -e

echo "== Zeitkorrekturen im Plan =="
python3 tests/test_korrektur.py

echo
echo "== Fehlendes Wahlpflichtfach und Semesterwechsel =="
python3 tests/test_nachtrag.py

echo
echo "== Kursgruppen (gruppen.js) =="
node tests/test_gruppen.js

echo
echo "== Abruf bei der HWR: Wiederholen bei Aussetzern =="
python3 tests/test_abruf.py

echo
echo "== Aenderungserkennung im Stundenplan =="
python3 tests/test_erkennung.py

echo
echo "== Mail-Benachrichtigung (ohne Postfach und ohne Passwort) =="
python3 tests/test_postfach.py

echo
echo "== Geraeteabgleich: Zusammenfuehren, Grabsteine, Code =="
osascript -l JavaScript tests/test_abgleich.js

echo
echo "== Anzeige: Zeitgruppen und die Karte 'Als Naechstes' =="
osascript -l JavaScript tests/test_ansicht.js

echo
echo "== Planer: eigene Termine, nichts geht verloren =="
osascript -l JavaScript tests/test_planer.js

echo
echo "== Erinnerungen: wann sie dran sind (vorkommen.js) =="
osascript -l JavaScript tests/test_erinnerungen.js

echo
echo "== Notizbuch: freie Notizen und Verknuepfungen =="
osascript -l JavaScript tests/test_zettel.js

echo
echo "== BA-Cockpit: Countdown, Checkliste, Anhang =="
osascript -l JavaScript tests/test_ba_cockpit_regeln.js

echo
echo "== BA-Cockpit: Fahrplan mit Etappen und Schritten =="
osascript -l JavaScript tests/test_ba_fahrplan_regeln.js

echo
echo "== BA-Cockpit: Hakt gerade =="
osascript -l JavaScript tests/test_ba_hinweise_regeln.js

echo
echo "== BA-Cockpit: Seitenzahlen der Gliederung =="
osascript -l JavaScript tests/test_ba_seiten_regeln.js

echo
echo "== BA-Cockpit: Kapitelseite =="
osascript -l JavaScript tests/test_ba_kapitel_regeln.js

echo
echo "== BA-Cockpit: Datensicherung vollstaendig =="
osascript -l JavaScript tests/test_ba_sicherung_regeln.js

echo
echo "== BA-Cockpit: Fragen und KI-Verzeichnis =="
osascript -l JavaScript tests/test_ba_nachweise_regeln.js

echo
echo "== BA-Cockpit: Kurzbelege, Verzeichnis, Zotero =="
osascript -l JavaScript tests/test_ba_literatur_regeln.js

echo
echo "== BA-Cockpit: PDFs und Suche in allen Quellen =="
osascript -l JavaScript tests/test_ba_quellensuche_regeln.js

echo
echo "== BA-Cockpit: Gliederung und Stilcheck =="
osascript -l JavaScript tests/test_ba_schreiben_regeln.js

echo
echo "== BA-Cockpit: Word-Anbindung =="
osascript -l JavaScript tests/test_ba_word_regeln.js

echo
echo "== BA-Cockpit: Notizbrett =="
osascript -l JavaScript tests/test_ba_notizen_regeln.js

echo
echo "== BA-Cockpit: Suche ueber alles =="
osascript -l JavaScript tests/test_ba_suche_regeln.js

echo
echo "== BA-Cockpit: Empirie =="
osascript -l JavaScript tests/test_ba_empirie_regeln.js

echo
echo "== BA-Cockpit: keine Zahlen von Karls =="
osascript -l JavaScript tests/test_ba_firmenzahlen_regeln.js

echo
echo "== BA-Cockpit-Connector: jede Anfrage nennt den Nutzer =="
osascript -l JavaScript tests/test_ba_mcp_regeln.js

echo
echo "== Kalender-Feed fuer die Apple Kalender App =="
python3 tests/test_kalenderfeed.py

echo
echo "== Ablage (echter Server) =="
python3 tests/test_abgleich_ablage.py

echo
echo "== Erinnerungsdienst (laeuft der Zeitplan noch?) =="
python3 tests/test_erinnern.py

echo
echo "== Benachrichtigungen (echter Server und echter Absender) =="
python3 tests/test_melden.py

echo
echo "== Training: nur Friedrichs Code bekommt Gymbro-Daten =="
python3 tests/test_training.py

echo
echo "== Post: IMAP nur lesend, Mails entschluesseln, Regeln fuers Melden =="
node tests/test_post_abholen.js

echo
echo "== Post: nur Friedrichs Code liest, nur der Zeitplan holt ab =="
python3 tests/test_post.py

echo
echo "== Claude-Connector: ohne Anmeldung kein Zugriff =="
python3 tests/test_planer_mcp.py

echo
echo "== BA-Cockpit-Connector: ohne Anmeldung kein Zugriff =="
python3 tests/test_ba_mcp.py

echo
echo "ALLE SAMMLUNGEN BESTANDEN"
