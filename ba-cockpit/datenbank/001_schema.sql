-- =========================================================================
-- BA-Cockpit: Datenbankschema
--
-- Alle Tabellen beginnen mit "ba_", weil sie im selben Supabase-Projekt
-- liegen wie der Planer und die anderen Apps. So sieht man sofort, was
-- zur Bachelorarbeit gehört.
--
-- Jede Tabelle hat eine Spalte user_id. Sie wird beim Anlegen automatisch
-- mit der Kennung des eingeloggten Nutzers gefüllt. Row Level Security
-- sorgt dafür, dass jeder Nutzer nur seine eigenen Zeilen sieht und
-- ändert. Unternehmensdaten (Umsätze, Personalkosten) gehören nicht
-- hierher, offene Fragen dazu stehen nur als Stichwort in ba_fragen.
-- =========================================================================


-- -------------------------------------------------------------------------
-- Modul 5 zuerst, weil ba_quellen auf ein Gliederungskapitel verweist.
-- -------------------------------------------------------------------------

-- Die Gliederung als Baum: Jeder Punkt kennt seinen Oberpunkt. Die
-- Dezimalnummer (1.1.1) wird in der App aus Oberpunkt und Position
-- berechnet und deshalb nicht gespeichert.
create table public.ba_gliederung (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  parent_id     uuid references public.ba_gliederung (id) on delete cascade,
  position      integer not null default 0,
  titel         text not null,
  soll_seiten   numeric(4,1),
  ist_seiten    numeric(4,1) not null default 0,
  status        text not null default 'offen'
                check (status in ('offen', 'entwurf', 'ueberarbeitet', 'fertig')),
  -- Einleitung und Schluss haben eine eigene Seitenregel (1 bis 2 Seiten).
  rolle         text not null default 'normal'
                check (rolle in ('normal', 'einleitung', 'schluss'))
);

-- Die erweiterbare Wortliste für den Stilcheck.
create table public.ba_fuellwoerter (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  wort          text not null
);


-- -------------------------------------------------------------------------
-- Modul 1: Cockpit
-- -------------------------------------------------------------------------

-- Alle Termine für Countdowns und Phasenberechnung. Der Schlüssel
-- markiert die festen Termine, damit die App zum Beispiel die Abgabe
-- findet, auch wenn die Bezeichnung umbenannt wird.
create table public.ba_termine (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  bezeichnung   text not null,
  -- Darf leer sein, solange ein Termin noch nicht feststeht (Schreibmonat).
  beginn        date,
  -- Nur bei Zeiträumen gefüllt, etwa bei der mündlichen Prüfung.
  ende          date,
  hinweis       text,
  schluessel    text
                check (schluessel in ('themenvergabe', 'praxisbeginn', 'abgabe', 'pruefung', 'schreibmonat')),
  reihenfolge   integer not null default 0,
  check (ende is null or beginn is null or ende >= beginn)
);

-- Die drei nächsten Schritte, die Friedrich selbst pflegt.
create table public.ba_schritte (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  text          text not null,
  erledigt      boolean not null default false,
  reihenfolge   integer not null default 0
);

-- Eine gemeinsame Tabelle für alle abhakbaren Listen. So braucht die App
-- nur einen Baustein für Abgabe-Checkliste, Formalia und Selbstcheck.
create table public.ba_checkpunkte (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  liste         text not null check (liste in ('abgabe', 'formalia', 'selbstcheck')),
  -- Unterteilung innerhalb einer Liste, etwa das Bewertungsfeld im Selbstcheck.
  gruppe        text,
  text          text not null,
  erledigt      boolean not null default false,
  -- Nur im Selbstcheck genutzt.
  ampel         text check (ampel in ('rot', 'gelb', 'gruen')),
  -- Markiert Punkte, deren Haken die App selbst setzt, zum Beispiel
  -- "Digitaler Anhang vollständig" aus dem Anhang-Register.
  automatik     text check (automatik in ('anhang_vollstaendig')),
  reihenfolge   integer not null default 0
);


-- -------------------------------------------------------------------------
-- Modul 4: Literatur
-- -------------------------------------------------------------------------

-- Jede Quelle mit allen Angaben für Kurzbeleg und Literaturverzeichnis.
-- Autoren und Herausgeber sind Listen der Form
-- [{"nachname": "Müller", "vorname": "Anna"}, ...].
create table public.ba_quellen (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am    timestamptz not null default now(),
  typ            text not null
                 check (typ in ('buch', 'zeitschriftenartikel', 'sammelwerksbeitrag', 'dissertation',
                                'internetquelle', 'datenquelle', 'unternehmensintern')),
  autoren        jsonb not null default '[]'::jsonb check (jsonb_typeof(autoren) = 'array'),
  -- Leer bedeutet "o.J." im Verzeichnis.
  jahr           integer check (jahr between 1500 and 2100),
  titel          text not null,
  herausgeber    jsonb not null default '[]'::jsonb check (jsonb_typeof(herausgeber) = 'array'),
  sammelwerk     text,
  zeitschrift    text,
  jahrgang       text,
  heft           text,
  ort            text,
  auflage        text,
  seite_von      integer check (seite_von > 0),
  seite_bis      integer,
  website_name   text,
  doi            text,
  url            text,
  abrufdatum     date,
  status         text not null default 'ergaenzung'
                 check (status in ('kernquelle', 'ergaenzung', 'aussortiert')),
  wissenschaftlich boolean not null default true,
  primaerquelle  boolean not null default true,
  standardwerk   boolean not null default false,
  kapitel_id     uuid references public.ba_gliederung (id) on delete set null,
  pdf_vorhanden  boolean not null default false,
  pdf_dateiname  text,
  check (seite_bis is null or seite_von is null or seite_bis >= seite_von)
);

-- Die Theoriebausteine, vorbelegt und von Friedrich erweiterbar.
create table public.ba_bausteine (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  name          text not null,
  reihenfolge   integer not null default 0
);

-- Verknüpft Quellen mit Bausteinen, weil eine Quelle mehrere Bausteine
-- haben kann. Wird eine Quelle oder ein Baustein gelöscht, verschwindet
-- die Verknüpfung mit.
create table public.ba_quellen_bausteine (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  quelle_id     uuid not null references public.ba_quellen (id) on delete cascade,
  baustein_id   uuid not null references public.ba_bausteine (id) on delete cascade,
  primary key (quelle_id, baustein_id)
);

-- Zitat-Stichworte mit Seite. Die Seiten sind zwei Zahlen, damit die App
-- "S. 45 f." oder "S. 45-48" nach festen Regeln bilden kann.
create table public.ba_zitate (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  quelle_id     uuid not null references public.ba_quellen (id) on delete cascade,
  seite_von     integer check (seite_von > 0),
  seite_bis     integer,
  inhalt        text not null,
  woertlich     boolean not null default false,
  geprueft      boolean not null default false,
  check (seite_bis is null or seite_von is null or seite_bis >= seite_von)
);


-- -------------------------------------------------------------------------
-- Modul 6: Offene Fragen und Nachweise
-- -------------------------------------------------------------------------

-- Offene Fragen an Betrieb und Hochschule, nur als Stichworte.
create table public.ba_fragen (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am     timestamptz not null default now(),
  frage           text not null,
  ansprechpartner text,
  thema           text,
  status          text not null default 'offen'
                  check (status in ('offen', 'angefragt', 'geklaert')),
  datum           date,
  ergebnis        text
);

-- Protokoll jedes KI-Einsatzes. Daraus wird am Ende das KI-Verzeichnis
-- im HWR-Format exportiert.
create table public.ba_ki_protokoll (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am      timestamptz not null default now(),
  werkzeug         text not null,
  version          text,
  datum            date not null default current_date,
  einsatzform      text not null
                   check (einsatzform in ('recherche', 'rechtschreibung', 'formatierung')),
  betroffene_teile text,
  prompt           text,
  output_kurz      text,
  eigene_pruefung  text
);

-- Nachweis über geführte Gespräche und ihren Stand im digitalen Anhang.
create table public.ba_gespraeche (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am     timestamptz not null default now(),
  -- Name oder nur die Position, falls das Gespräch vertraulich ist.
  partner         text not null,
  vertraulich     boolean not null default false,
  unternehmen     text,
  datum           date,
  art             text check (art in ('persoenlich', 'telefonisch')),
  protokollart    text not null default 'keins'
                  check (protokollart in ('keins', 'inhaltsprotokoll', 'wortprotokoll')),
  audio_vorhanden boolean not null default false,
  im_anhang       boolean not null default false
);

-- Register aller Dateien im digitalen Anhang.
create table public.ba_anhang (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  erstellt_am   timestamptz not null default now(),
  dateiname     text not null,
  art           text not null default 'sonstiges'
                check (art in ('internetquelle', 'intern', 'gespraechsprotokoll', 'audio',
                               'ki_erlaubnis', 'sonstiges')),
  abgelegt      boolean not null default false
);


-- -------------------------------------------------------------------------
-- Eindeutigkeit
-- -------------------------------------------------------------------------

-- Jeder feste Termin darf es pro Nutzer nur einmal geben.
create unique index ba_termine_schluessel_eindeutig
  on public.ba_termine (user_id, schluessel) where schluessel is not null;

-- Kein Baustein und kein Füllwort doppelt, Groß- und Kleinschreibung egal.
create unique index ba_bausteine_name_eindeutig on public.ba_bausteine (user_id, lower(name));
create unique index ba_fuellwoerter_wort_eindeutig on public.ba_fuellwoerter (user_id, lower(wort));


-- -------------------------------------------------------------------------
-- Indizes für Fremdschlüssel, damit Abfragen und Löschungen schnell bleiben.
-- Die user_id-Indizes legt der Block unten für alle Tabellen an.
-- -------------------------------------------------------------------------

create index ba_gliederung_parent_id_idx        on public.ba_gliederung (parent_id);
create index ba_quellen_kapitel_id_idx          on public.ba_quellen (kapitel_id);
create index ba_quellen_bausteine_baustein_idx  on public.ba_quellen_bausteine (baustein_id);
create index ba_zitate_quelle_id_idx            on public.ba_zitate (quelle_id);


-- -------------------------------------------------------------------------
-- Rechte und Row Level Security für alle BA-Tabellen
--
-- Die Schleife macht für jede Tabelle dasselbe, damit keine vergessen wird:
--   1. Nicht eingeloggte Besucher (Rolle anon) bekommen gar keine Rechte.
--   2. Eingeloggte Nutzer (Rolle authenticated) dürfen lesen und schreiben,
--      aber nur dort, wo die Policies es zulassen.
--   3. Row Level Security wird eingeschaltet.
--   4. Vier Policies: Lesen, Anlegen, Ändern und Löschen jeweils nur für
--      Zeilen, deren user_id die eigene ist. "(select auth.uid())" statt
--      "auth.uid()" ist die von Supabase empfohlene Schreibweise, weil die
--      Kennung so nur einmal pro Abfrage ermittelt wird.
--   5. Ein Index auf user_id, weil jede Policy danach filtert.
-- -------------------------------------------------------------------------

do $$
declare
  tabelle text;
begin
  foreach tabelle in array array[
    'ba_gliederung', 'ba_fuellwoerter', 'ba_termine', 'ba_schritte', 'ba_checkpunkte',
    'ba_quellen', 'ba_bausteine', 'ba_quellen_bausteine', 'ba_zitate',
    'ba_fragen', 'ba_ki_protokoll', 'ba_gespraeche', 'ba_anhang'
  ]
  loop
    execute format('revoke all on public.%I from anon', tabelle);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tabelle);
    execute format('alter table public.%I enable row level security', tabelle);

    execute format(
      'create policy "eigene Zeilen lesen" on public.%I for select to authenticated
         using ((select auth.uid()) = user_id)', tabelle);
    execute format(
      'create policy "eigene Zeilen anlegen" on public.%I for insert to authenticated
         with check ((select auth.uid()) = user_id)', tabelle);
    execute format(
      'create policy "eigene Zeilen aendern" on public.%I for update to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', tabelle);
    execute format(
      'create policy "eigene Zeilen loeschen" on public.%I for delete to authenticated
         using ((select auth.uid()) = user_id)', tabelle);

    execute format('create index %I on public.%I (user_id)', tabelle || '_user_id_idx', tabelle);
  end loop;
end
$$;
