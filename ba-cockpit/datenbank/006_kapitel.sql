-- =========================================================================
-- BA-Cockpit, Migration 6: Kapitel für Zitate und offene Fragen
--
-- Quellen und Schritte haben die Spalte kapitel_id schon. Jetzt bekommen
-- sie auch Zitate und Fragen, damit die Kapitelseite alles zeigen kann,
-- was zu einem Kapitel gehört.
--
-- Die Spalte darf leer sein. Vorhandene Einträge bleiben unverändert.
-- Wird ein Kapitel gelöscht, bleiben Zitate und Fragen erhalten und
-- verlieren nur die Zuordnung. Die Zugriffsregeln (Row Level Security)
-- gelten je Zeile und decken neue Spalten schon ab.
-- Mehrfaches Ausführen schadet nicht.
-- =========================================================================

alter table public.ba_zitate
  add column if not exists kapitel_id uuid references public.ba_gliederung (id) on delete set null;

alter table public.ba_fragen
  add column if not exists kapitel_id uuid references public.ba_gliederung (id) on delete set null;

-- Indizes, damit Abfragen und das Löschen eines Kapitels schnell bleiben.
create index if not exists ba_zitate_kapitel_id_idx on public.ba_zitate (kapitel_id);
create index if not exists ba_fragen_kapitel_id_idx on public.ba_fragen (kapitel_id);
