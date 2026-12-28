import { describe, it, expect } from 'vitest';
import { SITE } from '../data/site';
import { TIMELINE } from '../data/timeline';
import { PROJECTS } from '../data/projects';
import { NOW } from '../data/now';
import { USES } from '../data/uses';
import { SKILLS } from '../data/skills';
import { ABOUT } from '../data/about';
import { getAllPosts, getPostsByYear } from '../lib/posts';
import { buildFullTitle, renderMetaTags } from '../lib/seo';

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
  it('loads published posts and excludes drafts when includeDrafts is false', () => {
    const published = getAllPosts({ includeDrafts: false });
    const all = getAllPosts({ includeDrafts: true });

    expect(published.length).toBeGreaterThan(0);
    expect(all.length).toBeGreaterThan(published.length);
    expect(published.every((p) => !p.draft)).toBe(true);
    expect(published[0]?.html).toContain('shiki');
  });

  it('groups posts by year descending', () => {
    const groups = getPostsByYear({ includeDrafts: false });
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0]?.year).toMatch(/^\d{4}$/);
  });
});

describe('SEO helper', () => {
  it('renders title and Open Graph tags', () => {
    expect(buildFullTitle(SITE.name)).toBe(SITE.name);
    expect(buildFullTitle('Projects')).toBe(`Projects — ${SITE.shortName}`);
    const meta = renderMetaTags({
      title: 'Blog',
      description: 'Test description',
      path: '/blog',
    });
    expect(meta).toContain('<title>Blog — Mohitur</title>');
    expect(meta).toContain('property="og:url" content="https://mohitur.com/blog"');
  });
});
