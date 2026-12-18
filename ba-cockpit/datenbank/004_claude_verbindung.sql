/* =========================================================================
   BA-Cockpit · Migration 004 · Verbindung zu Claude

   Zwei Tabellen für die Anmeldung des Claude-Connectors
   (supabase/functions/ba-mcp). Gespeichert werden nur Prüfsummen
   (SHA-256) der Codes und Schlüssel, nie die Werte selbst.

   - ba_mcp_codes:  einmalige Anmeldecodes, die Claude nach deiner
                    Zustimmung gegen Schlüssel tauscht (10 Minuten gültig).
   - ba_mcp_tokens: die Schlüssel, mit denen Claude danach in deinem
                    Namen liest und schreibt; löschst du sie, ist Claude
                    getrennt.

   Geschrieben wird nur von der Server-Funktion. Du selbst darfst deine
   eigenen Schlüssel sehen (für die Anzeige "verbunden") und löschen
   (für "Trennen").
   ========================================================================= */

create table public.ba_mcp_codes (
  code_hash    text primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  client_id    text not null,
  redirect_uri text not null,
  challenge    text not null,
  ablauf       timestamptz not null,
  erstellt_am  timestamptz not null default now()
);

create table public.ba_mcp_tokens (
  token_hash  text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  art         text not null check (art in ('access', 'refresh')),
  client_id   text not null,
  ablauf      timestamptz not null,
  erstellt_am timestamptz not null default now()
);

create index ba_mcp_codes_user_id_idx  on public.ba_mcp_codes (user_id);
create index ba_mcp_tokens_user_id_idx on public.ba_mcp_tokens (user_id);

alter table public.ba_mcp_codes  enable row level security;
alter table public.ba_mcp_tokens enable row level security;

/* Aus dem Browser nur lesen und löschen, nie anlegen oder ändern. */
revoke all on public.ba_mcp_codes  from anon, authenticated;
revoke all on public.ba_mcp_tokens from anon, authenticated;
grant select         on public.ba_mcp_codes  to authenticated;
grant select, delete on public.ba_mcp_tokens to authenticated;

create policy "eigene Codes lesen" on public.ba_mcp_codes
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "eigene Schlüssel lesen" on public.ba_mcp_tokens
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "eigene Schlüssel löschen" on public.ba_mcp_tokens
  for delete to authenticated using ((select auth.uid()) = user_id);
