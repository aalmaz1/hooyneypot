# Discovery and launch checklist

Production URL: https://hooyneypot.pages.dev/

## What the repository implements

- Static, readable `/experiment` and `/decoys` pages: useful content without executing JavaScript.
- Canonical URLs, unique titles/descriptions, Open Graph/Twitter metadata and a shared 1200×630 social preview image (`/og-image.png`) on public landing pages. No fabricated statistics, review counts or research results.
- A sitemap listing only the dashboard and educational pages.
- robots.txt allows educational pages, requests that compliant crawlers avoid the API and selected traps, and advertises the sitemap. Robots directives are requests, not access controls; they do not force indexing or attract bots.
- API and decoy responses carry `X-Robots-Tag: noindex, nofollow`. Actual decoys are not promoted as indexable content.
- A genuine static 404 fallback prevents arbitrary unknown paths from becoming dashboard-shaped soft 404s. Eligible unknown 404 routes are now counted with processed paths and heuristic masking with a 250-per-day sub-budget; asset/API misses are excluded.
- Internal links between the dashboard and documentation. Static documentation/sitemap routes bypass Functions to avoid unnecessary compute.

## Owner actions after deployment

1. Check `/`, `/experiment`, `/decoys`, `/sitemap.xml` and `/robots.txt` on the production domain. Check that an unknown route returns HTTP 404.
2. In Google Search Console add a **URL-prefix** property for `https://hooyneypot.pages.dev/`. A `pages.dev` address does not give you DNS control over the parent domain. Use an offered HTML meta-tag or HTML-file verification method; either requires another repository change with the exact non-secret verification value/file. Do not paste account tokens or credentials into the repository.
3. Submit `https://hooyneypot.pages.dev/sitemap.xml`. Inspect the three public URLs and request indexing if available. Search engines choose whether and when to index; submission does not guarantee traffic or rankings.
4. Optionally add the same property and sitemap in Bing Webmaster Tools using an offered verification method.
5. In the repository's About settings set the website to `https://hooyneypot.pages.dev/`. Add accurate topics such as `honeypot`, `cloudflare-pages`, `cloudflare-workers`, `d1`, `security-research`, `observability`. These are suggestions, not actions already performed by this workspace.
6. Publish one genuine technical write-up linking to `/experiment` and the source. Choose communities that permit project showcases, disclose that you own the project and respect posting rules. Do not spam forums, mass-submit to directories, buy backlinks or advertise actual exposed secrets.
7. Monitor Cloudflare Function/D1 usage and configure available rate limiting before promotion. The application recording budget does not cap request costs. Keep platform protections enabled; they may make some traffic invisible to the application.
8. Check that preview deployments are not indexed. Cloudflare preview handling and dashboard settings must be verified in the deployed environment. Canonicals point to production but are not access controls or guaranteed deindexing.

## Honest launch post (adapt before publishing)

> I built Hooyneypot, a public, low-interaction web honeypot on Cloudflare Pages and D1. It records requests to safe decoy paths and displays a public activity dashboard. It does not run commands or store raw IP addresses or request bodies; public diagnostics include masked network prefixes, optional daily aliases and known patterns or processed unknown paths. Unknown-path masking is heuristic, not guaranteed anonymization. Demo events are explicitly labeled and never written to the database. I am documenting measurement limits, manual-test contamination and what can be learned from a small public deployment.
>
> Experiment: https://hooyneypot.pages.dev/experiment
> Dashboard: https://hooyneypot.pages.dev/
> Source: https://github.com/aalmaz1/hooyneypot
>
> Feedback on the architecture and interpretation is welcome. Please do not load-test the public instance or send real secrets.

## What to measure after 7–14 days

Record indexing status, Search Console impressions, known manual tests, recorded decoy requests, popular canonical targets, storage errors and provider usage. Public event counts do not distinguish people, unique bots or search referrals. Do not label every request as an attack. Do not claim promotion caused a change without evidence.

There are deliberately no automated indexing submissions, third-party pings, synthetic scanner loops, hidden keyword pages or real vulnerable software. Search visibility and scanner discovery are different goals; neither can be guaranteed. An optional custom domain can provide long-term control over the URL, not a guaranteed increase in scanning. Update canonical URLs, sitemap, robots and social metadata together if the domain changes.
