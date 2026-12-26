-- =========================================================================
-- BA-Cockpit, Migration 14: Nachweise und Selbstcheck
--
-- 1. ba_ki_erlaubnis: eine Zeile je Nutzer. Hat der Gutachter KI erlaubt,
--    und seit wann gilt dieser Stand?
-- 2. ba_ki_protokoll.anhang_id: der Chatverlauf aus dem Anhang-Register.
--    Wird die Datei dort gelöscht, bleibt der KI-Eintrag bestehen.
-- 3. Selbstcheck: Punkte aus der HWR-Gutachtenvorlage, noch ohne Ampel.
--    Ein Bewertungsfeld mit eigenen Punkten bleibt, wie es ist.
--
-- Vorhandene Einträge bleiben unverändert. Mehrfaches Ausführen legt
-- nichts doppelt an.
-- =========================================================================

create table if not exists public.ba_ki_erlaubnis (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am  timestamptz not null default now(),
  status       text not null default 'offen' check (status in ('offen', 'angefragt', 'erteilt', 'abgelehnt')),
  -- Seit wann der Status gilt.
  datum        date
);

-- Rechte wie bei allen BA-Tabellen: Jeder sieht und ändert nur seine Zeile.
revoke all on public.ba_ki_erlaubnis from anon;
grant select, insert, update, delete on public.ba_ki_erlaubnis to authenticated;
alter table public.ba_ki_erlaubnis enable row level security;

drop policy if exists "eigene Zeilen lesen" on public.ba_ki_erlaubnis;
create policy "eigene Zeilen lesen" on public.ba_ki_erlaubnis for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen anlegen" on public.ba_ki_erlaubnis;
create policy "eigene Zeilen anlegen" on public.ba_ki_erlaubnis for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen aendern" on public.ba_ki_erlaubnis;
create policy "eigene Zeilen aendern" on public.ba_ki_erlaubnis for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen loeschen" on public.ba_ki_erlaubnis;
create policy "eigene Zeilen loeschen" on public.ba_ki_erlaubnis for delete to authenticated
  using ((select auth.uid()) = user_id);


alter table public.ba_ki_protokoll
  add column if not exists anhang_id uuid references public.ba_anhang (id) on delete set null;
create index if not exists ba_ki_protokoll_anhang_id_idx on public.ba_ki_protokoll (anhang_id);


create or replace function public.ba_selbstcheck_anlegen(nutzer uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('ba_selbstcheck:' || nutzer::text));

  insert into public.ba_checkpunkte (user_id, liste, gruppe, reihenfolge, text)
  select nutzer, 'selbstcheck', vorlage.gruppe, vorlage.nummer, vorlage.text
  from (values
    ('Inhalt', 1, 'Aufgabenstellung formuliert und eingegrenzt'),
    ('Inhalt', 2, 'Thema vollständig erfasst'),
    ('Inhalt', 3, 'Eigenständige Gedankenführung'),
    ('Inhalt', 4, 'Qualität der Ergebnisse'),
    ('Inhalt', 5, 'Anspruchsniveau'),
    ('Inhalt', 6, 'Sachliche Richtigkeit'),
    ('Inhalt', 7, 'Literatur in Breite und Tiefe'),
    ('Struktur und Argumentation', 1, 'Gliederung'),
    ('Struktur und Argumentation', 2, 'Methodik'),
    ('Struktur und Argumentation', 3, 'Stringenz'),
    ('Struktur und Argumentation', 4, 'Anschaulichkeit und Verständlichkeit'),
    ('Empirie und Praxisbezug', 1, 'Daten erhoben, strukturiert und verarbeitet'),
    ('Empirie und Praxisbezug', 2, 'Praktische Umsetzbarkeit'),
    ('Empirie und Praxisbezug', 3, 'Alternativen dargestellt'),
    ('Empirie und Praxisbezug', 4, 'Objektivität, Validität und Reliabilität'),
    ('Form', 1, 'Stil, Rechtschreibung und Grammatik'),
    ('Form', 2, 'Literaturverzeichnis'),
    ('Form', 3, 'Zitierweise'),
    ('Form', 4, 'Sonstige Formalia')
  ) as vorlage (gruppe, nummer, text)
  where not exists (
    select 1 from public.ba_checkpunkte as punkt
    where punkt.user_id = nutzer and punkt.liste = 'selbstcheck' and punkt.gruppe = vorlage.gruppe
  );
end;
$$;

revoke execute on function public.ba_selbstcheck_anlegen(uuid) from public, anon;
grant execute on function public.ba_selbstcheck_anlegen(uuid) to authenticated;


-- Neue Konten bekommen den Selbstcheck beim ersten Login. Die Funktion ist
-- sonst unverändert gegenüber 005_fahrplan.sql.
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

  -- Selbstcheck nach der Gutachtenvorlage.
  perform public.ba_selbstcheck_anlegen(nutzer);

  return true;
end;
$$;

-- Nur eingeloggte Nutzer dürfen die Funktion aufrufen.
revoke execute on function public.ba_startdaten_anlegen() from public, anon;
grant execute on function public.ba_startdaten_anlegen() to authenticated;


-- Bestehende Konten bekommen ihn jetzt.
select public.ba_selbstcheck_anlegen(konto.user_id)
from (select distinct user_id from public.ba_termine) as konto;
