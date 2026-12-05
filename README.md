# Hooyneypot ⬡

**Observing web scanning through a public, low-interaction honeypot.**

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
| Category filters | Separate configuration, CMS, login, file, service, API and unclassified requests |
| Activity overview | Rolling 24-hour counts, hourly activity and frequently requested targets |
| Monthly history | Daily recorded-request totals and category breakdowns, with UTC calendar boundaries and recording-limit markers |
| Signal monitor | A schematic of recent fetched events—not a geographic map or a separate traffic sensor |
| Local / UTC | Consistent time display across the journal, chart tooltips and monitor; browser-local by default |
| EN / RU | English and Russian interface with a saved language preference |
| Demo mode | Explicitly labeled, browser-only simulated data for exploring the interface |

The stream displays the latest **80 events within seven days**. The dashboard polls every **30 seconds** while visible and outside demo mode. Language and time-display preferences are saved locally when browser storage is available.

## Reading the evidence

**A request is not proof of an attack.** Counts represent recorded requests, not people, unique attackers or successful compromises. Traffic can include automated scanners, research tools and manual checks, including the project's own tests. The log does not automatically distinguish these sources.

- **Path rankings exclude unavailable paths.** Legacy `/[unclassified]` and fully redacted path placeholders are counted separately, not presented as a single requested URL. Their requests remain in overall statistics; useful processed unknown paths remain in the ranking.
- **Event labels describe endpoint patterns.** A request to `/.env` is a configuration-file probe, not evidence that a secret was exposed. Eligible unknown 404 paths remain **Unclassified** rather than being declared attacks.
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
    → read-only events API
    → stored observations and aggregates
    → event stream, charts and signal monitor
```

Decoys provide no command execution, real authentication or deliberately vulnerable application. Ordinary dashboard and API visits are not recorded as decoy events. Known targets use canonical paths or family patterns; eligible unknown paths are processed before publication.

**Stack:** Cloudflare Pages · Pages Functions · D1 / SQLite · vanilla JavaScript and CSS · esbuild.

## Data and privacy

Recorded diagnostics are public. The application limits what it retains:

| Data | Handling |
| --- | --- |
| Event details | Timestamp, category, canonical target, HTTP method and approximate country |
| Source address | Masked to an IPv4 /24 or IPv6 /48 prefix; full IPs are used transiently, not stored |
| Source alias | Optional keyed HMAC alias derived from the IP and UTC date; changes daily, not a person identifier |
| Client | Allowlisted User-Agent family only; no raw header, versions or OS/device details retained |
| Paths | Canonical patterns for known decoys; processed paths for eligible unknown requests |
| Not retained by the application | Query strings, request bodies, cookies, authorization headers or separate unprocessed URL copies |

Unknown-path processing removes query strings, masks suspected sensitive segments and bounds output to **240 characters and 12 segments**. **This is best-effort masking, not guaranteed anonymization:** directory and file names can remain visible, and heuristics can miss sensitive content. Masked addresses and daily aliases do not guarantee anonymity either.

Missing client headers and historical records without client information show **No data**; unrecognized client families show **Other client**. Information not collected cannot be reconstructed later.

Do not submit real secrets or personal information to the decoys. These statements describe application storage; Cloudflare's infrastructure processing, logs and database backups are separate.

## Operational boundaries

- **Recording limits:** up to **5,000 events per UTC day**, including at most **250 unclassified events**. These are storage budgets, not rate limits or caps on Functions/D1 usage and costs.
- **Retention:** detailed events older than seven days are excluded from API results. Separate daily counts by category and limit markers cover the current UTC month and eleven preceding months; no source addresses, aliases, paths or clients are retained in these aggregates. Cleanup runs on the next recording attempt, not on a schedule; database backups are separate.
- **History coverage:** collection begins when history storage is initialized, without reconstructing past months. The first day and current day/month are partial. Days without observations are not presented as proof of zero traffic; limit markers do not detect every possible outage. History always shows stored observations, even while the main dashboard is in demo mode.
- **Incomplete visibility:** upstream blocks, storage failures and exhausted budgets can prevent requests from appearing. The dashboard is not a complete network trace.
- **Time semantics:** stored timestamps and rolling statistics do not change with the display zone. Daily budgets and source aliases use UTC day boundaries.

## Authorship and permissions

Created and maintained by **[aalmaz1](https://github.com/aalmaz1)**.

© aalmaz1. All rights reserved.

This repository is publicly visible for reference and transparency. **It is not released under an open-source license.** No license to use, modify, redistribute or deploy this project's code is granted here. Obtain the author's explicit permission for those activities, except where applicable law or GitHub's platform terms already permit them. Third-party dependencies remain subject to their respective licenses.
