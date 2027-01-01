# Discovery and launch checklist

Production URL: https://hooyneypot.pages.dev/

## What the repository implements

- Static, readable `/experiment` and `/decoys` pages: useful content without executing JavaScript.
- Canonical URLs, unique titles/descriptions, Open Graph/Twitter metadata and a shared 1200×630 social preview image (`/og-image.png`) on public landing pages. No fabricated statistics, review counts or research results.
- A sitemap listing only the dashboard and educational pages.
- robots.txt allows educational pages, requests that compliant crawlers avoid the API and selected traps, and advertises the sitemap. Robots directives are requests, not access controls; they do not force indexing or attract bots.
- API and decoy responses carry `X-Robots-Tag: noindex, nofollow`. Actual decoys are not promoted as indexable content.
- A genuine static 404 fallback prevents arbitrary unknown paths from becoming dashboard-shaped soft 404s. Eligible unknown 404 routes are now counted with full requested paths and a 250-per-day sub-budget; asset/API misses are excluded. Query strings are not stored.
- Internal links between the dashboard and documentation. Static documentation/sitemap routes bypass Functions to avoid unnecessary compute.

## Verifying the deployed build

A merged pull request is not proof that the production deployment serves the new code. Check all three:

1. In **Workers & Pages → hooyneypot → Deployments**, confirm the newest Production deployment is built from the expected `main` commit and succeeded.
2. `GET /api/events` returns `updatedAt` (Unix seconds). If it does not advance, the response may be cached — append a cache-busting query string such as `?cb=1` before concluding the deployment is stale. The app sends `cache-control: no-store`, but intermediary caches can still serve an older response.
3. After the percent-encoding classification fix, watch `/api/history?month=YYYY-MM` for 7–14 days. Encoded known probes should no longer consume the 250-per-day `unknown` sub-budget, so `unknown_limited` should stop appearing. Historical rows keep their original category and age out under the seven-day retention.

Do not send requests to decoy paths to test the deployment: those requests are recorded as real events and contaminate the measurement.

## Owner actions after deployment

1. Check `/`, `/experiment`, `/decoys`, `/sitemap.xml` and `/robots.txt` on the production domain. Check that an unknown route returns HTTP 404.
2. In Google Search Console add a **URL-prefix** property for `https://hooyneypot.pages.dev/`. A `pages.dev` address does not give you DNS control over the parent domain. Use an offered HTML meta-tag or HTML-file verification method; either requires another repository change with the exact non-secret verification value/file. Do not paste account tokens or credentials into the repository.
3. Submit `https://hooyneypot.pages.dev/sitemap.xml`. Inspect the three public URLs and request indexing if available. Search engines choose whether and when to index; submission does not guarantee traffic or rankings.
4. Optionally add the same property and sitemap in Bing Webmaster Tools using an offered verification method.
5. In the repository's About settings set the website to `https://hooyneypot.pages.dev/`. Add accurate topics such as `honeypot`, `cloudflare-pages`, `cloudflare-workers`, `d1`, `security-research`, `observability`. These are suggestions, not actions already performed by this workspace.
6. Publish one genuine technical write-up linking to `/experiment` and the source. Choose communities that permit project showcases, disclose that you own the project and respect posting rules. Do not spam forums, mass-submit to directories, buy backlinks or advertise actual exposed secrets.
7. Monitor Cloudflare Function/D1 usage and configure available rate limiting before promotion. The application recording budget does not cap request costs. Keep platform protections enabled; they may make some traffic invisible to the application.
8. Check that preview deployments are not indexed. Cloudflare preview handling and dashboard settings must be verified in the deployed environment. Canonicals point to production but are not access controls or guaranteed deindexing. See also [Preview deployments and shared D1](#preview-deployments-and-shared-d1).

## Preview deployments and shared D1

Cloudflare Pages keeps preview deployments reachable at `<hash>.<project>.pages.dev` after a branch is merged. A read-only `GET /api/events` on a preview URL was observed returning the same event IDs as production. The dashboard's **Settings → Bindings** table shows exactly one row (`D1 database` / `DB` / `hooyneypot`) with **Add** disabled. That is expected: this project ships a `wrangler.toml`, and Cloudflare treats the Wrangler file as the source of truth, so those fields are read-only in the dashboard [Cloudflare docs](https://developers.cloudflare.com/pages/functions/wrangler-configuration/). With one top-level `[[d1_databases]]` and no `[env.preview]` override, production and preview share the same D1 database.

Consequences:

- Code from an older preview can write events into the public production log using older classification, budget and masking rules.
- Preview hostnames add extra publicly reachable names and certificates that can be discovered independently of the production URL.
- If `SOURCE_HASH_KEY` is set for Preview, those rows also contain daily aliases; if not, they contain masked prefixes only.

### Current choice: Access on preview URLs

Cloudflare Access is enabled for preview deployment URLs (`Settings → General → Preview access`). This keeps unmerged, unreviewed code from being reachable as a live application: a preview runs the branch's Functions against the project's D1 binding, so a flaw in a branch can be exercised by anyone who discovers the hostname. Preview URLs use commit-hash hostnames whose certificates appear in public CT logs, and `X-Robots-Tag: noindex` is not an access control.

The repository is public, so this does **not** hide the source code — anyone can read the branch or PR. What it hides is a running instance wired to live storage. It is a reasonable default, with three caveats:

- Access applies to **every** visitor, including the owner. Opening a preview requires an email login code; this is expected friction, not a broken deployment. Production `hooyneypot.pages.dev` is unaffected and remains public by design.
- Access does **not** split D1. An authenticated preview still shares the production database; full isolation requires a separate preview database (steps below).
- The auto-created Access application uses a default-deny model. To turn protection off, remove the whole application; deleting only its `Allow` policy would block all previews, including the owner's.

To reverse it: `Workers & Pages → hooyneypot → Settings → General → Preview access` → disable the policy, or `Zero Trust → Access → Applications` → delete the application for the preview URLs. Do not use the red **Delete** on the Pages General page: that deletes the entire project, its deployments and its bindings.

Owner actions (Cloudflare-side; this workspace cannot create databases or change bindings):

1. Cloudflare supports separate bindings for production and preview, but they must be declared in `wrangler.toml` with `[env.preview]` / `[env.production]` — not in the read-only dashboard table. `d1_databases` is a non-inheritable key, so override it explicitly for both environments when adding environment blocks. Preview configuration applies to **all** preview deployments; Pages does not support per-branch configuration.
2. Create a second D1 database (for example `hooyneypot-preview`), apply migrations `0001`–`0005` to it, then add to `wrangler.toml`:

   ```toml
   [[env.production.d1_databases]]
   binding = "DB"
   database_name = "hooyneypot"
   database_id = "<PRODUCTION_DATABASE_ID>"
   migrations_dir = "migrations"

   [[env.preview.d1_databases]]
   binding = "DB"
   database_name = "hooyneypot-preview"
   database_id = "<PREVIEW_DATABASE_ID>"
   migrations_dir = "migrations"
   ```

   Keep the existing top-level `[[d1_databases]]` for local development. Never commit a placeholder UUID or `SOURCE_HASH_KEY`; the secret stays an encrypted dashboard variable. Review the whole file before deploying: Cloudflare warns that the Wrangler file becomes the production source of truth.
3. Deploy the new configuration from a branch enabled for preview deployments (`wrangler pages deploy` on that branch), then redeploy production from `main`. Until then the old shared binding remains active.
4. If preview deployments are not needed, disable automatic preview deployments for non-production branches instead of (or in addition to) the Access policy. Removing the D1 binding from Preview entirely also works, but preview Functions will log `Event storage unavailable` on every decoy request.
5. Confirm preview URLs are not indexed: keep canonical tags on production, check `X-Robots-Tag` on preview responses, and request removal of any indexed preview URLs in Search Console.
6. Check whether `SOURCE_HASH_KEY` is configured for Preview under **Settings → Environment variables** (it is not shown in the Bindings table). Rotating or removing it does not delete already stored aliases; existing rows age out under the normal seven-day retention.
7. After changing bindings, redeploy and compare `GET /api/events` on a fresh preview URL with production. They should no longer share event IDs. Do not test by sending requests to decoy paths; that would add manual-test events to the log.

These are operational settings plus one Wrangler configuration change. A new custom domain does not fix shared preview storage.

## Honest launch post (adapt before publishing)

> I built Hooyneypot, a public, low-interaction web honeypot on Cloudflare Pages and D1. It records requests to safe decoy paths and displays a public activity dashboard. It does not run commands or store raw IP addresses, request bodies or query strings; public diagnostics include masked network prefixes, optional daily aliases and full requested paths. Full paths are public and may contain sensitive text, so do not submit real secrets. Demo events are explicitly labeled and never written to the database. I am documenting measurement limits, manual-test contamination and what can be learned from a small public deployment.
>
> Experiment: https://hooyneypot.pages.dev/experiment
> Dashboard: https://hooyneypot.pages.dev/
> Source: https://github.com/aalmaz1/hooyneypot
>
> Feedback on the architecture and interpretation is welcome. Please do not load-test the public instance or send real secrets.

## What to measure after 7–14 days

Record indexing status, Search Console impressions, known manual tests, recorded decoy requests, popular canonical targets, storage errors and provider usage. Public event counts do not distinguish people, unique bots or search referrals. Do not label every request as an attack. Do not claim promotion caused a change without evidence.

There are deliberately no automated indexing submissions, third-party pings, synthetic scanner loops, hidden keyword pages or real vulnerable software. Search visibility and scanner discovery are different goals; neither can be guaranteed. An optional custom domain can provide long-term control over the URL, not a guaranteed increase in scanning. Update canonical URLs, sitemap, robots and social metadata together if the domain changes.
