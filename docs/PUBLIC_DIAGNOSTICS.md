# Public diagnostics deployment

The public stream shows a masked address (IPv4 /24 or IPv6 /48), an optional daily keyed source alias, and an allowlisted path pattern. Full IPs are used only transiently; original unknown paths, queries, request bodies and credentials are never persisted. No reverse-DNS lookup is performed. Masking and aliases reduce exposure but are not a claim of complete anonymity: a network prefix can still be identifying, and one IP may represent many people.

## 1. Apply schema before deploying code

Existing production was initialized manually through the D1 console. Open that database's Console and run **only** `migrations/0002_public_diagnostics.sql`, once:

```sql
ALTER TABLE events ADD COLUMN masked_ip TEXT;
ALTER TABLE events ADD COLUMN source_id TEXT;
ALTER TABLE events ADD COLUMN path_hint TEXT;
```

Do not reapply `0001_events.sql` or blindly run all remote migrations against a manually initialized database. New databases managed entirely with Wrangler can apply both migrations normally. Old application code continues to work after adding these nullable columns; deploying new code before the schema will cause API/storage errors. This workspace does not apply remote migrations.

## 2. Configure the optional alias secret

Generate a cryptographically random secret of at least 32 characters on your computer, for example with `openssl rand -hex 32`. In Cloudflare Pages project settings, add **`SOURCE_HASH_KEY` as an encrypted secret** for Production and redeploy. UI labels may be Variables and Secrets. Do not put the value in Git, logs, chat, browser code or plaintext configuration. Preview deployments need their own secret only if aliases are wanted there.

Without an adequate secret, the application still records masked IPs but returns `source_id: null`; the UI says “No source alias”. There is no fallback to an unkeyed IP hash. Rotating the secret changes aliases. UTC date is part of the HMAC input, so aliases change daily. Aliases are not unique-person or attacker identifiers.

For local development, place a disposable `SOURCE_HASH_KEY` in ignored `.dev.vars`. Local requests without Cloudflare's `request.cf` metadata intentionally do not trust an IP header; do not enable an insecure public header override for testing. Synthetic edge metadata is covered in unit tests.

## 3. Deploy and verify

1. Merge/deploy after schema initialization and secret configuration.
2. Make one manual request to your own decoy, then inspect `/api/events` and the stream. It is a test event, not an outside attack.
3. New edge events should contain `masked_ip`, optional `source_id`, and `path_hint`. All new source fields are nullable; historical events show “Not available” and cannot be reconstructed.
4. A request such as `/vendor/phpunit/example-test` can yield the fixed hint `/vendor/phpunit/…`. An unrecognized path yields `/[redacted]`. Only fixed vocabulary is emitted, not “sanitized” arbitrary URL text. Top targets aggregates these hints where available.

Source diagnostics use the same seven-day visibility window, on-next-event cleanup, 5,000-event global budget and 250-event unknown sub-budget as the event log. They do not add a second stream of records. Provider-side processing and D1 backups are separate. Removing or rotating the secret does not delete already stored aliases; existing records age out under the normal retention policy.

## Event classification

`lib/classification.js` is the shared catalogue for endpoint matching, safe hints and event labels. Exact endpoints are checked before family prefixes with segment boundaries. Specific hints produce specific names; broad hints such as `/actuator/…` produce family names, never an invented subpath or exploit claim. Generic `/vendor/…`, `/uploads/…` and `/.well-known/…` remain unclassified. Names are derived at read time from saved safe data and can improve when rules change; they are not an immutable original verdict.

Historical records retain their original category (and filter group/budget history). Their name may be refined when the saved hint is sufficient, with a note in the stream. Existing statistics are not rewritten. New recognized-family requests are assigned the known category during collection and use the global budget; only genuinely unclassified records use the unknown sub-budget. No new migration or secret is required for classification updates.
