-- =========================================================================
-- BA-Cockpit, Migration 9: PDF-Dateien zu Quellen und Suche darin
--
-- Die PDF selbst liegt im privaten Speicher "ba-quellen" von Supabase, unter
-- <Nutzer>/<Datei>.pdf. Der Text jeder Seite steht in ba_quellen_texte, damit
-- sich alle Quellen auf einmal durchsuchen lassen.
--
-- Vorhandene Einträge bleiben unverändert. Mehrfaches Ausführen schadet nicht.
-- =========================================================================

-- Der Speicher ist privat. Er nimmt nur PDFs bis 50 MB an, mehr erlaubt der
-- kostenlose Tarif nicht.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ba-quellen', 'ba-quellen', false, 52428800, array['application/pdf'])
on conflict (id) do nothing;

-- Der erste Ordner im Pfad ist die Nutzerkennung. Nur dieser Nutzer kommt an
-- die Dateien darin.
drop policy if exists "eigene BA-Quellen lesen" on storage.objects;
create policy "eigene BA-Quellen lesen" on storage.objects for select to authenticated
  using (bucket_id = 'ba-quellen' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "eigene BA-Quellen hochladen" on storage.objects;
create policy "eigene BA-Quellen hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'ba-quellen' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "eigene BA-Quellen ersetzen" on storage.objects;
create policy "eigene BA-Quellen ersetzen" on storage.objects for update to authenticated
  using (bucket_id = 'ba-quellen' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'ba-quellen' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "eigene BA-Quellen loeschen" on storage.objects;
create policy "eigene BA-Quellen loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'ba-quellen' and (storage.foldername(name))[1] = (select auth.uid())::text);


-- Eine Zeile je Datei. textseiten ist leer, solange der Text noch nicht
-- eingelesen ist, und 0, wenn die PDF nur aus Bildern besteht (Scan).
create table if not exists public.ba_quellen_dateien (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am  timestamptz not null default now(),
  quelle_id    uuid not null references public.ba_quellen (id) on delete cascade,
  name         text not null,
  groesse      bigint not null check (groesse > 0),
  seiten       integer not null check (seiten > 0),
  textseiten   integer check (textseiten >= 0)
);
create index if not exists ba_quellen_dateien_user_id_idx on public.ba_quellen_dateien (user_id);
create index if not exists ba_quellen_dateien_quelle_id_idx on public.ba_quellen_dateien (quelle_id);

-- Der Text je Seite. "suchtext" ist die vereinfachte Fassung für die Suche:
-- klein geschrieben, ä als ae, ohne Satzzeichen und Worttrennungen.
create table if not exists public.ba_quellen_texte (
  datei_id     uuid not null references public.ba_quellen_dateien (id) on delete cascade,
  seite        integer not null check (seite > 0),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text         text not null,
  suchtext     text not null,
  primary key (datei_id, seite)
);
create index if not exists ba_quellen_texte_user_id_idx on public.ba_quellen_texte (user_id);


-- Rechte wie bei allen BA-Tabellen: Jeder sieht und ändert nur seine Zeilen.
do $$
declare
  tabelle text;
begin
  foreach tabelle in array array['ba_quellen_dateien', 'ba_quellen_texte'] loop
    execute format('revoke all on public.%I from anon', tabelle);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tabelle);
    execute format('alter table public.%I enable row level security', tabelle);
    execute format('drop policy if exists "eigene Zeilen lesen" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen lesen" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', tabelle);
    execute format('drop policy if exists "eigene Zeilen anlegen" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen anlegen" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', tabelle);
    execute format('drop policy if exists "eigene Zeilen aendern" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen aendern" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tabelle);
    execute format('drop policy if exists "eigene Zeilen loeschen" on public.%I', tabelle);
    execute format('create policy "eigene Zeilen loeschen" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', tabelle);
  end loop;
end $$;


-- Die Suche. Eine Seite ist ein Treffer, wenn alle Teile darin vorkommen.
-- Je Datei kommen die ersten Seiten zurück, zuerst die mit der ganzen
-- Wortfolge ("stelle"), dazu die Zahl aller Trefferseiten der Datei.
-- "security invoker": Die Zeilenrechte oben gelten auch hier.
create or replace function public.ba_quellen_suchen(
  teile text[],
  stelle text default null,
  nur_datei uuid default null,
  je_datei integer default 3,
  nutzer uuid default auth.uid()
)
returns table (datei_id uuid, seite integer, text text, genau boolean, trefferseiten bigint)
language sql stable security invoker set search_path = ''
as $$
  with treffer as (
    select t.datei_id, t.seite, coalesce(position(stelle in t.suchtext) > 0, false) as genau
    from public.ba_quellen_texte t
    where t.user_id = nutzer
      and (nur_datei is null or t.datei_id = nur_datei)
      and cardinality(teile) > 0
      and not exists (select 1 from unnest(teile) as teil where position(teil in t.suchtext) = 0)
  ), gereiht as (
    select treffer.*,
      count(*) over (partition by treffer.datei_id) as trefferseiten,
      row_number() over (partition by treffer.datei_id order by treffer.genau desc, treffer.seite) as rang
    from treffer
  )
  select g.datei_id, g.seite, t.text, g.genau, g.trefferseiten
  from gereiht g
  join public.ba_quellen_texte t on t.datei_id = g.datei_id and t.seite = g.seite
  where g.rang <= je_datei
  order by g.datei_id, g.rang
$$;
revoke all on function public.ba_quellen_suchen(text[], text, uuid, integer, uuid) from public, anon;
grant execute on function public.ba_quellen_suchen(text[], text, uuid, integer, uuid) to authenticated, service_role;
