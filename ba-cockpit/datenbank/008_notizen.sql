-- =========================================================================
-- BA-Cockpit, Migration 8: Notizbrett
--
-- Eine Zeile je Notizfeld. x und y sagen, wo es auf dem Brett liegt, in
-- Pixeln von links oben. Sind sie leer, hat das Feld noch keinen Platz,
-- etwa weil Claude oder das iPhone es angelegt hat. Am PC bekommt es dann
-- den nächsten freien. Die Höhe richtet sich nach dem Text.
--
-- Vorhandene Einträge bleiben unverändert. Mehrfaches Ausführen schadet nicht.
-- =========================================================================

create table if not exists public.ba_notizen (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am  timestamptz not null default now(),
  text         text not null default '',
  farbe        text not null default 'weiss' check (farbe in ('weiss', 'gelb', 'gruen', 'blau', 'rosa')),
  x            integer check (x >= 0),
  y            integer check (y >= 0),
  breite       integer not null default 280 check (breite between 160 and 800)
);

create index if not exists ba_notizen_user_id_idx on public.ba_notizen (user_id);

-- Rechte wie bei allen BA-Tabellen: Jeder sieht und ändert nur seine Zeilen.
revoke all on public.ba_notizen from anon;
grant select, insert, update, delete on public.ba_notizen to authenticated;
alter table public.ba_notizen enable row level security;

drop policy if exists "eigene Zeilen lesen" on public.ba_notizen;
create policy "eigene Zeilen lesen" on public.ba_notizen for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen anlegen" on public.ba_notizen;
create policy "eigene Zeilen anlegen" on public.ba_notizen for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen aendern" on public.ba_notizen;
create policy "eigene Zeilen aendern" on public.ba_notizen for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen loeschen" on public.ba_notizen;
create policy "eigene Zeilen loeschen" on public.ba_notizen for delete to authenticated
  using ((select auth.uid()) = user_id);
