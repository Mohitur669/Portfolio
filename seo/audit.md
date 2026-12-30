# Technical SEO Audit — `mohitur.com`

## 1. Executive Summary
- **Site:** `https://mohitur.com` — personal portfolio and technical blog of Mohd Mohitur Rahaman.
- **Current state (post-PR #45):** Static HTML pre-rendering covers all 44 routes (8 static pages + 35 published posts + `/404`). Live probes confirm `200 OK` on `/`, `/robots.txt`, `/sitemap.xml`, `/rss.xml`, and real `404` on unknown URLs.
- **Key improvements verified:** Main client JS bundle reduced from `731.53 kB` to `211 kB` via `?meta` + lazy `.md` chunk splitting; JSON-LD (`Person`, `WebSite`, `BlogPosting`, `BreadcrumbList`) rendered in initial HTML; `noindex, nofollow` on `/404`; `sitemap.xml` includes `<lastmod>` from post frontmatter; `/rss.xml` generated automatically; `fetchPriority="high"` on LCP hero avatar and `loading="lazy"` on below-the-fold logos.
- **Remaining manual items:** Vercel `www` permanent `308` redirect (currently `307`), duplicate `*.vercel.app` `noindex` verification, Google Search Console & Bing Webmaster Tools submission (see `seo/launch-checklist.md`), and mobile Lighthouse lab audit (unavailable locally because `lighthouse` CLI is not installed).

## 2. Project Architecture
- **Framework:** React + TypeScript + Vite (`vite.config.ts`)
- **Router:** Custom History API router (`src/lib/router.tsx`, clean URLs, no `#` hash routes)
- **Content:** Plain Markdown (`.md`) in `src/content/blog/`, compiled at build time via `src/lib/vite-markdown.ts` (`gray-matter` + `marked` + `shiki`)
- **Pre-rendering:** `vite build --ssr src/entry-server.tsx` + `scripts/prerender.mjs` -> `dist/<route>/index.html`, `dist/404.html`, `dist/sitemap.xml`, `dist/rss.xml`
- **Hosting:** Vercel (`vercel.json`: `"cleanUrls": true, "trailingSlash": false`)

## 3. Production URL Inventory (43 Indexable + 1 Excluded)
- **Static (8):** `/`, `/projects`, `/blog`, `/archive`, `/now`, `/uses`, `/about`, `/colophon` — all `200`, indexable, self-canonical, unique title/description/H1, JSON-LD `BreadcrumbList` (plus `Person` + `WebSite` on `/`, `Person` on `/about`).
- **Blog posts (35):** `/blog/<slug>` — all `200`, indexable, self-canonical, unique title/summary/H1, JSON-LD `BlogPosting` + `BreadcrumbList`, `← prev` / `↑ back to top` / `next →` + `related posts`.
- **Excluded:** `/404` (`404`, `noindex, nofollow`, excluded from `sitemap.xml`), `/videos` (hidden/commented out).

## 4. Technical Crawlability, Rendering & Indexability
- All 44 routes ship full semantic HTML, `<h1>`, `<link rel="canonical">`, Open Graph, and JSON-LD in the initial HTML response before JS executes.
- Unknown URLs return HTTP `404` via `dist/404.html` (verified live on `/definitely-missing-404-test` -> `HTTP/2 404`), avoiding SPA soft-404s.

## 5. Metadata, Sitemap, RSS & Structured Data
- `public/robots.txt`: `Allow: /` + `Sitemap: https://mohitur.com/sitemap.xml`.
- `sitemap.xml`: Valid UTF-8 XML with `<loc>` and `<lastmod>` (frontmatter `date` for posts, omitted where unknown); excludes `/404` and drafts; zero `<priority>` / `<changefreq>`.
- `rss.xml`: Valid RSS 2.0 feed with `<atom:link rel="self">`, advertised via `<link rel="alternate" type="application/rss+xml">`.
- JSON-LD: `Person`, `WebSite`, `BlogPosting`, `BreadcrumbList` generated strictly from visible page data.

## 6. Performance, Mobile & Core Web Vitals
- **Bundle splitting:** Lazy `.md` HTML chunks keep initial client JS at `~211 kB` (`dist/assets/index-*.js`), CSS at `~15.7 kB`.
- **Images:** Hero avatar (`176x176` `.webp`) uses `fetchPriority="high"` + `decoding="async"` + explicit dimensions; timeline icons use `width={16} height={16} loading="lazy" decoding="async"`.
- **Lab limitation:** `lighthouse` CLI is not installed in this environment; run Google PageSpeed Insights against `https://mohitur.com/` and a `/blog/<slug>` URL after deploy for mobile LCP/CLS/TBT lab numbers, and monitor real-user CWV in Search Console.

## 7. Content, Internal Linking & Duplicate Hosts
- **Internal linking:** Home → Projects/Blog; Projects (SpeakIt) → architecture posts; BlogPost → `← prev` / `next →` + tag-matched `related posts`.
- **Search intent & volume:** One primary technical topic per post; search volumes marked **unknown** (no keyword-volume data source connected).
- **Duplicate hosts:** `https://www.mohitur.com/` returns `307` -> `https://mohitur.com/` (manual Vercel dashboard step: switch to `308` permanent redirect and confirm `*.vercel.app` preview URLs emit `X-Robots-Tag: noindex`).
