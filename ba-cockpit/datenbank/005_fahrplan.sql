-- =========================================================================
-- BA-Cockpit: Fahrplan
--
-- Etappen führen vom Thema bis zur Abgabe. Jeder Schritt kann zu einer
-- Etappe und zu einem Kapitel gehören.
--
-- Die Datei lässt sich mehrfach ausführen, ohne etwas doppelt anzulegen.
-- Sie löscht keine Spalten, Tabellen oder Einträge.
-- =========================================================================


-- -------------------------------------------------------------------------
-- Tabelle ba_etappen
-- -------------------------------------------------------------------------

create table if not exists public.ba_etappen (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  name          text not null,
  -- Ohne Beginn läuft die Etappe schon, etwa "bis 22.04.".
  beginn        date,
  ende          date,
  -- Ein Satz, woran man erkennt, dass die Etappe geschafft ist.
  fertig_wenn   text,
  -- Setzt nur der Nutzer selbst, nie die App.
  abgeschlossen boolean not null default false,
  reihenfolge   integer not null default 0,
  check (ende is null or beginn is null or ende >= beginn)
);

create index if not exists ba_etappen_user_id_idx on public.ba_etappen (user_id);

-- Rechte und Row Level Security nach dem Muster aus 001_schema.sql.
revoke all on public.ba_etappen from anon;
grant select, insert, update, delete on public.ba_etappen to authenticated;
alter table public.ba_etappen enable row level security;

drop policy if exists "eigene Zeilen lesen" on public.ba_etappen;
create policy "eigene Zeilen lesen" on public.ba_etappen for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen anlegen" on public.ba_etappen;
create policy "eigene Zeilen anlegen" on public.ba_etappen for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen aendern" on public.ba_etappen;
create policy "eigene Zeilen aendern" on public.ba_etappen for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen loeschen" on public.ba_etappen;
create policy "eigene Zeilen loeschen" on public.ba_etappen for delete to authenticated
  using ((select auth.uid()) = user_id);


-- -------------------------------------------------------------------------
-- Neue Spalten für ba_schritte
--
-- "on delete set null": Wird eine Etappe oder ein Kapitel gelöscht, bleibt
-- der Schritt erhalten und verliert nur die Zuordnung.
-- -------------------------------------------------------------------------

alter table public.ba_schritte
  add column if not exists etappe_id   uuid references public.ba_etappen (id) on delete set null,
  add column if not exists kapitel_id  uuid references public.ba_gliederung (id) on delete set null,
  add column if not exists faellig_am  date,
  add column if not exists erledigt_am date;

create index if not exists ba_schritte_etappe_id_idx  on public.ba_schritte (etappe_id);
create index if not exists ba_schritte_kapitel_id_idx on public.ba_schritte (kapitel_id);


-- -------------------------------------------------------------------------
-- Vorbelegung
--
-- Die Kennung des Nutzers wird übergeben, weil auth.uid() in einer
-- Migration leer ist. Hat der Nutzer schon Etappen, passiert nichts.
-- "security invoker" heißt: Row Level Security gilt weiter, niemand kann
-- über die Funktion Zeilen für andere anlegen.
-- -------------------------------------------------------------------------

create or replace function public.ba_fahrplan_anlegen(nutzer uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('ba_fahrplan:' || nutzer::text));
  if exists (select 1 from public.ba_etappen where user_id = nutzer) then
    return false;
  end if;

  insert into public.ba_etappen (user_id, reihenfolge, name, beginn, ende, fertig_wenn) values
    (nutzer, 1, 'Thema und Betreuung',      null,              date '2027-04-22', 'Thema ist vergeben, KI-Erlaubnis und Zweitgutachten sind geklärt'),
    (nutzer, 2, 'Literatur',                date '2027-01-04', date '2027-04-18', 'Jeder Theoriebaustein hat mindestens 3 Kernquellen'),
    (nutzer, 3, 'Methodik und Datenzugang', date '2027-02-01', date '2027-04-25', 'Messplan steht, Datenfreigabe liegt vor'),
    (nutzer, 4, 'Erhebung',                 date '2027-04-26', date '2027-05-30', 'Alle geplanten Erhebungstage sind erledigt'),
    (nutzer, 5, 'Auswertung',               date '2027-05-17', date '2027-06-13', 'Die Forschungsfrage lässt sich beantworten'),
    (nutzer, 6, 'Schreiben',                date '2027-04-26', date '2027-06-20', 'Alle Kapitel stehen mindestens als Entwurf'),
    (nutzer, 7, 'Überarbeitung',            date '2027-06-21', date '2027-07-01', 'Alle Kapitel sind fertig, Formalia sind abgehakt'),
    (nutzer, 8, 'Abgabe',                   date '2027-07-02', date '2027-07-05', 'Upload in S.A.M. ist bestätigt');

  -- Eigene Schritte bleiben unberührt, die neuen kommen dahinter.
  insert into public.ba_schritte (user_id, etappe_id, text, reihenfolge)
  select nutzer, etappe.id, vorlage.text,
         vorlage.nummer + coalesce((select max(reihenfolge) from public.ba_schritte where user_id = nutzer), 0)
  from (values
    (1, 1, 'Thema mit Betreuer abstimmen'),
    (2, 1, 'Forschungsfrage formulieren'),
    (3, 1, 'KI-Erlaubnis schriftlich einholen'),
    (4, 1, 'Zweitgutachten klären'),
    (5, 1, 'Sperrvermerk klären'),
    (6, 2, 'Suchbegriffe je Theoriebaustein festlegen'),
    (7, 2, 'In den Datenbanken der HWR suchen'),
    (8, 2, 'Quellen in Zotero sammeln und importieren'),
    (9, 2, 'Kernquellen lesen und Zitate eintragen'),
    (10, 3, 'Erhebungsmethode festlegen'),
    (11, 3, 'Messplan erstellen'),
    (12, 3, 'Datenfreigabe im Betrieb anfragen'),
    (13, 3, 'Messung einmal testen'),
    (14, 4, 'Erhebungstage je Auslastung festlegen'),
    (15, 4, 'An den Erhebungstagen messen'),
    (16, 4, 'Gespräche führen und protokollieren'),
    (17, 4, 'Daten außerhalb der App sichern'),
    (18, 5, 'Daten bereinigen'),
    (19, 5, 'Daten in JASP auswerten'),
    (20, 5, 'Ergebnisse mit der Theorie vergleichen'),
    (21, 5, 'Forschungsfrage beantworten'),
    (22, 6, 'Gliederung mit Betreuer abstimmen'),
    (23, 6, 'Theorie schreiben'),
    (24, 6, 'Methodik schreiben'),
    (25, 6, 'Ergebnisse und Diskussion schreiben'),
    (26, 6, 'Einleitung und Schluss schreiben'),
    (27, 7, 'Roten Faden prüfen'),
    (28, 7, 'Stil und Rechtschreibung prüfen'),
    (29, 7, 'Belege mit Literaturverzeichnis abgleichen'),
    (30, 7, 'Formalia abhaken'),
    (31, 7, 'Korrektur lesen lassen'),
    (32, 8, 'Word und PDF erstellen'),
    (33, 8, 'Ehrenwörtliche Erklärung unterschreiben'),
    (34, 8, 'Digitalen Anhang prüfen'),
    (35, 8, 'In S.A.M. hochladen'),
    (36, 8, 'Bestätigung des Uploads speichern')
  ) as vorlage (nummer, etappe, text)
  join public.ba_etappen as etappe on etappe.user_id = nutzer and etappe.reihenfolge = vorlage.etappe;

  return true;
end;
$$;

revoke execute on function public.ba_fahrplan_anlegen(uuid) from public, anon;
grant execute on function public.ba_fahrplan_anlegen(uuid) to authenticated;


-- Neue Konten bekommen den Fahrplan beim ersten Login. Die Funktion ist
-- sonst unverändert gegenüber 003_fragen_leer.sql.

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

  -- Sperre pro Nutzer: Öffnet der Nutzer die App gleichzeitig auf iPhone
  -- und Laptop, darf die Vorbelegung trotzdem nur einmal entstehen.
  perform pg_advisory_xact_lock(hashtext('ba_startdaten:' || nutzer::text));

  -- Sind schon Termine, Checkpunkte oder Bausteine da, ist die
  -- Vorbelegung bereits erfolgt (oder bewusst gelöscht worden).
  if exists (select 1 from public.ba_termine     where user_id = nutzer)
  or exists (select 1 from public.ba_checkpunkte where user_id = nutzer)
  or exists (select 1 from public.ba_bausteine   where user_id = nutzer) then
    return false;
  end if;

  -- Termine. Der Schreibmonat bleibt leer, bis der Nutzer ihn festlegt.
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

  -- Fahrplan mit Etappen und Schritten.
  perform public.ba_fahrplan_anlegen(nutzer);

  return true;
end;
$$;

-- Nur eingeloggte Nutzer dürfen die Funktion aufrufen.
revoke execute on function public.ba_startdaten_anlegen() from public, anon;
grant execute on function public.ba_startdaten_anlegen() to authenticated;


-- Bestehende Konten bekommen ihn jetzt.
select public.ba_fahrplan_anlegen(konto.user_id)
from (select distinct user_id from public.ba_termine) as konto;
