-- Apply once before deploying the history update. No historical backfill.
CREATE TABLE history_meta (id INTEGER PRIMARY KEY CHECK(id=1), started_at INTEGER NOT NULL);
INSERT INTO history_meta VALUES (1, CAST(strftime('%s','now') AS INTEGER));
CREATE TABLE daily_history (
  day TEXT PRIMARY KEY,
  global_limited INTEGER NOT NULL DEFAULT 0,
  unknown_limited INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE daily_categories (
  day TEXT NOT NULL,
  category TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY(day, category)
);
-- Counts only actual inserts, atomically, including requests served by old code
-- between migration and deployment. Deletion of detailed events never subtracts.
CREATE TRIGGER history_event AFTER INSERT ON events BEGIN
  INSERT OR IGNORE INTO daily_history(day) VALUES (date(NEW.created_at,'unixepoch'));
  INSERT INTO daily_categories(day,category,count)
    VALUES(date(NEW.created_at,'unixepoch'),NEW.category,1)
    ON CONFLICT(day,category) DO UPDATE SET count=count+1;
END;
CREATE TRIGGER history_budget AFTER UPDATE OF count ON budgets
WHEN (length(NEW.day)=10 AND NEW.count>5000)
  OR (length(NEW.day)>10 AND NEW.count>250)
BEGIN
  INSERT INTO daily_history(day,global_limited,unknown_limited)
    VALUES(substr(NEW.day,1,10),CASE WHEN length(NEW.day)=10 THEN 1 ELSE 0 END,CASE WHEN length(NEW.day)>10 THEN 1 ELSE 0 END)
    ON CONFLICT(day) DO UPDATE SET
      global_limited=MAX(global_limited,excluded.global_limited),
      unknown_limited=MAX(unknown_limited,excluded.unknown_limited);
END;
