# SHIN

SHIN was founded with the aim of achieving equal representation of women in all power centers in Israel. We struggle for equal representation of women in politics and in all public and economic spheres of life, with the goal of changing society in a way that will promise social justice to all groups and communities in Israel.

The English site is an Angular app in `web/`, migrated from the WordPress export `documents/shin.WordPress.2026-11-03.xml`.

## Run locally

```bash
cd web
npm ci
node ../scripts/build-site.js
npm start
```

Open http://localhost:4200. The layout is built for phone screens as well as desktop.

## Deploy

A push to `main` builds `Dockerfile` and deploys Cloud Run service `shin` in project `shin-512818` (`us-central1`). The image tag matches w-parliament: `YYYYMMDD-HHMM-<short sha>-run<run number>`, plus `sha-<commit>` and `latest`.

The site is https://shin.org.il (also reachable at https://shin-1056654439816.us-central1.run.app). Requests to www.shin.org.il redirect to shin.org.il.

The `shin` Artifact Registry repository keeps only the 3 newest images. The cleanup policy is in `gcp/artifact-registry-cleanup.json`; Artifact Registry applies it about once a day, so a fourth image can exist until the next run. To change it:

```bash
gcloud artifacts repositories set-cleanup-policies shin --location=us-central1 --project=shin-512818 \
  --policy=gcp/artifact-registry-cleanup.json --no-dry-run
```

GitHub Actions uses the deploy service account `shin-run-deploy@shin-512818.iam.gserviceaccount.com`. That account can update Cloud Run services and push images to the `shin` Artifact Registry repository. It signs in with Workload Identity Federation, restricted to the `Natalia-Gordon/SHIN` repository:

`projects/1056654439816/locations/global/workloadIdentityPools/github/providers/shin`

## Server and contact form

The container runs `server/server.mjs`, a small Express server. It serves the Angular build and `/config.json`, which tells the browser where the Contact us form posts to. The server does not send email itself.

The form posts straight from the browser to a Google Apps Script web app that emails the recipients. It sends an invisible reCAPTCHA Enterprise token (action `contact`), which the script verifies. Both settings below are public by design. The `RECAPTCHA_API_KEY` is kept only in the Apps Script project properties, never here.

| Env var on Cloud Run | Value |
|---|---|
| `CONTACT_FORM_ENDPOINT` | The Apps Script web app URL (`https://script.google.com/macros/s/.../exec`) |
| `RECAPTCHA_SITE_KEY` | The reCAPTCHA Enterprise site key (`gcloud recaptcha keys list`) |

While either value is missing, `/config.json` returns empty strings and the Send button stays disabled. Once both are set, the form turns on without a new build:

```bash
gcloud run services update shin --region us-central1 --project shin-512818 \
  --update-env-vars CONTACT_FORM_ENDPOINT=https://script.google.com/macros/s/XXXX/exec,RECAPTCHA_SITE_KEY=6Lxxxx
```

Deploys from GitHub Actions keep these settings.

Request and response contract (same as the Women Parliament site): `POST` with `Content-Type: text/plain;charset=utf-8` and a JSON body `{ name, email, phone, subject, message, recaptchaToken }` (limits 120, 200, 40, 200, 5000). Response: `{ "ok": true }` or `{ "ok": false, "error": "captcha" | "rate_limited" | "invalid" | "bad_request" | "server_error" }`. A hidden `website` field drops spam bots. The server sends no Content-Security-Policy; if one is added, allow `https://www.google.com/recaptcha/` and `https://www.gstatic.com/recaptcha/` in `script-src`, `https://www.google.com/recaptcha/` and `https://recaptcha.google.com` in `frame-src`, and `https://script.google.com` and `https://script.googleusercontent.com` in `connect-src`.
To try the server locally, build the site and run it, then use `npm start` in `web/`. The dev server forwards `/api` and `/config.json` to port 8080:

```bash
cd web && npm run build
cd ../server && npm ci && PUBLIC_DIR=../web/dist/web/browser node server.mjs
```

## Search engines and AI models

Every page is prerendered to static HTML at build time (Angular SSR with `outputMode: "static"`), so Google, Bing and AI crawlers that do not run JavaScript still see the full text. In the browser, Angular hydrates the prerendered page instead of rebuilding it. Search (`/search`) is rendered in the browser only and is marked `noindex`.

- Each page gets its own title, meta description, canonical link, Open Graph and Twitter tags, and schema.org JSON-LD: the organization (`NGO`), the page (`WebPage` or `Article`) and its breadcrumbs. See `web/src/app/content/seo.service.ts`.
- `npm run build` first runs `web/tools/build-seo.mjs`, which writes `sitemap.xml`, `robots.txt` (open to search engines and AI crawlers such as GPTBot, ClaudeBot and PerplexityBot), `llms.txt` (a guide to the site for AI models) and `llms-full.txt` (the text of every page).
- The server returns 404 for unknown addresses and redirects trailing slashes to the canonical address.

All absolute links (canonical links, sitemap, structured data, `llms.txt`) use `siteUrl` in `web/src/site.config.json`, currently `https://shin.org.il`. Submit https://shin.org.il/sitemap.xml in Google Search Console and Bing Webmaster Tools.

## Chrome translation

Pages are English text in the document (`lang="en"`), so Chrome can offer its built-in translation. `web/public/chrome-translate.js` loads before Angular and ignores the DOM moves Chrome makes while translating, which otherwise crash the app. Translated text is left in place instead of being rewritten on the next update.
