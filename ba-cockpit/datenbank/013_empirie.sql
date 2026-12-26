-- =========================================================================
-- BA-Cockpit, Migration 13: Empirie
--
-- Zwei neue Tabellen: Erhebungstage und die Liste der benötigten Daten. Bei
-- Gesprächen kommt dazu, ob eine Einwilligung vorliegt. Vorhandene Gespräche
-- stehen danach auf "nein", sonst ändert sich an den Einträgen nichts.
--
-- Messwerte und Firmenzahlen gehören nicht in die Datenbank. Mehrfaches
-- Ausführen schadet nicht.
-- =========================================================================

create table if not exists public.ba_erhebungstage (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am      timestamptz not null default now(),
  datum            date not null,
  -- Welche Auslastung an dem Tag erwartet wird.
  auslastung       text not null check (auslastung in ('niedrig', 'mittel', 'hoch')),
  attraktionen     text,
  status           text not null default 'geplant' check (status in ('geplant', 'erledigt', 'ausgefallen')),
  -- Wetter oder Besonderheiten.
  notiz            text,
  -- Die Daten selbst liegen außerhalb der App. Hier steht nur, ob sie gesichert sind.
  daten_gesichert  boolean not null default false
);
create index if not exists ba_erhebungstage_user_id_idx on public.ba_erhebungstage (user_id);

create table if not exists public.ba_datenzugang (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am  timestamptz not null default now(),
  -- Nur die Bezeichnung, keine Werte.
  bezeichnung  text not null check (bezeichnung <> ''),
  status       text not null default 'offen' check (status in ('offen', 'angefragt', 'freigegeben', 'abgelehnt'))
);
create index if not exists ba_datenzugang_user_id_idx on public.ba_datenzugang (user_id);

alter table public.ba_gespraeche
  add column if not exists einwilligung boolean not null default false;


-- Rechte wie bei allen BA-Tabellen: Jeder sieht und ändert nur seine Zeilen.
do $$
declare
  tabelle text;
begin
  foreach tabelle in array array['ba_erhebungstage', 'ba_datenzugang']
  loop
    execute format('revoke all on public.%I from anon', tabelle);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tabelle);
    execute format('alter table public.%I enable row level security', tabelle);

    execute format('drop policy if exists "eigene Zeilen lesen" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen lesen" on public.%I for select to authenticated
      using ((select auth.uid()) = user_id)', tabelle);
    execute format('drop policy if exists "eigene Zeilen anlegen" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen anlegen" on public.%I for insert to authenticated
      with check ((select auth.uid()) = user_id)', tabelle);
    execute format('drop policy if exists "eigene Zeilen aendern" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen aendern" on public.%I for update to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tabelle);
    execute format('drop policy if exists "eigene Zeilen loeschen" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen loeschen" on public.%I for delete to authenticated
      using ((select auth.uid()) = user_id)', tabelle);
  end loop;
end $$;
