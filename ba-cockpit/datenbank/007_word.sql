-- =========================================================================
-- BA-Cockpit, Migration 7: Word-Anbindung
--
-- Die App liest die Word-Datei im Browser. In die Datenbank kommen nur
-- Überschriften, Seitenzahlen und der Stand der Datei, nie der Text.
--
-- 1. ba_gliederung.word_id: die Kennung, die Word einer Überschrift gibt.
--    Daran erkennt die App ein Kapitel wieder, auch wenn es umbenannt oder
--    verschoben wurde. Leer bei Kapiteln, die nur in der App stehen.
-- 2. ba_word_stand: eine Zeile je Nutzer. Welche Datei wurde zuletzt
--    gelesen, wann wurde sie in Word gespeichert, wie lang ist sie?
--
-- Vorhandene Einträge bleiben unverändert. Mehrfaches Ausführen schadet nicht.
-- =========================================================================

alter table public.ba_gliederung add column if not exists word_id text;

create table if not exists public.ba_word_stand (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am     timestamptz not null default now(),
  dateiname       text not null,
  gespeichert_am  timestamptz not null,
  gelesen_am      timestamptz not null default now(),
  seiten          integer,
  woerter         integer
);

-- Rechte wie bei allen BA-Tabellen: Jeder sieht und ändert nur seine Zeile.
revoke all on public.ba_word_stand from anon;
grant select, insert, update, delete on public.ba_word_stand to authenticated;
alter table public.ba_word_stand enable row level security;

drop policy if exists "eigene Zeilen lesen" on public.ba_word_stand;
create policy "eigene Zeilen lesen" on public.ba_word_stand for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen anlegen" on public.ba_word_stand;
create policy "eigene Zeilen anlegen" on public.ba_word_stand for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen aendern" on public.ba_word_stand;
create policy "eigene Zeilen aendern" on public.ba_word_stand for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen loeschen" on public.ba_word_stand;
create policy "eigene Zeilen loeschen" on public.ba_word_stand for delete to authenticated
  using ((select auth.uid()) = user_id);
