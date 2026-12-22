-- Create a cumulative event count from the monthly-history collection start.
-- The daily aggregates have not yet aged out at this migration point; seed from
-- them once, then keep the counter independently of seven-day/12-month cleanup.
CREATE TABLE lifetime_total (
  id INTEGER PRIMARY KEY CHECK(id=1),
  total INTEGER NOT NULL CHECK(total >= 0)
);
INSERT INTO lifetime_total(id,total)
SELECT 1, COALESCE(SUM(count),0) FROM daily_categories;

-- Only actual event inserts increment the total. Deletes/retention never decrement it.
CREATE TRIGGER lifetime_total_event AFTER INSERT ON events BEGIN
  UPDATE lifetime_total SET total=total+1 WHERE id=1;
END;
