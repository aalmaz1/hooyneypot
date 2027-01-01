-- Apply once to an existing database. Raw IPs and query strings are not stored;
-- path_hint contains the full requested path for the public event stream.
ALTER TABLE events ADD COLUMN masked_ip TEXT;
ALTER TABLE events ADD COLUMN source_id TEXT;
ALTER TABLE events ADD COLUMN path_hint TEXT;
