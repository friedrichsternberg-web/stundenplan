-- =========================================================================
-- BA-Cockpit: Startdaten
--
-- Die App ruft diese Funktion nach jedem Login auf. Beim allerersten Mal
-- legt sie Termine, Checklisten, Theoriebausteine, Füllwörter und offene
-- Fragen an. Danach erkennt sie, dass schon Daten da sind, und tut nichts.
--
-- "security invoker" heißt: Die Funktion läuft mit den Rechten des
-- eingeloggten Nutzers. Row Level Security gilt also auch hier, und
-- user_id wird automatisch mit der eigenen Kennung gefüllt.
--
-- Den Selbstcheck nach den Bewertungsfeldern füllen wir erst in Modul 5,
-- wenn die Unterpunkte aus der Gutachtenvorlage vorliegen.
-- =========================================================================

create or replace function public.ba_startdaten_anlegen()
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nutzer uuid := auth.uid();
begin
  if nutzer is null then
    raise exception 'Nicht angemeldet.';
  end if;

  -- Sperre pro Nutzer: Öffnet Friedrich die App gleichzeitig auf iPhone
  -- und Laptop, darf die Vorbelegung trotzdem nur einmal entstehen.
  perform pg_advisory_xact_lock(hashtext('ba_startdaten:' || nutzer::text));

  -- Sind schon Termine, Checkpunkte oder Bausteine da, ist die
  -- Vorbelegung bereits erfolgt (oder bewusst gelöscht worden).
  if exists (select 1 from public.ba_termine     where user_id = nutzer)
  or exists (select 1 from public.ba_checkpunkte where user_id = nutzer)
  or exists (select 1 from public.ba_bausteine   where user_id = nutzer) then
    return false;
  end if;

  -- Termine. Der Schreibmonat bleibt leer, bis Friedrich ihn festlegt.
  insert into public.ba_termine (bezeichnung, beginn, ende, hinweis, schluessel, reihenfolge) values
    ('Themenvergabe',       date '2027-04-22', null, null, 'themenvergabe', 1),
    ('Beginn Praxisphase',  date '2027-04-26', null, null, 'praxisbeginn',  2),
    ('Schreibmonat',        null,              null, null, 'schreibmonat',  3),
    ('Abgabe',              date '2027-07-05', null,
       'Bearbeitungszeit 10 Wochen. Abgabe in S.A.M. ist fristgebunden, verspätet droht 5,0.',
       'abgabe', 4),
    ('Mündliche Prüfung',   date '2027-09-13', date '2027-09-30', null, 'pruefung', 5);

  -- Abgabe-Checkliste.
  insert into public.ba_checkpunkte (liste, text, automatik, reihenfolge) values
    ('abgabe', 'Arbeit als Word und PDF (kein Scan)', null, 1),
    ('abgabe', 'Ehrenwörtliche Erklärung im aktuellen Wortlaut, unterschrieben, mit Seitenangabe im Inhaltsverzeichnis', null, 2),
    ('abgabe', 'KI-Erlaubnis des Gutachters liegt vor und ist im digitalen Anhang', null, 3),
    ('abgabe', 'KI-Verzeichnis vollständig (falls KI genutzt)', null, 4),
    ('abgabe', 'Digitaler Anhang vollständig: Internetquellen als PDF, interne Dateien, Gesprächsprotokolle, Audiodateien', 'anhang_vollstaendig', 5),
    ('abgabe', 'Falls Sperrvermerk: Sperrvermerk vor dem Deckblatt, ungesperrte Fassung als Word und PDF im Anhang', null, 6),
    ('abgabe', 'Deckblatt nach HWR-Muster (Erst- und Zweitgutachter eingetragen)', null, 7),
    ('abgabe', 'Upload in S.A.M. erledigt', null, 8);

  -- Formalia-Checkliste nach HWR-Richtlinie.
  insert into public.ba_checkpunkte (liste, text, reihenfolge) values
    ('formalia', 'Reihenfolge: ggf. Sperrvermerk, Deckblatt, Inhaltsverzeichnis, Abkürzungsverzeichnis, Abbildungsverzeichnis (ab 5 Abbildungen), Tabellenverzeichnis (ab 5 Tabellen), Haupttext, Literaturverzeichnis, KI-Verzeichnis, Anhang, Ehrenwörtliche Erklärung', 1),
    ('formalia', 'Verzeichnisse römisch nummeriert, ab erster Textseite arabisch, Seitenzahl oben', 2),
    ('formalia', 'Times New Roman 12 pt, Zeilenabstand 1,5, Fußnoten und Abbildungsangaben 10 pt', 3),
    ('formalia', 'Ränder: rechts 30 bis 35 mm, links ca. 21 mm, oben ca. 30 mm, unten ca. 20 mm', 4),
    ('formalia', 'Silbentrennung aktiv, Abbildungen und Tabellen zentriert', 5),
    ('formalia', 'Fußnoten beginnen groß und enden mit Punkt, keine Mischung aus Fußnoten und Belegen im Text', 6),
    ('formalia', 'Tabellen mit Überschrift und vollständig eingerahmt, Abbildungen mit Unterschrift und Quelle („Eigene Darstellung“ bzw. „In Anlehnung an“)', 7),
    ('formalia', 'Formeln nummeriert und erklärt, verwendete Software genannt', 8),
    ('formalia', 'Einleitung enthält Problemstellung, Zielsetzung, Methodik und Grobgliederung', 9);

  -- Theoriebausteine.
  insert into public.ba_bausteine (name, reihenfolge) values
    ('Crowding', 1),
    ('Kapazität und Warteschlangen', 2),
    ('Freizeitpark-Kontext', 3),
    ('Guest Experience', 4),
    ('Tragfähigkeit', 5),
    ('Wirtschaftlichkeit', 6),
    ('Methodik', 7);

  -- Füllwörter für den Stilcheck. Die Liste ist in der App erweiterbar.
  insert into public.ba_fuellwoerter (wort) values
    ('auch'), ('dann'), ('eigentlich'), ('quasi'), ('sozusagen');

  -- Offene Fragen. Ansprechpartner und Thema trägt Friedrich selbst ein.
  insert into public.ba_fragen (frage) values
    ('Werden die Tagesbesucher gezählt?'),
    ('Dürfen Kassendaten einer Saison verwendet werden?'),
    ('Gibt es Personalkosten pro Tag?'),
    ('Ist ein Sperrvermerk nötig?'),
    ('Wer sind Erst- und Zweitgutachter?'),
    ('Erlaubt der Gutachter KI für Recherche und Rechtschreibung?');

  return true;
end;
$$;

-- Nur eingeloggte Nutzer dürfen die Funktion aufrufen.
revoke execute on function public.ba_startdaten_anlegen() from public, anon;
grant execute on function public.ba_startdaten_anlegen() to authenticated;
