-- =========================================================================
-- BA-Cockpit, Migration 15: PDFs, die Claude hinzufügt
--
-- Der Connector kann eine PDF speichern, aber nicht lesen. Seitenzahl und
-- Text ergänzt die App beim Einlesen. Bis dahin bleibt "seiten" leer.
--
-- Vorhandene Einträge bleiben unverändert. Mehrfaches Ausführen schadet nicht.
-- =========================================================================

alter table public.ba_quellen_dateien alter column seiten drop not null;
