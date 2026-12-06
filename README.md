# Hooyneypot ⬡

**Observing web scanning through a public, low-interaction honeypot.**

**Status:** Active public research pilot (`v1.0`).

[Live dashboard](https://hooyneypot.pages.dev/) · [About the experiment](https://hooyneypot.pages.dev/experiment) · [Decoy field guide](https://hooyneypot.pages.dev/decoys)

## Purpose

Hooyneypot is a personal security research project that turns requests to inert web decoys into a public, readable event stream. It observes access to paths commonly checked during web reconnaissance—configuration files, repository metadata, login panels, backups and service endpoints—without exposing a deliberately vulnerable application.

The goal is to make otherwise invisible requests observable and understandable, while collecting less identifying data and keeping the evidence separate from its interpretation.

The project helps explore three questions:

- **What gets requested?** Which decoy paths and endpoint families appear in the recorded traffic?
- **How do requests cluster?** Which paths recur together, at what times, and with what reported client and source context?
- **What can the evidence actually support?** Which patterns are visible, and what remains unknown about origin, automation and intent?

It is an observation tool—not an intrusion prevention system, an exploit sandbox or a way to identify individual attackers. Discoverability does not guarantee scanner traffic, and a quiet observation window is a valid result.

## What the dashboard shows

| View | Purpose |
| --- | --- |
| Event stream | Recorded requests with timestamps, masked sources, approximate countries, endpoint labels, paths, methods and client families |
| Category filters | Separate secret probes, CMS, login, file, service, API, configuration and unclassified requests |
| Activity overview | Rolling 24-hour counts, hourly activity and frequently requested targets |
| Monthly history | Daily recorded-request totals and category breakdowns, with UTC calendar boundaries and recording-limit markers |
| Signal monitor | A schematic of recent fetched events—not a geographic map or a separate traffic sensor |
| Local / UTC | Consistent time display across the journal, chart tooltips and monitor; browser-local by default |
| EN / RU | English and Russian interface with a saved language preference |
| Demo mode | Explicitly labeled, browser-only simulated data for exploring the interface |

The stream displays the latest **80 events within seven days**. The dashboard polls the live events API every **30 seconds** while visible and outside demo mode; monthly history loads on demand. Language and time-display preferences are saved locally when browser storage is available.

## Reading the evidence

**A request is not proof of an attack.** Counts represent recorded requests, not people, unique attackers or successful compromises. Traffic can include automated scanners, research tools and manual checks, including the project's own tests. The log does not automatically distinguish these sources.

- **Path rankings exclude unavailable paths.** Legacy `/[unclassified]` and fully redacted path placeholders are counted separately, not presented as a single requested URL. Their requests remain in overall statistics; useful processed unknown paths remain in the ranking.
- **Event labels describe endpoint patterns.** A request to `/.env` is an environment-file probe (under **Secret probes**), not evidence that a secret was exposed. Eligible unknown 404 paths remain **Unclassified** rather than being declared attacks.
- **Source details are context, not identity.** VPNs, proxies, shared networks and address rotation limit attribution. Countries describe approximate network geolocation, not a person's location.
- **Client names are self-reported.** The User-Agent family can be spoofed. A browser name does not establish a human visitor; a crawler name does not verify the sender.
- **Demo data is separate from stored observations.** It is generated in the browser and never written to the event log. API failures are shown as errors, not replaced with simulated activity.

## Architecture and safety

```text
Request to a recognized decoy or eligible unknown 404 path
    → Pages Function
    → endpoint classification and path processing
    → budget-limited D1 storage
    → 404 response

Dashboard
    → read-only APIs (GET /api/events, GET /api/history?month=YYYY-MM)
    → stored observations and daily aggregates
    → event stream, charts, signal monitor and monthly history
```

Decoys provide no command execution, real authentication or deliberately vulnerable application. Ordinary dashboard and API visits are not recorded as decoy events. Exact decoys and recognized family prefixes use fixed canonical patterns; recognized backup/configuration filenames at arbitrary depth and eligible unknown paths are processed before storage.

**Stack:** Cloudflare Pages · Pages Functions · D1 / SQLite · vanilla JavaScript and CSS · esbuild · `node:test` (`linkedom`).

## Data and privacy

Recorded diagnostics are public. The application limits what it retains:

| Data | Handling |
| --- | --- |
| Event details | Timestamp, category, canonical target, allowlisted HTTP method (`GET`, `POST`, `HEAD`, `PUT`, `DELETE`, `OPTIONS`, `PATCH`, or `OTHER`) and approximate country |
| Source address | Masked to an IPv4 /24 or IPv6 /48 prefix; full IPs are used transiently, not stored |
| Source alias | Optional keyed HMAC alias derived from the IP and UTC date; changes daily, not a person identifier |
| Client | Allowlisted User-Agent family only; no raw header, versions or OS/device details retained |
| Paths | Fixed canonical patterns for exact decoys and recognized family prefixes; processed paths for recognized backup/configuration filenames and eligible unknown requests |
| Not retained by the application | Query strings, request bodies, cookies, authorization headers or separate unprocessed URL copies |

Unknown-path processing removes query strings, masks suspected sensitive segments and bounds output to **240 characters and 12 segments**. **This is best-effort masking, not guaranteed anonymization:** directory and file names can remain visible, and heuristics can miss sensitive content. Masked addresses and daily aliases do not guarantee anonymity either.

Missing client headers and historical records without client information show **No data**; unrecognized client families show **Other client**. Information not collected cannot be reconstructed later.

Do not submit real secrets or personal information to the decoys. Ordinary visits to `/`, `/experiment`, `/decoys` and `/api/*` are not written to D1. The application sets no cookies and uses no third-party analytics or trackers; the dashboard optionally stores only `hooyneypot-language` and `hooyneypot-time-mode` in local browser storage (`localStorage`), which never leaves the browser.

If a request accidentally leaves personal data or a secret in a public processed path and needs removal before the seven-day retention window expires, open a brief request via [GitHub Issues](https://github.com/aalmaz1/hooyneypot/issues) with only the approximate UTC timestamp and category—**do not post raw IP addresses, secrets or personal data in a public issue**. These statements describe application storage; Cloudflare's infrastructure processing, logs and database backups are separate.

## Operational boundaries

- **Recording limits:** up to **5,000 events per UTC day**, including at most **250 unclassified events**. These are storage budgets, not rate limits or caps on Functions/D1 usage and costs.
- **Retention:** detailed events older than seven days are excluded from API results. Separate daily counts by category and limit markers cover the current UTC month and eleven preceding months; no source addresses, aliases, paths or clients are retained in these aggregates. Cleanup runs on the next recording attempt, not on a schedule; database backups are separate.
- **History coverage:** collection begins when history storage is initialized, without reconstructing past months. The first day and current day/month are partial. Days without observations are not presented as proof of zero traffic; limit markers do not detect every possible outage. History always shows stored observations, even while the main dashboard is in demo mode.
- **Incomplete visibility:** upstream blocks, storage failures and exhausted budgets can prevent requests from appearing. The dashboard is not a complete network trace.
- **Time semantics:** stored timestamps and rolling statistics do not change with the display zone. Daily budgets and source aliases use UTC day boundaries.

## Repository layout

- `functions/` — Cloudflare Pages middleware (`_middleware.js`) and read-only API endpoints (`GET /api/events`, `GET /api/history?month=YYYY-MM`)
- `lib/` — shared endpoint classification (`classification.js`), path processing (`path-sanitizer.js`), IP masking and daily HMAC aliases (`diagnostics.js`), client family normalization (`client.js`) and D1 recording helpers (`honeypot.js`)
- `src/` — browser ES module sources bundled into `public/app.bundle.js` by `esbuild`
- `public/` — static Cloudflare Pages output (`index.html`, `experiment.html`, `decoys.html`, `404.html`, `style.css`, `_headers`, `_routes.json`, `robots.txt`, `sitemap.xml`, `favicon.svg`)
- `migrations/` — ordered D1/SQLite schema migrations (`0001`–`0004`)
- `scripts/` — build script (`build.mjs`)
- `tests/` — unit and integration tests using `node:test`, `linkedom` and in-memory SQLite checks
- `docs/` — maintainer notes: [public diagnostics](docs/PUBLIC_DIAGNOSTICS.md), [monthly history](docs/MONTHLY_HISTORY.md), [discovery checklist](docs/DISCOVERY.md)

## Maintenance commands

For authorized maintenance (see **Authorship and permissions** below):

- `npm run build` — bundle `src/app.js` into `public/app.bundle.js`
- `npm test` — rebuild the bundle and run all tests (`node --test`; requires Node.js and `python3` with `sqlite3` for the SQLite schema/trigger tests)
- `npm run db:local` — apply D1 migrations locally via Wrangler
- `npm run dev` — rebuild and run `wrangler pages dev public --ip 0.0.0.0` (optional `SOURCE_HASH_KEY` of at least 32 characters in ignored `.dev.vars`)
- `npm run deploy` — rebuild and deploy `public/` via Wrangler

## Authorship and permissions

Created and maintained by **[aalmaz1](https://github.com/aalmaz1)**.

© aalmaz1. All rights reserved.

This repository is publicly visible for reference and transparency. **It is not released under an open-source license.** No license to use, modify, redistribute or deploy this project's code is granted here. Obtain the author's explicit permission for those activities, except where applicable law or GitHub's platform terms already permit them. Third-party dependencies remain subject to their respective licenses.
