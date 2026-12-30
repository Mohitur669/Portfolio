# SEO Launch & Measurement Checklist (`mohitur.com`)

## 1. Hosting & Canonical Hygiene (Vercel Manual Steps)
1. **Permanent `www` redirect:** In Vercel Dashboard → Project → Settings → Domains, ensure `www.mohitur.com` redirects to `https://mohitur.com/` with `308 Permanent Redirect` (currently `307`).
2. **Prevent preview/default domain indexing:** Confirm `*.vercel.app` preview deployments send `X-Robots-Tag: noindex` (Vercel default for previews) and avoid linking to `*.vercel.app` publicly.

## 2. Search Engine & Feed Registration
1. **Google Search Console (GSC):**
   - Verify `sc-domain:mohitur.com` via Cloudflare DNS TXT record.
   - Submit `https://mohitur.com/sitemap.xml` under **Sitemaps**.
   - Run **URL Inspection** on `/`, `/projects`, `/blog`, and 2–3 key `/blog/<slug>` posts to verify rendered HTML, canonical, and `BlogPosting` / `Person` / `WebSite` structured data.
2. **Bing Webmaster Tools:**
   - Import from GSC or verify `mohitur.com`.
   - Submit `https://mohitur.com/sitemap.xml` and `https://mohitur.com/rss.xml`.
   - *(Optional)* Enable IndexNow for instant ping on new blog deploys.
3. **Rich Results & Schema Validation:**
   - Test `/` and a sample `/blog/<slug>` in Google Rich Results Test and Schema Markup Validator.

## 3. Distribution & Authority Links (Manual)
1. Add `https://mohitur.com` to GitHub profile website field (`github.com/Mohitur669`) and repository homepages.
2. Add `https://mohitur.com` and featured posts to LinkedIn Profile / Featured section.
3. When cross-posting to Dev.to, Hashnode, or Medium, always set `canonical_url` back to `https://mohitur.com/blog/<slug>`.

## 4. Post-Launch Measurement Cadence
- **Week 2:** Check GSC **Pages** report for crawl errors, excluded URLs, and confirm `/404` is not indexed; confirm all 43 indexable URLs are discovered.
- **Week 4:** Review GSC **Performance** (impressions, clicks, CTR, average position) for top queries; identify high-impression / low-CTR titles or meta descriptions to refine.
- **Week 8:** Audit **Core Web Vitals** in GSC + PageSpeed Insights (mobile LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1) and inspect top-performing SpeakIt engineering posts for internal linking opportunities.
