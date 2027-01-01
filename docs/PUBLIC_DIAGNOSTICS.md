# Public diagnostics deployment

The public stream shows a masked address (IPv4 /24 or IPv6 /48), an optional daily keyed source alias, and the **complete requested path** for every recorded event. Query strings and fragments are not stored. Full paths are public, are not masked, and do not require an operator secret. Raw IP addresses, request bodies, cookies, authorization headers and query strings are not stored by the application. A path itself can contain sensitive text, so do not submit real secrets or personal information to the decoys.

No reverse-DNS lookup is performed. Masked network prefixes and aliases reduce exposure but are not a claim of complete anonymity: a network prefix can still be identifying, and one IP may represent many people.

## 1. Apply schema before deploying code

Existing production was initialized manually through the D1 console. Open that database's Console and run **only** `migrations/0002_public_diagnostics.sql`, once:

```sql
ALTER TABLE events ADD COLUMN masked_ip TEXT;
ALTER TABLE events ADD COLUMN source_id TEXT;
ALTER TABLE events ADD COLUMN path_hint TEXT;
```

Do not reapply `0001_events.sql` or blindly run all remote migrations against a manually initialized database. New databases managed entirely with Wrangler can apply both migrations normally. Old application code continues to work after adding these nullable columns; deploying new code before the schema will cause API/storage errors. This workspace does not apply remote migrations.

`migrations/0006_sealed_path.sql` is optional for new writes. It is needed only if you want to read rows that were written by the older masking version with an encrypted `sealed_path` copy.

## 2. Configure the optional alias secret

Generate a cryptographically random secret of at least 32 characters on your computer, for example with `openssl rand -hex 32`. In Cloudflare Pages project settings, add **`SOURCE_HASH_KEY` as an encrypted secret** for Production and redeploy. UI labels may be Variables and Secrets. Do not put the value in Git, logs, chat, browser code or plaintext configuration. Preview deployments need their own secret only if aliases are wanted there.

Without an adequate secret, the application still records masked IPs but returns `source_id: null`; the UI says “No source alias”. There is no fallback to an unkeyed IP hash. Rotating the secret changes aliases. UTC date is part of the HMAC input, so aliases change daily. Aliases are not unique-person or attacker identifiers.

For local development, place a disposable `SOURCE_HASH_KEY` in ignored `.dev.vars`. Local requests without Cloudflare's `request.cf` metadata intentionally do not trust an IP header; do not enable an insecure public header override for testing. Synthetic edge metadata is covered in unit tests.

## 3. Full paths and legacy records

New middleware requests store `fullRequestPath(path)` in `path_hint` for both recognized decoys and eligible unknown 404 routes. The canonical `target` remains in place for classification and budget accounting. There is no new AES-GCM copy and no `REVEAL_SECRET` check.

For historical rows written by the previous masking version:

- If `sealed_path` exists and a valid `REVEAL_KEY` is configured, `GET /api/events` decrypts it automatically and returns the resulting full path as `path_hint`. The ciphertext itself is never returned.
- `POST /api/reveal` remains as a compatibility endpoint for old clients. It accepts `{"id": <event id>}` and does not require or check a secret; an old `secret` field is ignored.
- `REVEAL_SECRET` is no longer used by the reveal flow. `REVEAL_KEY` is needed only to decrypt old sealed rows; rotating or removing it makes those old copies unreadable.
- A historical row whose only copy was masked, with no readable or decryptable sealed copy, cannot be reconstructed. A fully unavailable placeholder is shown as **Path not recorded**. Partially processed historical hints remain as stored and are not represented as recovered full paths.

## 4. Deploy and verify

1. Merge/deploy after schema initialization and alias-secret configuration.
2. Apply `migrations/0006_sealed_path.sql` only if legacy sealed-row recovery is wanted, then make one manual request to your own decoy and inspect `/api/events` and the stream. It is a test event, not an outside attack.
3. New edge events should contain `masked_ip`, optional `source_id`, and a full `path_hint`. All new source fields are nullable; historical events show “Not available” and cannot be reconstructed.
4. A request such as `/vendor/phpunit/example-test` retains the canonical target `/vendor/phpunit/…` for classification and the full path `/vendor/phpunit/example-test` for display. An unknown request such as `/reset-password/shortSecret` is shown in full. Query/fragment text is discarded, and percent-encoding is preserved in the displayed path.
5. Top targets use the stored `path_hint` when available. Legacy placeholders without a usable stored path are excluded from ranking and included in the unavailable-path count. Detailed records retain the same seven-day visibility window and recording budgets.

Source diagnostics use the same seven-day visibility window, on-next-event cleanup, 5,000-event global budget and 250-event unknown sub-budget as the event log. They do not add a second stream of records. Provider-side processing and D1 backups are separate. Removing or rotating the alias secret does not delete already stored aliases; existing records age out under the normal retention policy.

## Event classification

`lib/classification.js` is the shared catalogue for endpoint matching, canonical hints and event labels. Exact endpoints are checked before family prefixes with segment boundaries. Specific hints produce specific names; broad hints such as `/actuator/…` produce family names, never an invented subpath or exploit claim. Generic `/vendor/…`, `/uploads/…` and `/.well-known/…` remain unclassified. Names are derived at read time from saved data and can improve when rules change; they are not an immutable original verdict.

Historical records retain their original category (and filter group/budget history). Their name may be refined when the saved path is sufficient, with a note in the stream. Existing statistics are not rewritten. New recognized-family requests are assigned the known category during collection and use the global budget; only genuinely unclassified records use the unknown sub-budget. No new migration or secret is required for classification updates.

Percent-encoded request paths are normalized with the same bounded three-round decoder before classification and the unknown-candidate check. The normalized value is used only for endpoint matching; it is not the value published for display. The full raw path is stored separately. Without this step, an encoded known probe such as `/%78mlrpc.php` was recorded as an unclassified request and consumed the 250-per-day unknown sub-budget instead of the global 5,000-event budget. Unsafe decodings (encoded separators, controls, malformed escapes, overlong paths or more than 12 segments) are rejected for classification and the raw path is used unchanged. Encoded asset and API misses are also excluded consistently with their plain-text equivalents.

## Full request paths (no new migration)

`lib/path-sanitizer.js` exports `fullRequestPath` for event storage and display. `sanitizePublicPath` now uses the same full-path behavior for canonical classification targets as well; neither function masks, replaces or truncates path segments.

- The complete path is retained without segment masking or truncation, including identifier-, token-, email-shaped and percent-encoded segments.
- Query and fragment text is removed. Percent-encoding in the path itself is preserved rather than decoded for publication.
- The dashboard uses text nodes, never incoming HTML. Existing seven-day retention and recording budgets still apply.
- There is no raw-URL debug log or export beyond the public event path itself. Provider logs and backups are separate.
- To stop publishing full paths, revert this feature to fixed/processed hints; already recorded full values remain until deleted or expired. Access to D1 should remain restricted.

This change requires a normal Pages deployment only; the diagnostics columns and `SOURCE_HASH_KEY` remain as configured. No remote migration is performed by this workspace.

## Client family (migration 0003)

Before deploying the client-column update, apply **only** `migrations/0003_client_family.sql` once to existing production: `ALTER TABLE events ADD COLUMN client TEXT;`. Do not reapply earlier migrations. New Wrangler-managed databases apply all migrations in order.

The middleware reduces User-Agent to an allowlisted family before storage; raw headers, versions and OS/device details are not retained. The API publishes nullable `client`. Missing headers and historical events show No data, unrecognized headers show Other. Self-reported families (including crawler names) can be spoofed and are not bot/person identification. Retention and budgets are unchanged.
