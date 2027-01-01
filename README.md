# Hooyneypot ⬡

[![Hooyneypot — public low-interaction web honeypot observatory](public/og-image.png)](https://hooyneypot.pages.dev/)

**Observing web scanning through a public, low-interaction honeypot.**

**Status:** Active public research pilot (`v1.0`).

[Live dashboard](https://hooyneypot.pages.dev/) · [About the experiment](https://hooyneypot.pages.dev/experiment) · [Decoy field guide](https://hooyneypot.pages.dev/decoys)

## Purpose

Hooyneypot is a personal security research project that turns requests to inert web decoys (`.env`, `.git`, credential dotfiles such as `.npmrc`/`.pypirc`, login panels, backups, configs, service endpoints) into a public, readable event stream—without storing raw IP addresses or request bodies.

The project helps explore three questions:

- **What gets requested?** Which decoy paths and endpoint families appear in the traffic?
- **How do requests cluster?** Which paths recur together, at what times, with what client and source context?
- **What can the evidence support?** Which patterns are visible—and what stays unknown about origin, automation and intent?

It is an observation tool: not an intrusion prevention system or an exploit sandbox. Discoverability does not guarantee scanner traffic—a quiet window is a valid result.

## What the dashboard shows

| View | Purpose |
| --- | --- |
| Event stream | Time and calendar date in the selected display zone, masked sources, approximate countries, endpoint labels, paths, methods and client families |
| Category filters | Secret probes, CMS, login, file, service, API, configuration and unclassified requests |
| Activity overview | Rolling 24-hour counts, hourly activity and frequently requested targets |
| Monthly history | Daily totals and category breakdowns, UTC calendar boundaries, recording-limit markers |
| Signal monitor | Recent fetched events, a 24-hour count and a cumulative count of recorded event rows since history began (not unique sources)—not a geographic map or a separate traffic sensor |
| Local / UTC | Display-only time zone; browser-local by default |
| EN / RU | English and Russian interface with a saved language preference |
| Demo mode | Labeled, browser-only simulated data; never written to the event log |

The stream shows the latest **80 events within seven days**. The dashboard polls `/api/events` every **30 seconds** while visible and outside demo mode; monthly history loads on demand. API failures are shown as errors, never replaced with simulated activity.

## Reading the evidence

**A request is not proof of an attack.** Counts represent recorded requests, not people, unique attackers or successful compromises. Traffic can include automated scanners, research tools and manual checks, including the project's own tests; the log does not automatically distinguish these sources.

- **Path rankings use stored full paths.** New events rank the complete requested path. Legacy `/[unclassified]` and `/[redacted]` placeholders without a usable stored path drop out of the rankings into one *no available path* count, while their requests stay in overall statistics.
- **Event labels describe endpoint patterns.** A request to `/.env` is an environment-file probe, not evidence that a secret was exposed; eligible unknown 404 paths remain **Unclassified**, not declared attacks.
- **Source details are context, not identity.** VPNs, proxies, shared networks and address rotation limit attribution; countries describe approximate network geolocation, not a person's location.
- **Client names are self-reported.** The User-Agent family can be spoofed: a browser name does not establish a human visitor, a crawler name does not verify the sender.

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

Decoys provide no command execution, real authentication or deliberately vulnerable application. Ordinary visits to `/`, `/experiment`, `/decoys` and `/api/*` are not recorded as decoy events.

**Stack:** Cloudflare Pages · Pages Functions · D1 / SQLite · vanilla JavaScript and CSS · esbuild · `node:test` (`linkedom`).

## Data and privacy

Recorded diagnostics are public. The application limits what it retains:

| Data | Handling |
| --- | --- |
| Event details | Timestamp, category, canonical target, allowlisted HTTP method (`GET`, `POST`, `HEAD`, `PUT`, `DELETE`, `OPTIONS`, `PATCH`, or `OTHER`) and approximate country |
| Source address | Masked to an IPv4 /24 or IPv6 /48 prefix; full IPs are used transiently, not stored |
| Source alias | Optional keyed HMAC alias derived from the IP and UTC date; changes daily, not a person identifier |
| Client | Allowlisted User-Agent family only; no raw header, versions or OS/device details retained |
| Paths | The complete requested path is stored in `path_hint` for every recorded event and shown in the stream and rankings. A canonical target is also retained for classification and budgets. Paths are not masked and require no secret |
| Legacy sealed paths | Rows written by the old masking version may have an AES-GCM `sealed_path`. When `REVEAL_KEY` is configured, the events API opens that copy automatically and returns the full path without returning the ciphertext. `REVEAL_SECRET` is no longer required |
| Not retained by the application | Query strings, request bodies, cookies, authorization headers or separate URL copies. Full paths can still contain sensitive text, so do not submit real secrets or personal information |

Full requested paths are shown without segment masking or truncation; only query strings and fragments are removed. Masked addresses and daily aliases still reduce source exposure, but they do not guarantee anonymity. Historical rows whose only copy was masked and which have no decryptable sealed copy cannot be reconstructed; unavailable placeholders are shown as **Path not recorded**.

Missing client headers and old records without client data show **No data**; unrecognized families show **Other client**. Information not collected cannot be reconstructed later.

Do not submit real secrets or personal information to the decoys. The application sets no cookies and uses no third-party analytics or trackers; the dashboard stores only `hooyneypot-language` and `hooyneypot-time-mode` in `localStorage`, which never leaves the browser.

If a request accidentally leaves personal data or a secret in a public path, request removal via [GitHub Issues](https://github.com/aalmaz1/hooyneypot/issues) within the seven-day retention window with only the approximate UTC timestamp and category—**do not post raw IP addresses, secrets or personal data in a public issue**. These statements describe application storage; Cloudflare's infrastructure processing, logs and database backups are separate.

## Operational boundaries

- **Recording limits:** up to **5,000 events per UTC day**, including at most **250 unclassified events**. The dashboard reports the global and unclassified-event limits separately. These are storage budgets, not rate limits or caps on Functions/D1 usage and costs.
- **Retention:** detailed events older than seven days are excluded from API results. Separate daily counts by category and limit markers cover the current UTC month and eleven preceding months; no source addresses, aliases, paths or clients are retained in these aggregates. Cleanup runs on the next recording attempt, not on a schedule.
- **History coverage:** collection begins when history storage is initialized; past months are not reconstructed, and the first and current day/month are partial. The cumulative total starts at this history-collection point, not before it. Days without observations do not prove zero traffic; limit markers do not detect every outage. History always shows stored observations, even in demo mode.
- **Incomplete visibility:** upstream blocks, storage failures and exhausted budgets can prevent requests from appearing. The dashboard is not a complete network trace.
- **Time semantics:** stored timestamps and rolling statistics do not change with the display zone. Daily budgets and source aliases use UTC day boundaries.

## Repository layout

- `functions/` — Pages middleware (`_middleware.js`) and APIs (`GET /api/events`, `GET /api/history?month=YYYY-MM`, compatibility `POST /api/reveal`)
- `lib/` — endpoint classification (`classification.js`), path processing (`path-sanitizer.js`), IP masking and daily HMAC aliases (`diagnostics.js`), client families (`client.js`), D1 recording helpers (`honeypot.js`)
- `src/` — browser ES module sources, bundled into `public/app.bundle.js` by `esbuild`
- `public/` — static Pages output: HTML pages, `style.css`, `_headers`, `_routes.json`, social/SEO assets
- `migrations/` — ordered D1/SQLite schema migrations (`0001`–`0006`)
- `scripts/` — build script (`build.mjs`)
- `tests/` — `node:test` suite with `linkedom` and in-memory SQLite checks
- `docs/` — maintainer notes: [public diagnostics](docs/PUBLIC_DIAGNOSTICS.md), [monthly history](docs/MONTHLY_HISTORY.md), [discovery checklist](docs/DISCOVERY.md)

## Authorship and permissions

Created and maintained by **[aalmaz1](https://github.com/aalmaz1)**.

© 2026 aalmaz1. All rights reserved.

This repository is publicly visible for reference and transparency. **It is not released under an open-source license.** No license to use, modify, redistribute or deploy this project's code is granted here. Obtain the author's explicit permission for those activities, except where applicable law or GitHub's platform terms already permit them. Third-party dependencies remain subject to their respective licenses.
