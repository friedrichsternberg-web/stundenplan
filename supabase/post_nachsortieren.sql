-- =========================================================================
-- Post nachsortieren über das Claude-Abo (29.12.2026)
--
-- Ohne ANTHROPIC_API_KEY sortieren in post-abholen feste Stichwort-Regeln,
-- ohne Satz. Dreimal am Tag (9, 14, 19 Uhr) geht eine geplante Aufgabe in
-- Claude die neuen Einträge durch, über den Planer-Connector (planer-mcp,
-- Werkzeuge post_neue_lesen und post_einordnen). Sie sieht nur Postfach,
-- Absender, Betreff und Zeit - der Mail-Text wird ja nirgends gespeichert.
--
-- Eingespielt am 29.12.2026 über das Supabase-MCP (Migration
-- "post_nachsortieren").
-- =========================================================================

alter table sync.post_eintraege
  add column if not exists geprueft boolean not null default false;

-- Was Claude noch nicht gesehen hat. Einträge mit Satz kommen schon von
-- Claude (über die API) und brauchen keinen zweiten Durchgang.
create or replace function public.post_ungeprueft(p_raum text)
returns table (kennung text, postfach text, gruppe text, absender text, betreff text,
               eingegangen timestamptz)
language sql security definer set search_path = '' as $$
  select e.kennung, e.postfach, e.gruppe, e.absender, e.betreff, e.eingegangen
    from sync.post_eintraege e
    join sync.post_zugang z on z.raum = e.raum
   where e.raum = p_raum
     and not e.geprueft
     and e.zusammenfassung = ''
     and e.eingegangen > now() - interval '7 days'
   order by e.eingegangen desc
   limit 100;
$$;

-- Setzt Gruppe und Satz. Nur im eigenen Raum und nur einmal je Mail: was
-- geprüft ist, fasst ein späterer Lauf nicht mehr an.
create or replace function public.post_nachsortieren(p_raum text, p_urteile jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  anzahl integer;
begin
  update sync.post_eintraege e
     set gruppe = u.gruppe,
         zusammenfassung = left(coalesce(u.satz, ''), 200),
         geprueft = true
    from pg_catalog.jsonb_to_recordset(p_urteile) as u(kennung text, gruppe text, satz text)
   where e.raum = p_raum
     and e.raum in (select z.raum from sync.post_zugang z)
     and e.kennung = u.kennung
     and not e.geprueft
     and u.gruppe in ('noten', 'fristen', 'privat', 'uni', 'unwichtig');
  get diagnostics anzahl = row_count;
  return anzahl;
end;
$$;

-- Nur die Edge Functions (service_role) dürfen das aufrufen.
revoke all on function public.post_ungeprueft(text) from public, anon, authenticated;
revoke all on function public.post_nachsortieren(text, jsonb) from public, anon, authenticated;
grant execute on function public.post_ungeprueft(text) to service_role;
grant execute on function public.post_nachsortieren(text, jsonb) to service_role;
