#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Prueft den Nachtrag eines Wahlpflichtfachs, das im HWR-Plan noch fehlt
(WPF_NACHTRAG in abgleich.py), und den Neustart nach einem Semesterwechsel.

Aufruf:  python3 tests/test_nachtrag.py
"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import abgleich

fehler = []


def pruefe(name, bedingung):
    print(("  ok    " if bedingung else "  FEHLER ") + name)
    if not bedingung:
        fehler.append(name)


def termin(titel, start="2027-02-02T08:00", ende="2027-02-02T13:00", **rest):
    t = {"id": titel + start, "start": start, "ende": ende, "titel": titel,
         "dozent": "", "raum": "", "anmerkung": "", "art": "SI", "gruppe": ""}
    t.update(rest)
    return t


NACHTRAG = {
    "erkennen_an": "Supply Chain",
    "platzhalter": "29 - Wahlpflicht III",
    "titel": "WPF - Supply Chain Management",
    "hinweis": "noch nicht im Plan",
}

print("Fach fehlt noch: Platzhalter wird zum Fach")
eingabe = [termin("29 - Wahlpflicht III"), termin("WPF - E-Commerce"),
           termin("Hotelmanagement II", "2027-02-01T14:00", "2027-02-01T15:30")]
ergebnis = abgleich.nachtrag_anwenden(eingabe, NACHTRAG)
titel = [t["titel"] for t in ergebnis]
pruefe("Platzhalter heisst jetzt wie das Fach", "WPF - Supply Chain Management" in titel)
pruefe("kein Platzhalter mehr", "29 - Wahlpflicht III" not in titel)
pruefe("Vermerk steht dran", ergebnis[0].get("korrektur") == "noch nicht im Plan")
pruefe("Zeit bleibt die des WPF-Blocks", ergebnis[0]["start"] == "2027-02-02T08:00")
pruefe("andere Termine unberuehrt", ergebnis[2] == eingabe[2])
pruefe("Eingabe nicht veraendert", eingabe[0]["titel"] == "29 - Wahlpflicht III")
pruefe("als belegt gezaehlt", abgleich.ist_belegt(ergebnis[0]))

print("Fach steht im Plan: Platzhalter entfallen")
eingabe = [termin("29 - Wahlpflicht III"),
           termin("WPF - Supply Chain Management", raum="CL: 6B.100")]
ergebnis = abgleich.nachtrag_anwenden(eingabe, NACHTRAG)
pruefe("nur der echte Termin bleibt", len(ergebnis) == 1)
pruefe("mit Raum und ohne Vermerk",
       ergebnis[0]["raum"] == "CL: 6B.100" and "korrektur" not in ergebnis[0])

print("Kein Nachtrag eingestellt")
eingabe = [termin("29 - Wahlpflicht III")]
pruefe("alles bleibt", abgleich.nachtrag_anwenden(eingabe, {}) == eingabe)

print("Einstellungen")
pruefe("Nachtrag gehoert zu den Anzeige-Einstellungen",
       "wpfNachtrag" in abgleich.anzeige_einstellungen())

print("Semesterwechsel")
verlauf = [{"erkanntAm": "2026-11-01T10:00", "anzahl": 0, "eintraege": []}]
stand, v = abgleich.stand_zum_semester({"termine": [], "aenderungen": verlauf})
pruefe("Stand ohne Adresse gilt als altes Semester", stand is None)
pruefe("Aenderungsverlauf bleibt", v == verlauf)
alt = {"quelle": abgleich.STUNDENPLAN_URL, "termine": [], "aenderungen": verlauf}
stand, v = abgleich.stand_zum_semester(alt)
pruefe("Stand zum selben Plan wird weiterverwendet", stand is alt and v == verlauf)
stand, v = abgleich.stand_zum_semester({"quelle": abgleich.STUNDENPLAN_URL.replace(
    abgleich.SEMESTER, "semester1"), "aenderungen": []})
pruefe("Stand eines anderen Semesters wird verworfen", stand is None)
pruefe("Erstlauf ohne Stand", abgleich.stand_zum_semester(None) == (None, []))

print()
if fehler:
    print(str(len(fehler)) + " Fehler")
    sys.exit(1)
print("Alles in Ordnung.")
