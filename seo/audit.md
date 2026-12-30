# Technical SEO Audit — `mohitur.com` (Phase 1)

## 1. Site & Architecture Baseline
- **Live base URL:** `https://mohitur.com` (`https://www.mohitur.com/` returns `307` -> `https://mohitur.com/`)
- **Hosting & config:** Vercel (`vercel.json`: `"cleanUrls": true, "trailingSlash": false`)
- **Router:** Custom History API router (`src/lib/router.tsx`, no `#` hash routes)
- **Content loading:** `src/lib/posts.ts` (`import.meta.glob('../content/blog/*.md', { eager: true })`) + `src/lib/vite-markdown.ts` (`gray-matter` + `marked` + `shiki`)
- **Pre-rendering:** `scripts/prerender.mjs` pre-renders all static routes + 35 blog posts + `/404` into `dist/<route>/index.html`, `dist/404.html`, and `dist/sitemap.xml` (44 routes total).

## 2. Public Route & Live Probe Summary

| Route / URL | Status | Indexable | Canonical | Title / Desc / H1 | Initial HTML | Structured Data | Notes |
|---|---|---|---|---|---|---|---|
| `/` | `200` | Yes | `https://mohitur.com/` | Unique H1; `description` is only 34 chars (`SITE.tagline`) | Yes | None | Missing `Person` & `WebSite` JSON-LD |
| `/projects`, `/blog`, `/archive`, `/now`, `/uses`, `/about`, `/colophon` | `200` | Yes | Self-canonical | Unique title, desc, 1 H1 each | Yes | None | Missing `BreadcrumbList` JSON-LD |
| `/blog/<slug>` (35 posts) | `200` | Yes | Self-canonical (`https://mohitur.com/blog/<slug>`) | Unique title, summary, 1 H1 | Yes | None | Missing `BlogPosting` & `BreadcrumbList`; no prev/next/related links in `BlogPost.tsx` |
| `/videos` | Not in `getStaticRoutes()` | Hidden | N/A | N/A | No | None | Commented out in `App.tsx` and `entry-server.tsx` |
| `/404` & unknown URLs | `404` (live `/definitely-missing-404-test` returned `404`) | Should be `noindex` | Points to `/404` | 1 H1 (`404 — Page not found`) | Yes | None | Missing `<meta name="robots" content="noindex" />` on `/404` |
| `/robots.txt` | `200` | N/A | N/A | `Allow: /` + `Sitemap: https://mohitur.com/sitemap.xml` | N/A | N/A | Valid |
| `/sitemap.xml` | `200` | N/A | N/A | `<loc>` only | N/A | N/A | Missing `<lastmod>`, no XML/canonical/drafts automated test |
| `/rss.xml` | `404` | N/A | N/A | Missing | N/A | N/A | No RSS feed generated |
| `https://www.mohitur.com/` | `307` -> `https://mohitur.com/` | Redirect | N/A | N/A | N/A | N/A | Vercel temporary `307`; prefer permanent `308`/`301` in Vercel domain settings |
| `*.vercel.app` duplicate host | Unknown (not probed) | Check `X-Robots-Tag` | N/A | N/A | N/A | N/A | Verify Vercel preview/default domain sends `X-Robots-Tag: noindex` |
| Mobile Lighthouse (lab) | Not run | N/A | N/A | N/A | N/A | N/A | `lighthouse` CLI not installed locally; JS bundle is `731.53 kB` (`157.27 kB` gzip) |

---

## 3. Ranked Fix List (Impact × Effort)

| Rank | Issue | Impact | Effort | Phase | Proposed Fix |
|---|---|---|---|---|---|
| 1 | **Main JS bundle is 731.53 kB** (`eager: true` bundles all 35 posts' HTML into main chunk) | High | Medium | Phase 4 | Lazy-load post bodies (`import.meta.glob` non-eager on client or route splitting) while keeping SSR pre-render synchronous |
| 2 | **No JSON-LD structured data** (`Person`, `WebSite`, `BlogPosting`, `BreadcrumbList`) | High | Low | Phase 4 | Emit route-specific JSON-LD in `seo.ts` / `entry-server.tsx` from true visible data |
| 3 | **`sitemap.xml` lacks `<lastmod>` and automated validation tests** | High | Low | Phase 3 | Derive `<lastmod>` from post `date` (or git commit date), add tests for valid XML, no drafts, self-canonical |
| 4 | **No RSS feed (`/rss.xml` returns `404`)** | Medium | Low | Phase 3 | Generate valid UTF-8 `dist/rss.xml` (and `<link rel="alternate" type="application/rss+xml">`) at build time |
| 5 | **No internal cross-linking in `BlogPost.tsx`** | High | Medium | Phase 4 | Add Previous/Next post navigation, Related Posts by shared tags, and Projects ↔ Posts links |
| 6 | **Home page meta description too short (34 chars)** | Medium | Low | Phase 4 | Use rich summary (`SITE.intro` / concise ~150-char bio) for `/` description |
| 7 | **`/404` lacks `noindex` & `App.tsx` doesn't sync canonical/meta on client navigation** | Low | Low | Phase 2/4 | Add `noindex` on `/404` and sync canonical/description in `App.tsx` |
| 8 | **Duplicate `*.vercel.app` & `307` `www` redirect** | Medium | Low | Phase 5 | Manual Vercel dashboard check: permanent `308` on `www` and `X-Robots-Tag: noindex` on preview URLs |
