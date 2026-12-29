#!/usr/bin/env python3
"""
Prueft den Claude-Connector "ba-mcp" des BA-Cockpits von aussen (echter Server).

Geprueft wird, dass niemand ohne Anmeldung hineinkommt, dass sich nur
Claude registrieren kann, dass erfundene Sitzungen und Codes abgewiesen
werden und dass alle BA-Tabellen ohne Anmeldung gesperrt sind.

Den vollen Ablauf mit allen Werkzeugen spielt ein lokaler Test gegen eine
Attrappe der Datenbank durch (339 Pruefungen, 29.12.2026), damit kein
Testkonto im gemeinsamen Supabase-Projekt noetig ist. Dabei versucht ein
Konto in jedem der 18 Bereiche, einen fremden Eintrag zu lesen, zu aendern
und zu loeschen. Dass jede Anfrage den Nutzer nennt, prueft dauerhaft
tests/test_ba_mcp_regeln.js.

Aufruf:  python3 tests/test_ba_mcp.py
"""

import json
import urllib.error
import urllib.request

URL = "https://copydwpdqpnwjvknsakz.supabase.co"
B = URL + "/functions/v1/ba-mcp"
OEFFENTLICH = "sb_publishable_d7pxVkeMCqwhFsLrupDovA_ag2SmffE"
RUECK = "https://claude.ai/api/mcp/auth_callback"
fehler = []


def pruefe(was, ok, zusatz=""):
    print(("  OK   " if ok else "  FEHL ") + was + (("  -> " + str(zusatz)[:120]) if not ok else ""))
    if not ok:
        fehler.append(was)


def anfrage(url, felder=None, methode="POST", kopf=None, roh=None):
    k = {"Content-Type": "application/json"}
    k.update(kopf or {})
    daten = roh if roh is not None else (json.dumps(felder).encode() if felder is not None else None)

    class Kein(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **kw):
            return None
    try:
        a = urllib.request.build_opener(Kein).open(urllib.request.Request(url, data=daten, headers=k, method=methode), timeout=30)
        return a.status, dict(a.headers), a.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode()


print("\n1. Ohne Anmeldung kein Zugriff")
s, h, t = anfrage(B, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
pruefe("tools/list ohne Schluessel: 401", s == 401, s)
www = h.get("WWW-Authenticate", h.get("www-authenticate", ""))
pruefe("401 nennt die Anmelde-Metadaten", "ba-mcp/.well-known/oauth-protected-resource" in www, www)
s, h, t = anfrage(B, {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "ba_ueberblick"}},
                  kopf={"Authorization": "Bearer erfunden"})
pruefe("erfundener Schluessel: 401", s == 401, s)
s, h, t = anfrage(B, methode="GET")
pruefe("GET auf den Connector: 405", s == 405, s)

print("\n2. Anmeldung")
s, h, t = anfrage(B + "/.well-known/oauth-authorization-server", methode="GET")
meta = json.loads(t)
pruefe("Metadaten mit PKCE S256", s == 200 and meta["code_challenge_methods_supported"] == ["S256"], t)
s, h, t = anfrage(B + "/register", {"redirect_uris": ["https://boese.example/cb"]})
pruefe("fremde Ruecksprungadresse: 400", s == 400, s)
s, h, t = anfrage(B + "/register", {"redirect_uris": [RUECK], "client_name": "Claude"})
client = json.loads(t)
pruefe("Claude kann sich registrieren", s == 201 and client["client_id"].startswith("ba-"), t)
abfrage = "response_type=code&code_challenge_method=S256&code_challenge=abc&state=s1&client_id=" + client["client_id"] + "&redirect_uri=" + RUECK
s, h, t = anfrage(B + "/authorize?" + abfrage, methode="GET")
ort = h.get("Location", h.get("location", ""))
pruefe("authorize leitet zur Verbinden-Seite", s == 302 and ort.startswith("https://friedrichsternberg-web.github.io/stundenplan/ba-cockpit/verbinden.html?"), ort)
s, h, t = anfrage(B + "/authorize?" + abfrage.replace(RUECK, "https://boese.example/cb"), methode="GET")
pruefe("authorize mit fremder Adresse: 400", s == 400, s)
grund = {"client_id": client["client_id"], "redirect_uri": RUECK, "code_challenge": "abc", "state": "s1"}
s, h, t = anfrage(B + "/verbinden", dict(grund, sitzung="erfunden"))
pruefe("verbinden mit erfundener Sitzung: 401", s == 401, (s, t))
s, h, t = anfrage(B + "/verbinden", dict(grund))
pruefe("verbinden ohne Sitzung: 401", s == 401, (s, t))
s, h, t = anfrage(B + "/token", roh=b"grant_type=authorization_code&code=erfunden&code_verifier=" + b"x" * 50,
                  kopf={"Content-Type": "application/x-www-form-urlencoded"})
pruefe("erfundener Code: invalid_grant", s == 400 and "invalid_grant" in t, (s, t))
s, h, t = anfrage(B + "/token", roh=b"grant_type=refresh_token&refresh_token=erfunden",
                  kopf={"Content-Type": "application/x-www-form-urlencoded"})
pruefe("erfundener Erneuerungsschluessel: invalid_grant", s == 400 and "invalid_grant" in t, (s, t))

print("\n3. Alle BA-Tabellen ohne Anmeldung gesperrt")
TABELLEN = ["ba_mcp_tokens", "ba_mcp_codes", "ba_anhang", "ba_bausteine", "ba_boards", "ba_checkpunkte",
            "ba_datenzugang", "ba_erhebungstage", "ba_etappen", "ba_fragen", "ba_fuellwoerter", "ba_gespraeche",
            "ba_gliederung", "ba_ki_erlaubnis", "ba_ki_protokoll", "ba_notizen", "ba_quellen",
            "ba_quellen_bausteine", "ba_quellen_dateien", "ba_quellen_texte", "ba_schritte", "ba_termine",
            "ba_word_stand", "ba_zitate"]
for tabelle in TABELLEN:
    s, h, t = anfrage(URL + "/rest/v1/" + tabelle + "?select=*", methode="GET", kopf={"apikey": OEFFENTLICH})
    pruefe(tabelle + " lesen gesperrt", s in (401, 403) or t.strip() == "[]", (s, t[:80]))
    s, h, t = anfrage(URL + "/rest/v1/" + tabelle, {}, kopf={"apikey": OEFFENTLICH})
    pruefe(tabelle + " schreiben gesperrt", s in (401, 403), (s, t[:80]))

print()
if fehler:
    print("FEHLGESCHLAGEN:", ", ".join(fehler))
    raise SystemExit(1)
print("Alle Pruefungen bestanden.")
