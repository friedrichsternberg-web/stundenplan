-- =========================================================================
-- Post aus allen Postfächern (26.12.2026)
--
-- Bisher: ein Google-Skript lieferte nur wichtige Gmail-Mails, ohne Text.
-- Jetzt: die Funktion post-abholen holt per IMAP aus allen Postfächern
-- alle Mails. Gespeichert werden Kopfdaten und Claudes Ein-Satz-
-- Zusammenfassung, 30 Tage. Der Mail-Text wird nirgends abgelegt.
--
-- Eingespielt am 26.12.2026 über das Supabase-MCP (Migration
-- "post_postfaecher"). Steht hier, damit man nachlesen kann, was es gibt.
-- =========================================================================

-- Je Mail: aus welchem Postfach, Claudes Satz, ob sie gemeldet wurde.
alter table sync.post_eintraege
  add column if not exists postfach text not null default ''
    check (pg_catalog.length(postfach) <= 40),
  add column if not exists zusammenfassung text not null default ''
    check (pg_catalog.length(zusammenfassung) <= 300),
  add column if not exists gemeldet boolean not null default false;

-- Auch Unwichtiges wird jetzt gezeigt (eingeklappt).
alter table sync.post_eintraege drop constraint if exists post_eintraege_gruppe_check;
alter table sync.post_eintraege add constraint post_eintraege_gruppe_check
  check (gruppe in ('noten', 'fristen', 'privat', 'uni', 'unwichtig'));

-- Bis wohin jedes Postfach abgeholt ist. KEINE Passwörter - die stehen
-- nur als Secrets bei den Edge Functions. "fingerabdruck" ist ein kurzer
-- HMAC über die Zugangsdaten: nach einer abgelehnten Anmeldung wird erst
-- wieder versucht, wenn sich das Passwort geändert hat (oder nach 6 Std.).
create table if not exists sync.post_stand (
  schluessel    text primary key check (schluessel ~ '^[A-Z0-9]{1,30}$'),
  name          text not null default '' check (pg_catalog.length(name) <= 40),
  uidvalidity   bigint,
  letzte_uid    bigint,
  abgeholt_am   timestamptz,
  fehler        text not null default '' check (pg_catalog.length(fehler) <= 300),
  fehler_am     timestamptz,
  fingerabdruck text not null default '' check (pg_catalog.length(fingerabdruck) <= 64)
);
alter table sync.post_stand enable row level security;

-- Sperre, damit sich zwei Läufe nicht überholen.
create table if not exists sync.post_lauf (
  id         integer primary key default 1 check (id = 1),
  sperre_bis timestamptz
);
alter table sync.post_lauf enable row level security;
insert into sync.post_lauf (id) values (1) on conflict do nothing;

-- ---- Einliefern (für post-abholen) --------------------------------------

create or replace function public.post_einliefern(p_mails jsonb)
returns table (raum text, kennung text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  insert into sync.post_eintraege as e
    (raum, kennung, postfach, gruppe, absender, betreff, eingegangen, link, zusammenfassung)
  select z.raum,
         left(m->>'kennung', 200),
         left(coalesce(m->>'postfach', ''), 40),
         m->>'gruppe',
         left(coalesce(m->>'absender', ''), 200),
         left(coalesce(m->>'betreff', ''), 300),
         (m->>'eingegangen')::timestamptz,
         case when coalesce(m->>'link', '') ~ '^https://' then left(m->>'link', 500) else '' end,
         left(coalesce(m->>'zusammenfassung', ''), 300)
    from sync.post_zugang z
   cross join lateral pg_catalog.jsonb_array_elements(p_mails) m
   where m->>'gruppe' in ('noten', 'fristen', 'privat', 'uni', 'unwichtig')
     and coalesce(m->>'kennung', '') <> ''
     and (m->>'eingegangen')::timestamptz > now() - interval '30 days'
  on conflict on constraint post_eintraege_pkey do nothing
  returning e.raum, e.kennung;
end;
$$;

create or replace function public.post_gemeldet(p_kennungen text[])
returns void
language sql security definer set search_path = '' as $$
  update sync.post_eintraege set gemeldet = true where kennung = any(p_kennungen);
$$;

-- ---- Lesen (für die App, über die Funktion "post") ----------------------

drop function if exists public.post_lesen(text);
create function public.post_lesen(schluessel text)
returns table (kennung text, postfach text, gruppe text, absender text, betreff text,
               eingegangen timestamptz, link text, zusammenfassung text, gemeldet boolean)
language sql security definer set search_path = '' as $$
  select e.kennung, e.postfach, e.gruppe, e.absender, e.betreff, e.eingegangen, e.link,
         e.zusammenfassung, e.gemeldet
    from sync.post_eintraege e
   where e.raum = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(schluessel, 'UTF8')), 'hex')
     and e.eingegangen > now() - interval '30 days'
   order by e.eingegangen desc
   limit 1500;
$$;

-- Für die Anzeige "zuletzt abgeholt" und Fehler - ohne Fingerabdruck.
create or replace function public.post_postfaecher()
returns table (name text, abgeholt_am timestamptz, fehler text, fehler_am timestamptz)
language sql security definer set search_path = '' as $$
  select s.name, s.abgeholt_am, s.fehler, s.fehler_am from sync.post_stand s order by s.name;
$$;

-- ---- Stand je Postfach (für post-abholen) -------------------------------

create or replace function public.post_stand_lesen()
returns setof sync.post_stand
language sql security definer set search_path = '' as $$
  select * from sync.post_stand;
$$;

create or replace function public.post_stand_setzen(
  p_schluessel text, p_name text, p_uidvalidity bigint, p_letzte_uid bigint,
  p_fehler text, p_fingerabdruck text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into sync.post_stand as s (schluessel, name, uidvalidity, letzte_uid, abgeholt_am,
                                    fehler, fehler_am, fingerabdruck)
  values (p_schluessel, left(coalesce(p_name, ''), 40), p_uidvalidity, p_letzte_uid,
          case when coalesce(p_fehler, '') = '' then now() end,
          left(coalesce(p_fehler, ''), 300),
          case when coalesce(p_fehler, '') <> '' then now() end,
          left(coalesce(p_fingerabdruck, ''), 64))
  on conflict (schluessel) do update set
    name          = excluded.name,
    -- Bei einem Fehler bleibt der alte Stand: es wird nichts übersprungen.
    uidvalidity   = coalesce(excluded.uidvalidity, s.uidvalidity),
    letzte_uid    = coalesce(excluded.letzte_uid, s.letzte_uid),
    abgeholt_am   = coalesce(excluded.abgeholt_am, s.abgeholt_am),
    fehler        = excluded.fehler,
    -- Zeit des letzten echten Versuchs (übersprungene Läufe rufen hier
    -- gar nicht an). Daran misst post-abholen die Pause.
    fehler_am     = excluded.fehler_am,
    fingerabdruck = excluded.fingerabdruck;
end;
$$;

create or replace function public.post_lauf_beginnen()
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  frei boolean;
begin
  update sync.post_lauf set sperre_bis = now() + interval '4 minutes'
   where id = 1 and (sperre_bis is null or sperre_bis < now())
  returning true into frei;
  return coalesce(frei, false);
end;
$$;

create or replace function public.post_lauf_beenden()
returns void
language sql security definer set search_path = '' as $$
  update sync.post_lauf set sperre_bis = null where id = 1;
$$;

-- Nur die Edge Functions (service_role) dürfen das alles aufrufen.
revoke all on function public.post_einliefern(jsonb) from public, anon, authenticated;
revoke all on function public.post_gemeldet(text[]) from public, anon, authenticated;
revoke all on function public.post_lesen(text) from public, anon, authenticated;
revoke all on function public.post_postfaecher() from public, anon, authenticated;
revoke all on function public.post_stand_lesen() from public, anon, authenticated;
revoke all on function public.post_stand_setzen(text, text, bigint, bigint, text, text) from public, anon, authenticated;
revoke all on function public.post_lauf_beginnen() from public, anon, authenticated;
revoke all on function public.post_lauf_beenden() from public, anon, authenticated;
grant execute on function public.post_einliefern(jsonb) to service_role;
grant execute on function public.post_gemeldet(text[]) to service_role;
grant execute on function public.post_lesen(text) to service_role;
grant execute on function public.post_postfaecher() to service_role;
grant execute on function public.post_stand_lesen() to service_role;
grant execute on function public.post_stand_setzen(text, text, bigint, bigint, text, text) to service_role;
grant execute on function public.post_lauf_beginnen() to service_role;
grant execute on function public.post_lauf_beenden() to service_role;
