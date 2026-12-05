# Hooyneypot ⬡

**A serverless web honeypot with a public dashboard for observing requests to safe decoys.**

[Live dashboard](https://hooyneypot.pages.dev/) · [Experiment & privacy](https://hooyneypot.pages.dev/experiment) · [Decoy guide](https://hooyneypot.pages.dev/decoys)

## Overview

- Event stream, category filters, hourly activity and popular targets. The sidebar signal monitor visualizes up to 12 fetched events, the 24-hour count and latest event time; positions are schematic, not geographic. It follows the same 30-second polling, labels demo mode and pauses its sweep when disconnected or reduced motion is requested.
- EN/RU interface with saved language preference; clearly labeled, browser-only **Demo mode**.
- 29 base decoy targets plus recognized endpoint families for configuration files, WordPress, admin panels, backups, service discovery and API documentation — no vulnerable applications, command execution or real authentication.
- Static research pages, search/social metadata, sitemap and a genuine 404 fallback.

**A request is not proof of an attack.** Events are requests, not unique attackers; country information is approximate. Normal dashboard/API visits are not recorded. Eligible unknown 404 routes are labeled **Unclassified**, not attacks; their canonical target stays `/[unclassified]`, with a processed path exposed after best-effort masking.

```text
Decoy request → Pages Function → classifier → D1 → safe 404 response
Dashboard     → GET /api/events → D1 → public charts and event stream
Push to main  → Cloudflare Pages build → deployment
```

**Stack:** Cloudflare Pages · Pages Functions · D1/SQLite · vanilla JavaScript/CSS · esbuild.

## Local development

Requires **Node.js 22+** and npm.

```sh
git clone https://github.com/aalmaz1/hooyneypot.git
cd hooyneypot
npm ci
npm run db:local
npm run dev -- --port 8788
```

Open **http://localhost:8788**. Local D1 is isolated from production; do not add `--remote` to local setup. Local geolocation may be a Wrangler placeholder.

```sh
curl -i http://localhost:8788/.env   # Intentional 404; creates a test event
curl http://localhost:8788/api/events
npm test                          # Builds the bundle and runs tests
npm run build                     # Generates public/app.bundle.js
```

Refresh the dashboard to see your event. Tests cover request handling, budget-query structure, language switching, browser-bundle initialization and search metadata. Wrangler packages Functions at deployment.

## Deploy your own instance

1. Create a Cloudflare **D1 database**. Replace the database name/ID in [`wrangler.toml`](wrangler.toml), retaining binding **`DB`**. The checked-in ID is for this project's instance.
2. Initialize a **new** database using **one** method: run [`migrations/0001_events.sql`](migrations/0001_events.sql) in its dashboard console, **or** run `npx wrangler login` followed by `npx wrangler d1 migrations apply hooyneypot --remote` (adjust the name if changed).
3. In **Workers & Pages → Pages**, import your Git repository:

   | Setting | Value |
   | --- | --- |
   | Production branch / framework | `main` / None |
   | Build command / output | `npm run build` / `public` |
   | Root directory | Repository root |
   | Environment variable | `NODE_VERSION=22` |

4. Commit and push configuration to `main`. Pages deploys automatically; no GitHub Actions workflow or Actions secrets are needed. Verify `/api/events` returns JSON, then request `/.env` once and refresh the dashboard.

**Existing production schema was initialized through the console. Do not reapply the initial migration.** Console SQL does not register Wrangler migration history. Future schema changes require explicit application; Pages builds do not run migrations. Never commit credentials or API tokens.

## Data & operating limits

| Topic | Behavior |
| --- | --- |
| Stored | Timestamp, category, canonical target, method, country, masked IP, optional daily source alias and known path hint or processed unknown path |
| Not stored by the app | Raw IPs, separate unprocessed URL copies, User-Agent, query strings, request bodies, cookies or authorization headers |
| Dashboard | Latest 80 events within seven days; 24-hour statistics; polls every 30 seconds in visible tabs |
| Recording budget | **5,000 events per UTC day**, including at most **250 unclassified events**; API reports when the global budget is exceeded |
| Retention | Old events excluded after seven days; deleted on the next decoy request, not on a schedule; D1 backups are separate |

**The budget does not cap Functions/D1 calls or costs.** Monitor usage, configure available rate limiting and keep Cloudflare protections enabled. Upstream blocks and storage failures can hide events; Cloudflare may process additional data under its policies. Manual tests also appear publicly. Do not flood the service or send real secrets.

## Discovery & maintenance

Set the repository's **About → Website** to the deployment URL. Share an honest technical write-up. In Search Console, use a **URL-prefix property**, retain the verification tag and submit `/sitemap.xml`. Request indexing only for public content, not decoys/API; wait if the daily request quota is exceeded.

For forks/custom domains, replace the verification tag and update canonical, sitemap, robots and social URLs together. Verify preview deployments are not indexed. Review observations and provider usage after 7–14 days; neither SEO nor a custom domain guarantees scanner traffic.

**[Discovery checklist & launch-post template](docs/DISCOVERY.md)** · **[Classification rules](lib/classification.js)**

## Troubleshooting

- **Missing `package.json`:** wrong deployed branch/commit or root directory; push the application code first.
- **API 503:** check `DB`, database ownership/ID and the `events`/`budgets` tables. Do not blindly recreate an existing schema.
- **No events:** disable Demo mode, request `/.env` once and refresh. Its 404 is expected. Check storage, upstream blocks and the recording budget if nothing appears; no organic traffic is normal.

## Public diagnostics

The stream shows masked IPv4/IPv6 addresses, optional daily HMAC source aliases and known path patterns or processed unknown paths — never full IPs. Unknown paths retain useful filenames/directories after heuristic masking; complete removal of sensitive information is not guaranteed. Old records have no source details. **Before deploying this update, apply only migration `0002_public_diagnostics.sql` to the existing production database.** Add encrypted `SOURCE_HASH_KEY` in Pages settings to enable aliases; without it, masked addresses still work. See [deployment and privacy details](docs/PUBLIC_DIAGNOSTICS.md).

Event names use a shared endpoint catalogue (for example **PHPUnit probe**, **WordPress discovery**, **Exchange endpoint discovery**), not claims of exploitation. The API derives `event_type` from saved canonical targets or safe patterns without a schema change. Historical categories, filter groups and statistics remain as recorded; refined historical names are marked in the stream. A generic `/[unclassified]` without a useful saved pattern cannot be reconstructed. Newly recognized families use the normal global recording budget, not the unknown-only sub-budget.

Unknown-path processing reuses `path_hint` and needs no additional migration. Query parameters are removed; suspected email, token and ID segments are masked; output is bounded to 240 characters/12 segments. Normal directory/file names may remain verbatim. Old redacted records cannot be restored. See [the diagnostics privacy details](docs/PUBLIC_DIAGNOSTICS.md#processed-unknown-paths-no-new-migration) before deployment.

### Display time zone

Times default to the visitor’s browser/device time zone, not IP geolocation. The **Local / UTC** control beside the event stream remembers the choice locally. The stream, radar, chart tooltips and update timestamp follow the same mode; event tooltips include the full date and UTC offset to disambiguate midnight and daylight-saving transitions. Stored timestamps, rolling 24-hour statistics, daily aliases and daily recording limits remain unchanged (daily boundaries are UTC). No database migration or secret change is required.

### Client column

The public log stores only an allowlisted User-Agent family (for example Chrome, curl or python-requests), without the raw header or versions. This self-reported value can be spoofed and does not identify bots or people. Unrecognized clients appear as Other; missing headers and historical events show No data.

Before deploying this version to an existing D1 database, apply `migrations/0003_client_family.sql` once through the D1 console (`ALTER TABLE events ADD COLUMN client TEXT;`). Do not blindly apply all remote migrations to the manually initialized production database. Deploy the updated application after the migration. No secret changes are needed.
