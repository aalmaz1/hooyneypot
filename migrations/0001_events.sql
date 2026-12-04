CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  category TEXT NOT NULL,
  target TEXT NOT NULL,
  method TEXT NOT NULL,
  country TEXT NOT NULL
);
CREATE INDEX events_created_at ON events(created_at);
-- A global write budget also prevents unbounded storage during floods.
CREATE TABLE budgets (day TEXT PRIMARY KEY, count INTEGER NOT NULL);
