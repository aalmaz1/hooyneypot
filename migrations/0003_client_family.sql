-- Only an allowlisted User-Agent family is stored. Historical events stay NULL.
ALTER TABLE events ADD COLUMN client TEXT;
