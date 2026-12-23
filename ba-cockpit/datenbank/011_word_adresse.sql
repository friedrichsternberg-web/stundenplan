-- =========================================================================
-- BA-Cockpit, Migration 11: Adresse der Word-Datei in OneDrive
--
-- Mit ihr öffnet der Knopf "In Word öffnen" die Arbeit direkt in Word.
--
-- Vorhandene Einträge bleiben unverändert. Mehrfaches Ausführen schadet nicht.
-- =========================================================================

alter table public.ba_word_stand
  add column if not exists adresse text check (adresse like 'https://%');
