# Monthly history deployment

## Production prerequisite

Before merging an update that reads the lifetime total (main auto-deploys), open the existing production D1 database Console and execute the **entire** contents of `migrations/0005_lifetime_total.sql` once. Migration `0004_monthly_history.sql` is already applied in production. Do not rerun `0001`–`0004` or blindly apply all migrations against the manually initialized database. No new secret is required. This workspace does not perform remote migrations.

Migration `0005` seeds the cumulative counter from the currently retained `daily_categories` aggregates, then adds an insert trigger. It must run before deploying code that queries `lifetime_total`; otherwise `/api/events` will return 503. The count is accurate from the history collection start while those aggregates cover that period; older events before `history_meta.started_at` were not backfilled. A failed migration must be investigated before deployment.

## Semantics

- `history_meta` stores the collection start timestamp, not a claim of uninterrupted uptime.
- `daily_categories` stores only UTC day, recorded category and count. An AFTER INSERT trigger increments it in the same transaction as the actual event insert. Rejected inserts do not increment it. Detailed-event deletion does not decrement historical counts.
- `lifetime_total` stores a cumulative count of successfully inserted events. Migration `0005` seeds it from available `daily_categories`; its trigger increments only after actual inserts. It is not reduced by seven-day event cleanup or twelve-month daily-aggregate cleanup. The dashboard shows the count and UTC date history collection began; events before that start were not reconstructed, so this is not a claim about pre-history traffic.
- `daily_history` stores per-day global/unknown-budget flags. A budget UPDATE trigger marks attempts beyond the current 5,000/250 thresholds. These constants must be updated alongside any future recording-budget changes. Flags do not detect upstream blocks or storage outages, or limits reached before the migration.
- `/api/history?month=YYYY-MM` exposes only these aggregates and coverage metadata. It validates the month against the current UTC month and eleven preceding months; non-GET requests are rejected. Failures return 503, not fabricated empty history.
- Missing dates mean no recorded observations, not verified zero traffic. First/current days and first/current months are partial. Calendar boundaries are always UTC regardless of display mode.
- Cleanup removes older aggregates on recording attempts; API month validation bounds visibility even when no cleanup has run. D1 backups remain separate.

## Verification

After deployment, load Monthly history. It should show the collection start in UTC. If desired, make one clearly acknowledged manual decoy request and reload history: that category/day and the detailed log should both increase by one. This is a test event, not outside traffic. Seven-day detail retention must not remove its aggregate. Demo mode does not synthesize monthly history.
