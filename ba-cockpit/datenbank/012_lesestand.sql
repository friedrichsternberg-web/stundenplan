-- =========================================================================
-- BA-Cockpit, Migration 12: Lesestatus und Kernaussage je Quelle
--
-- Der Lesestatus sagt, wie weit eine Quelle gelesen ist. Vorhandene Quellen
-- stehen danach auf "ungelesen". Die Kernaussage sind eigene Stichworte und
-- darf leer sein. Sonst ändert sich an den Einträgen nichts.
--
-- Die Zugriffsregeln (Row Level Security) gelten je Zeile und decken neue
-- Spalten schon ab. Mehrfaches Ausführen schadet nicht.
-- =========================================================================

alter table public.ba_quellen
  add column if not exists lesestatus text not null default 'ungelesen'
    check (lesestatus in ('ungelesen', 'angelesen', 'gelesen')),
  add column if not exists kernaussage text;
