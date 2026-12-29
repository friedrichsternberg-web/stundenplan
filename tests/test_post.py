#!/usr/bin/env python3
"""
Prueft die Funktionen "post" und "post-abholen" (echter Server).

WARUM ES DIESEN TEST GIBT

Die Funktion liefert Kopfdaten von Friedrichs Mails: Absender, Betreff,
Datum, Claudes Satz. Antwortet sie dem falschen Code, liest jemand anderes
mit, wer ihm schreibt. Und liesse sich "post-abholen" von jedem anstossen,
koennte jeder die Postfaecher im Minutentakt abfragen lassen.

Geprueft wird von aussen mit dem oeffentlichen Schluessel, also mit genau
den Rechten, die jede Besucherin der Seite hat. Weder Friedrichs Code noch
das Abhol-Geheimnis stehen in diesem Test.

Aufruf:  python3 tests/test_post.py
"""

import json
import sys
import urllib.error
import urllib.request

URL = "https://copydwpdqpnwjvknsakz.supabase.co"
OEFFENTLICH = "sb_publishable_d7pxVkeMCqwhFsLrupDovA_ag2SmffE"

fehler = []


def pruefe(was, bedingung, zusatz=""):
    print(("  OK   " if bedingung else "  FEHL ") + was
          + (("  -> " + zusatz) if zusatz else ""))
    if not bedingung:
        fehler.append(was)


def anfrage(pfad, felder=None, methode="POST", mit_schluessel=False):
    kopf = {"Content-Type": "application/json"}
    if mit_schluessel:
        kopf.update({"apikey": OEFFENTLICH, "Authorization": "Bearer " + OEFFENTLICH})
    daten = json.dumps(felder).encode("utf-8") if felder is not None else None
    r = urllib.request.Request(URL + pfad, data=daten, headers=kopf, method=methode)
    try:
        with urllib.request.urlopen(r, timeout=30) as a:
            return a.status, a.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8")


print("\n1. Fremde lesen nichts")

for name, felder in [
    ("ein erfundener Code", {"aktion": "lesen", "code": "ERFUNDENERCODEXXXXXXXXXXX"}),
    ("kein Code", {"aktion": "lesen"}),
    ("ein zu kurzer Code", {"aktion": "lesen", "code": "ABC"}),
    ("ein Raum-Hash statt Code", {"aktion": "lesen", "code": "0" * 64}),
]:
    status, text = anfrage("/functions/v1/post", felder)
    pruefe(name + ": 403", status == 403, str(status))
    pruefe(name + ": keine Mails in der Antwort", "betreff" not in text and "absender" not in text, text[:80])

for name, felder in [
    ("ganze Mail mit erfundenem Code", {"aktion": "mail", "code": "ERFUNDENERCODEXXXXXXXXXXX", "kennung": "GMAIL-1-1"}),
    ("ganze Mail ohne Code", {"aktion": "mail", "kennung": "GMAIL-1-1"}),
]:
    status, text = anfrage("/functions/v1/post", felder)
    pruefe(name + ": 403", status == 403, str(status))
    pruefe(name + ": kein Inhalt", "html" not in text and "adresse" not in text, text[:80])

print("\n2. Einliefern gibt es nicht mehr, Abholen nur mit Geheimnis")

probe = [{"kennung": "test-post-py", "gruppe": "noten", "absender": "TEST", "betreff": "TEST",
          "eingegangen": "2026-10-14T10:00:00Z", "link": "https://mail.google.com/x", "melden": True}]
status, text = anfrage("/functions/v1/post", {"aktion": "einliefern", "geheimnis": "x" * 40, "mails": probe})
pruefe("post nimmt keine Mails mehr an", status == 400, f"{status} {text[:60]}")

for name, felder in [
    ("ohne Geheimnis", {}),
    ("mit falschem Geheimnis", {"geheimnis": "x" * 43}),
    ("mit leerem Geheimnis", {"geheimnis": ""}),
]:
    status, text = anfrage("/functions/v1/post-abholen", felder)
    pruefe("post-abholen " + name + ": 403", status == 403, f"{status} {text[:60]}")
status, _ = anfrage("/functions/v1/post-abholen", methode="GET")
pruefe("post-abholen: GET wird abgewiesen", status == 405, str(status))

status, _ = anfrage("/functions/v1/post", methode="GET")
pruefe("GET wird abgewiesen", status == 405, str(status))

print("\n3. An den Funktionen vorbei geht es auch nicht")

for funktion, felder in [
    ("post_lesen", {"schluessel": "ERFUNDENERCODEXXXXXXXXXXX"}),
    ("post_erlaubt", {"schluessel": "ERFUNDENERCODEXXXXXXXXXXX"}),
    ("post_einliefern", {"p_mails": probe}),
    ("post_aufraeumen", {}),
    ("post_gemeldet", {"p_kennungen": ["x"]}),
    ("post_postfaecher", {}),
    ("post_stand_lesen", {}),
    ("post_lauf_beginnen", {}),
    ("post_stand_setzen", {"p_schluessel": "X", "p_name": "", "p_uidvalidity": None,
                           "p_letzte_uid": None, "p_fehler": "", "p_fingerabdruck": ""}),
]:
    status, text = anfrage("/rest/v1/rpc/" + funktion, felder, mit_schluessel=True)
    pruefe(funktion + " ist fuer die Seite gesperrt", status in (401, 403, 404), f"{status} {text[:60]}")

for tabelle in ("post_eintraege", "post_zugang", "post_stand", "post_lauf"):
    status, text = anfrage("/rest/v1/" + tabelle + "?select=*", methode="GET", mit_schluessel=True)
    pruefe(tabelle + " ist nicht lesbar", status in (401, 403, 404, 406), f"{status} {text[:60]}")

print()
if fehler:
    print(f"FEHLGESCHLAGEN ({len(fehler)}):")
    for f in fehler:
        print("  - " + f)
    sys.exit(1)
print("ALLE TESTS BESTANDEN")
