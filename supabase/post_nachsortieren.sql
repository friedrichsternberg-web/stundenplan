-- =========================================================================
-- Post nachsortieren über das Claude-Abo (29.12.2026)
--
-- Ohne ANTHROPIC_API_KEY sortieren in post-abholen feste Stichwort-Regeln,
-- ohne Satz. Dreimal am Tag (9, 14, 19 Uhr) geht eine geplante Aufgabe in
-- Claude die neuen Einträge durch, über den Planer-Connector (planer-mcp,
-- Werkzeuge post_neue_lesen und post_einordnen). Sie sieht nur Postfach,
-- Absender, Betreff und Zeit - der Mail-Text wird ja nirgends gespeichert.
--
-- Was dabei als Note, Frist oder persönlich wichtig herauskommt, geht als
-- Benachrichtigung aufs Handy (post_wichtiges_melden).
--
-- Eingespielt am 29.12.2026 über das Supabase-MCP (Migrationen
-- "post_nachsortieren" und "post_wichtiges_melden").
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

-- Schickt eine Benachrichtigung über wichtige Mails, die noch nicht gemeldet
-- sind. Eine Mail: mit Betreff und Satz. Mehrere: eine gemeinsame Meldung,
-- damit das Handy nicht fünfmal hintereinander klingelt. Nur Mails der
-- letzten 24 Stunden (zwischen 19 und 9 Uhr liegen 14).
--
-- Das Melde-Geheimnis steht im Vault unter "stundenplan_melden". Fehlt es,
-- passiert nichts und die Mails bleiben als "nicht gemeldet" stehen.
create or replace function public.post_wichtiges_melden(p_raum text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  geheim  text;
  anzahl  integer;
  v_titel text;
  v_text  text;
  v_marke text;
  namen   text[];
begin
  select s.decrypted_secret into geheim
    from vault.decrypted_secrets s where s.name = 'stundenplan_melden';
  if coalesce(geheim, '') = '' then return 0; end if;

  with wichtig as (
    update sync.post_eintraege e set gemeldet = true
     where e.raum = p_raum
       and e.raum in (select z.raum from sync.post_zugang z)
       and e.geprueft and not e.gemeldet
       and e.gruppe in ('noten', 'fristen', 'privat')
       and e.eingegangen > now() - interval '24 hours'
    returning e.*
  ), zeilen as (
    select w.*,
           case w.gruppe when 'noten' then '🎓 Note' when 'fristen' then '📅 Frist' else '⭐ Wichtig' end as zeichen,
           coalesce(nullif(w.betreff, ''), '(ohne Betreff)') as titelzeile
      from wichtig w
  )
  select count(*)::integer,
         min(z.zeichen || ': ' || z.titelzeile),
         min(z.absender || ' (' || z.postfach || ')'
             || case when z.zusammenfassung <> '' then ' · ' || z.zusammenfassung else '' end),
         min(z.kennung),
         array_agg(z.zeichen || ': ' || left(z.titelzeile, 70)
                   order by pg_catalog.array_position(array['noten', 'fristen', 'privat'], z.gruppe),
                            z.eingegangen desc)
    into anzahl, v_titel, v_text, v_marke, namen
    from zeilen z;

  if anzahl = 0 then return 0; end if;
  if anzahl > 1 then
    v_titel := anzahl || ' wichtige Mails';
    v_text  := pg_catalog.array_to_string(namen[1:4], E'\n')
               || case when anzahl > 4 then E'\n… und ' || (anzahl - 4) || ' weitere' else '' end;
    v_marke := 'sammel-' || pg_catalog.to_char(now(), 'YYYYMMDDHH24MI');
  end if;

  perform net.http_post(
    url     := 'https://copydwpdqpnwjvknsakz.supabase.co/functions/v1/stundenplan-melden',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body    := pg_catalog.jsonb_build_object(
                 'geheimnis', geheim, 'raum', p_raum,
                 'titel', left(v_titel, 120), 'text', left(v_text, 400),
                 'marke', left('post-' || v_marke, 60)),
    timeout_milliseconds := 20000);
  return anzahl;
end;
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
  -- Klemmt das Melden, bleibt die Sortierung trotzdem gespeichert.
  begin
    perform public.post_wichtiges_melden(p_raum);
  exception when others then
    raise warning 'post_wichtiges_melden: %', sqlerrm;
  end;
  return anzahl;
end;
$$;

-- Nur die Edge Functions (service_role) dürfen das aufrufen.
revoke all on function public.post_ungeprueft(text) from public, anon, authenticated;
revoke all on function public.post_nachsortieren(text, jsonb) from public, anon, authenticated;
revoke all on function public.post_wichtiges_melden(text) from public, anon, authenticated, service_role;
grant execute on function public.post_ungeprueft(text) to service_role;
grant execute on function public.post_nachsortieren(text, jsonb) to service_role;
