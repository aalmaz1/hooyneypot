-- Apply once to an existing database. No raw IP or original unknown path is stored.
ALTER TABLE events ADD COLUMN masked_ip TEXT;
ALTER TABLE events ADD COLUMN source_id TEXT;
ALTER TABLE events ADD COLUMN path_hint TEXT;
