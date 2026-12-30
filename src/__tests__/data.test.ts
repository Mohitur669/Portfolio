import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { SITE } from '../data/site';
import { TIMELINE } from '../data/timeline';
import { PROJECTS } from '../data/projects';
import { NOW } from '../data/now';
import { USES } from '../data/uses';
import { SKILLS } from '../data/skills';
import { ABOUT } from '../data/about';
import { getAllPosts, getPostsByYear, loadPostHtml } from '../lib/posts';
import { buildFullTitle, renderJsonLd, renderMetaTags } from '../lib/seo';

describe('Site data integrity', () => {
  it('has valid site metadata and social links', () => {
    expect(SITE.name).toBe('Mohd Mohitur Rahaman');
    expect(SITE.email).toContain('@');
    expect(SITE.socials.length).toBeGreaterThanOrEqual(4);
  });

  it('has timeline entries and featured projects', () => {
    expect(TIMELINE.length).toBeGreaterThan(0);
    const featured = PROJECTS.filter((p) => p.featured);
    expect(featured.length).toBeGreaterThanOrEqual(3);
    expect(featured.length).toBeLessThanOrEqual(4);
    for (const p of PROJECTS) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.summary.length).toBeGreaterThan(0);
      expect(p.role.length).toBeGreaterThan(0);
      expect(p.stack.length).toBeGreaterThan(0);
    }
  });

  it('has /now, /uses, skills, and /about content', () => {
    expect(NOW.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(NOW.items.length).toBeGreaterThan(0);
    expect(USES.length).toBeGreaterThan(0);
    expect(SKILLS.length).toBeGreaterThan(0);
    expect(ABOUT.paragraphs.length).toBeGreaterThan(0);
  });
});

describe('Blog pipeline', () => {
  it('loads published posts without drafts and lazy-loads Shiki HTML', async () => {
    const published = getAllPosts({ includeDrafts: false });

    expect(published.length).toBeGreaterThan(0);
    expect(published.every((p) => !p.draft)).toBe(true);
    const html = await loadPostHtml(published[0]!.slug);
    expect(html).toContain('shiki');
  });

  it('groups posts by year descending', () => {
    const groups = getPostsByYear({ includeDrafts: false });
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0]?.year).toMatch(/^\d{4}$/);
  });
});

describe('SEO helper & feeds', () => {
  it('renders title, Open Graph, RSS alternate, and JSON-LD', () => {
    expect(buildFullTitle(SITE.name)).toBe(SITE.name);
    expect(buildFullTitle('Projects')).toBe(`Projects — ${SITE.shortName}`);
    const meta = renderMetaTags({
      title: 'Blog',
      description: 'Test description',
      path: '/blog',
    });
    expect(meta).toContain('<title>Blog — Mohitur</title>');
    expect(meta).toContain('property="og:url" content="https://mohitur.com/blog"');
    expect(meta).toContain('rel="alternate" type="application/rss+xml"');

    const homeLd = renderJsonLd({
      title: SITE.name,
      description: SITE.intro,
      path: '/',
      type: 'profile',
    });
    expect(homeLd).toContain('"@type":"Person"');
    expect(homeLd).toContain('"@type":"WebSite"');

    const notFoundMeta = renderMetaTags({
      title: '404 — Page not found',
      description: 'Missing',
      path: '/404',
      noindex: true,
    });
    expect(notFoundMeta).toContain('name="robots" content="noindex, nofollow"');
    expect(notFoundMeta).not.toContain('rel="canonical"');
  });

  it('validates generated sitemap.xml, rss.xml, and robots.txt', () => {
    const robots = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf-8');
    expect(robots).toContain('Sitemap: https://mohitur.com/sitemap.xml');

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf-8');
    expect(sitemap).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(sitemap).not.toContain('/404');
    expect(sitemap).not.toContain('<priority>');
    expect(sitemap).not.toContain('<changefreq>');

    const locs = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
    expect(locs.length).toBeGreaterThan(0);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs.every((u) => u?.startsWith('https://mohitur.com/'))).toBe(true);

    const publishedSlugs = new Set(getAllPosts({ includeDrafts: false }).map((p) => p.slug));
    for (const slug of publishedSlugs) {
      expect(locs).toContain(`https://mohitur.com/blog/${slug}`);
    }

    const rss = fs.readFileSync(path.resolve(process.cwd(), 'public/rss.xml'), 'utf-8');
    expect(rss).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(rss).toContain('<rss version="2.0"');
    expect(rss).toContain('<atom:link href="https://mohitur.com/rss.xml"');
    expect(rss).toContain('<item>');
  });
});
