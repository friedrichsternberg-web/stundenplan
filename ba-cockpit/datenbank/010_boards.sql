-- =========================================================================
-- BA-Cockpit, Migration 10: mehrere Boards für die Notizen
--
-- Jede Notiz gehört zu einem Board. Wird ein Board gelöscht, gehen seine
-- Notizen mit. board_id darf leer sein: Vorhandene Notizen und solche, die
-- Claude ohne Board anlegt, nimmt die App beim Öffnen in das erste Board auf.
--
-- Vorhandene Einträge bleiben unverändert. Mehrfaches Ausführen schadet nicht.
-- =========================================================================

create table if not exists public.ba_boards (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am  timestamptz not null default now(),
  name         text not null check (name <> ''),
  reihenfolge  integer not null default 0
);
create index if not exists ba_boards_user_id_idx on public.ba_boards (user_id);

alter table public.ba_notizen
  add column if not exists board_id uuid references public.ba_boards (id) on delete cascade;
create index if not exists ba_notizen_board_id_idx on public.ba_notizen (board_id);

-- Rechte wie bei allen BA-Tabellen: Jeder sieht und ändert nur seine Zeilen.
revoke all on public.ba_boards from anon;
grant select, insert, update, delete on public.ba_boards to authenticated;
alter table public.ba_boards enable row level security;

drop policy if exists "eigene Zeilen lesen" on public.ba_boards;
create policy "eigene Zeilen lesen" on public.ba_boards for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen anlegen" on public.ba_boards;
create policy "eigene Zeilen anlegen" on public.ba_boards for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen aendern" on public.ba_boards;
create policy "eigene Zeilen aendern" on public.ba_boards for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "eigene Zeilen loeschen" on public.ba_boards;
create policy "eigene Zeilen loeschen" on public.ba_boards for delete to authenticated
  using ((select auth.uid()) = user_id);
