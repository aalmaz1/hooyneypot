# Public diagnostics deployment

The public stream shows a masked address (IPv4 /24 or IPv6 /48), an optional daily keyed source alias, and either a known path pattern or a processed unknown path. Full IPs are used only transiently. Query strings and request bodies are not stored; unknown paths undergo best-effort masking before storage. No readable separate unprocessed URL copy is retained. If `REVEAL_KEY` and `REVEAL_SECRET` are configured, a single AES-GCM copy is stored only for events whose path had to be redacted; the public API never selects it and it is deleted with the row under the seven-day retention. Processed paths may still contain sensitive information that heuristics miss. No reverse-DNS lookup is performed. Masking and aliases reduce exposure but are not a claim of complete anonymity: a network prefix can still be identifying, and one IP may represent many people.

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

## 3. Configure the optional operator review key

Masking can occasionally be stricter than necessary. To check those cases without publishing anything, configure two encrypted secrets for Production:

```bash
openssl rand -base64 32   # REVEAL_KEY  (exactly 32 bytes, base64)
openssl rand -hex 32      # REVEAL_SECRET (at least 16 characters)
```

Both must be present: a key without a secret is ignored, a secret without a key is ignored, and the feature then behaves as if it did not exist (`POST /api/reveal` returns 404). When both are set, the middleware seals the raw path with AES-GCM for events whose stored hint contains `[redacted]`, and `POST /api/reveal` with `{"id": <event id>, "secret": "<REVEAL_SECRET>"}` returns `{ id, path }` for those events only. The dashboard exposes this as five clicks on a masked path cell; the secret is compared on the server and never stored in the browser, cookies or `localStorage`.

Operational consequences to accept before enabling it: the database then holds recoverable paths for those events, in production and in any preview deployment that shares the same D1 database, plus provider-managed backups. Rotating `REVEAL_KEY` makes older sealed rows unreadable; deleting it leaves undecryptable blobs until retention removes them. The `/api/reveal` endpoint is protected only by the secret, so treat it like a password: no rate-limit sharding, no logging, no reuse of `SOURCE_HASH_KEY`.

## 4. Deploy and verify

1. Merge/deploy after schema initialization and secret configuration.
2. Apply `migrations/0006_sealed_path.sql` before deploying code that writes `sealed_path`, then make one manual request to your own decoy and inspect `/api/events` and the stream. It is a test event, not an outside attack.
3. New edge events should contain `masked_ip`, optional `source_id`, and `path_hint`. All new source fields are nullable; historical events show “Not available” and cannot be reconstructed.
4. A request such as `/vendor/phpunit/example-test` can yield the fixed hint `/vendor/phpunit/…`. Unknown 404 paths now retain useful directory/file names after processing: `/backup/config.old.php` remains readable; `/reset-password/shortSecret` becomes `/reset-password/[token]`. Query/fragment text is discarded, encoded segments are checked, suspected emails/IDs/tokens and unsafe characters are masked. Top targets also uses these processed values. Old `/[redacted]` records written before sealing was configured cannot be recovered; sealed rows can be checked with the operator secret until they age out.

Source diagnostics use the same seven-day visibility window, on-next-event cleanup, 5,000-event global budget and 250-event unknown sub-budget as the event log. They do not add a second stream of records. Provider-side processing and D1 backups are separate. Removing or rotating the secret does not delete already stored aliases; existing records age out under the normal retention policy.

## Event classification

`lib/classification.js` is the shared catalogue for endpoint matching, safe hints and event labels. Exact endpoints are checked before family prefixes with segment boundaries. Specific hints produce specific names; broad hints such as `/actuator/…` produce family names, never an invented subpath or exploit claim. Generic `/vendor/…`, `/uploads/…` and `/.well-known/…` remain unclassified. Names are derived at read time from saved safe data and can improve when rules change; they are not an immutable original verdict.

Historical records retain their original category (and filter group/budget history). Their name may be refined when the saved hint is sufficient, with a note in the stream. Existing statistics are not rewritten. New recognized-family requests are assigned the known category during collection and use the global budget; only genuinely unclassified records use the unknown sub-budget. No new migration or secret is required for classification updates.

Percent-encoded request paths are normalized with the same bounded three-round decoder before classification and the unknown-candidate check. The normalized value is used only for endpoint matching; it is never stored or published. Published hints still come from `sanitizePublicPath` on the raw path. Without this step, an encoded known probe such as `/%78mlrpc.php` was recorded as an unclassified request and consumed the 250-per-day unknown sub-budget instead of the global 5,000-event budget. Unsafe decodings (encoded separators, controls, malformed escapes, overlong paths or more than 12 segments) are rejected and the raw path is used unchanged. Encoded asset and API misses are also excluded consistently with their plain-text equivalents.

## Processed unknown paths (no new migration)

`lib/path-sanitizer.js` now processes eligible unknown 404 paths before writing the existing `path_hint` field. Known decoys continue to use fixed canonical patterns. The unknown canonical `target`, category, filters and 250/day sub-budget stay unchanged.

- Output is limited to 240 characters and 12 segments; truncation uses a marker, not a partial original segment.
- Query and fragment text is removed. Up to three percent-decoding rounds are inspected; malformed or deeper escapes are masked. Decoded separators, controls, HTML and non-ASCII segments are not published.
- Email-shaped strings, UUIDs, long numeric/opaque identifiers, common token formats, secret-shaped assignments and values after sensitive route names are masked. User/account identifier segments are masked too.
- Ordinary ASCII directory and file names remain visible; masking is heuristic, not guaranteed anonymization. Short secrets, personal names and unusual formats may remain. Do not submit real secrets; assess this privacy tradeoff before deploying a public instance.
- There is no raw-URL debug log or export. The dashboard uses text nodes, never incoming HTML. Existing seven-day retention and recording budgets still apply.
- To stop publishing new processed paths, revert this feature to fixed hints; already recorded processed values remain until deleted/expired. Access to D1 should remain restricted. Provider logs/backups are separate.

This change requires a normal Pages deployment only; the diagnostics columns and `SOURCE_HASH_KEY` remain as configured. No remote migration is performed by this workspace.

## Client family (migration 0003)

Before deploying the client-column update, apply **only** `migrations/0003_client_family.sql` once to existing production: `ALTER TABLE events ADD COLUMN client TEXT;`. Do not reapply earlier migrations. New Wrangler-managed databases apply all migrations in order.

The middleware reduces User-Agent to an allowlisted family before storage; raw headers, versions and OS/device details are not retained. The API publishes nullable `client`. Missing headers and historical events show No data, unrecognized headers show Other. Self-reported families (including crawler names) can be spoofed and are not bot/person identification. Retention and budgets are unchanged.
