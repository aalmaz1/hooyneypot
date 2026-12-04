# Hooyneypot ⬡

**[Live dashboard](https://hooyneypot.pages.dev/) · [Experiment & privacy](https://hooyneypot.pages.dev/experiment) · [Decoy guide](https://hooyneypot.pages.dev/decoys)**

A research **low-interaction web honeypot** built on Cloudflare Pages, Pages Functions and D1. The public English/Russian dashboard includes an event stream, category filters, an hourly chart and popular targets. No frontend framework or external browser resources. Use the EN / RU control in the header to switch languages; the choice is saved locally when browser storage is available. English is the default. Country names, numbers, status messages and demo data labels follow the selected language. Monitoring cards use layered frosted-glass surfaces, with an opaque fallback for browsers without backdrop-filter support and reduced-motion support.

## Architecture

```text
Browser → static dashboard → GET /api/events → D1
Scanner → Pages Function → classifier → D1 → safe 404 response
Cloudflare Pages Git integration → build → deployment
```

Decoys: `/wp-login.php`, `/wp-admin`, `/admin`, `/administrator`, `/phpmyadmin`, `/manager`, `/.env`, `/.git/config`, `/backup.zip`, `/dump.sql`, `/config.php`, `/server-status`. There are no real configuration files, login forms or vulnerable services behind them. Normal dashboard and API visits are not recorded. Unknown paths are not classified as attacks.

## Run locally

Requires Node.js 22+.

```sh
npm ci
npm run db:local
npm run dev -- --port 8788
```

Open `http://localhost:8788`. **Demo mode** displays clearly labeled simulated data in the browser only. By default, the dashboard shows actual records from the local database, isolated from production.

Test the complete event flow:

```sh
curl -i http://localhost:8788/.env
curl http://localhost:8788/api/events
npm test
npm run build
```

The first request intentionally returns **404**, but creates an event. Locally, Wrangler may supply a placeholder country; this is not real geolocation. A warning about unavailable `Request.cf` data does not prevent local event storage.

## Cloudflare Pages deployment (Git integration)

Cloudflare Pages builds and deploys directly from the repository. No GitHub Actions workflow is included; no Actions deployment secrets are required. Run tests locally before publishing changes.

1. In **Workers & Pages → Pages → Import an existing Git repository**, select this repository.
2. Set production branch to `main`, framework preset to **None**, build command to `npm run build`, output directory to `public`, and leave the root directory at its default.
3. The application code must be committed, pushed and merged into `main` before Cloudflare can build it. The initial repository commit has no `package.json` and cannot be built.
4. The D1 binding `DB` is configured in `wrangler.toml` with database ID `07f59c43-a4d5-494f-81f1-4a10a7ada7bf`. The database must belong to the Cloudflare account deploying the project. Its name is assumed to be `hooyneypot`; update `database_name` if you chose another name.
5. **Initialize the database before using the site.** In the Cloudflare dashboard, open the D1 database → Console and run the SQL from `migrations/0001_events.sql` once against a new database. This creates `events`, its index and `budgets`. Alternatively, on your computer:

   ```sh
   npm ci
   npx wrangler login
   npx wrangler d1 migrations apply hooyneypot --remote
   ```

   Use one method, not both: dashboard execution does not register Wrangler migration history. After manual initialization, manage later schema changes deliberately rather than reapplying the initial migration.
6. Once the code is in `main`, Pages should build automatically. If needed, retry the deployment from its dashboard. For consistent builds, set `NODE_VERSION` to `22` in the Pages build environment.
7. Verify `/api/events` returns JSON rather than a storage error. Then visit `/.env` (intentionally returns 404) and refresh the dashboard. Your test request should appear as an event.

Pages provides `<project-name>.pages.dev` subject to name availability. A custom domain is optional. No token should be put in source files, commits or chat. No production migration or deployment has been performed from this workspace.

Future migrations are **not automatically applied** by the Pages build. Apply them explicitly before deploying code that depends on a new schema. Local development uses an isolated database even though the binding has the production database ID; do not add `--remote` to local development commands.

## Data and limitations

- Stored fields: timestamp, fixed category, canonical target, allowlisted HTTP method and country code from `request.cf`. Request bodies, IP addresses, cookies, authorization headers, User-Agent and query strings are not read or stored by the application. Arbitrary path suffixes are not retained.
- This is the **application's** data policy. Cloudflare may process additional information under its own terms and your account settings.
- The interface uses `textContent`, not incoming HTML. CSP blocks external scripts and page embedding.
- The log and statistics are public. Geolocation is approximate; a request to a decoy does not prove malicious intent.
- The API returns the latest 80 records within a 7-day window and statistics for the last 24 hours. The browser polls every 30 seconds, only while the tab is visible.
- A global budget allows **5,000 records per UTC day**. The API reports when the limit is exceeded. The counter is capped; budget checking and insertion run in one transactional D1 batch.
- Records older than 7 days are deleted **on the next request to a decoy**. Without new requests, they remain in storage but are excluded from API results. Strict scheduled deletion requires a separate scheduled Worker; Pages Functions do not run cron triggers themselves. Active database deletion does not control D1 backups.
- The record limit **does not cap Functions or D1 invocations**: discarded events still require a budget check. This is not DDoS protection or a guarantee of zero cost. Configure available WAF/rate-limit rules, monitor Cloudflare usage and do not disable protection to attract traffic. Temporarily block decoy routes if necessary.
- Requests blocked by Cloudflare before reaching a function are invisible to the app. Frequent API polling can also consume quotas. If D1 fails, decoys still return 404 and events may be lost.
- There is no real SSH/TCP server, command execution, malware downloading or password collection. A custom domain does not guarantee scanner activity.

## Checks

`npm test` covers classification, normal request passthrough, safe decoy responses, missing D1 configuration and bounded-write query structure. `npm run build` verifies static assets and bundles the browser JavaScript into one classic deferred script (no runtime module imports); Wrangler bundles Functions during deployment. Use `npm ci` to install dependencies from the lockfile. Language tests exercise the DOM switch in both directions, translation of event data, preference persistence and preservation of active filters and demo state.

For a portfolio, add a threat model, screenshots and a report on real observations. Keep simulated data separate from measurements.

## Discovery and search visibility

The site includes indexable static research pages, canonical/social metadata, a sitemap, internal links and a true 404 fallback. These help discovery but do not guarantee bot traffic. See [the launch checklist](docs/DISCOVERY.md) for owner-only Search Console verification, sitemap submission, repository website/topics, promotion guidance and usage monitoring. No external submissions or social posts are made automatically. Educational pages are currently in English; the dashboard retains EN/RU switching.
