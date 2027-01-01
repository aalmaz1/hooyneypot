-- Legacy encrypted copies for events recorded before full paths became public.
-- New events do not write this column. If present, APIs may decrypt it with
-- REVEAL_KEY for display but never return the ciphertext itself. The row and
-- its sealed copy are removed together by the seven-day retention cleanup.
ALTER TABLE events ADD COLUMN sealed_path TEXT;
