-- Operator-only recovery for events whose path could not be published safely.
-- The column holds AES-GCM ciphertext, is never selected by the public API, and
-- is removed together with the row by the seven-day retention cleanup. When the
-- deployment does not configure a reveal key, this column stays empty.
ALTER TABLE events ADD COLUMN sealed_path TEXT;
