import { ABOUT } from '../data/about';
import { COLOPHON_SECTIONS } from '../data/colophon';
import { NOW } from '../data/now';
import { PROJECTS } from '../data/projects';
import { SITE } from '../data/site';
import { SKILLS } from '../data/skills';
import { TIMELINE } from '../data/timeline';
import { USES } from '../data/uses';
import type { BlogFrontmatter } from '../types';

export type SearchDocumentType =
  | 'page'
  | 'section'
  | 'blog'
  | 'project'
  | 'experience'
  | 'skill'
  | 'link'
  | 'action';

export interface SearchDocument {
  id: string;
  type: SearchDocumentType;
  title: string;
  description: string;
  keywords: string[];
  body: string;
  url: string;
  breadcrumb: string;
  external?: boolean;
  actionId?: 'toggle-theme';
}

interface MarkdownSearchSection {
  id: string;
  heading: string;
  text: string;
}

interface MarkdownSearchModule {
  frontmatter: BlogFrontmatter;
  sections: MarkdownSearchSection[];
}

const blogSearchModules = import.meta.glob<MarkdownSearchModule>('../content/blog/*.md', {
  eager: true,
  query: '?search',
});

function extractSlug(filePath: string): string {
  const filename = filePath.split('/').pop() ?? '';
  return filename.replace(/\.md(?:\?.*)?$/, '');
}

export function buildSearchIndex(): SearchDocument[] {
  const docs: SearchDocument[] = [];

  // 1. Top-level pages
  const pages: Array<{ title: string; description: string; url: string; keywords: string[] }> = [
    {
      title: 'Home',
      description: SITE.intro,
      url: '/',
      keywords: ['home', SITE.name, SITE.tagline, SITE.subTagline ?? ''],
    },
    {
      title: 'Projects',
      description: 'Production services, tools, and self-hosted experiments.',
      url: '/projects',
      keywords: ['projects', 'portfolio', 'software', 'experiments'],
    },
    {
      title: 'Blog',
      description: 'Deep dives into the Tech — engineering, security, and cloud architecture.',
      url: '/blog',
      keywords: ['blog', 'articles', 'writing', 'posts'],
    },
    {
      title: 'Archive',
      description: 'All published posts grouped by year.',
      url: '/archive',
      keywords: ['archive', 'years', 'timeline', 'posts'],
    },
    {
      title: 'Now',
      description: 'What Mohitur is working on right now.',
      url: '/now',
      keywords: ['now', 'current', 'focus'],
    },
    {
      title: 'Uses',
      description: 'Languages, frameworks, cloud infrastructure, and tools.',
      url: '/uses',
      keywords: ['uses', 'tools', 'stack', 'setup'],
    },
    {
      title: 'About',
      description: ABOUT.contactNote,
      url: '/about',
      keywords: ['about', 'contact', 'bio', SITE.location],
    },
    {
      title: 'Colophon',
      description: 'How this website is built, compiled, and served.',
      url: '/colophon',
      keywords: ['colophon', 'architecture', 'stack', 'markdown'],
    },
  ];

  for (const page of pages) {
    docs.push({
      id: `page:${page.url}`,
      type: 'page',
      title: page.title,
      description: page.description,
      keywords: page.keywords.filter(Boolean),
      body: page.description,
      url: page.url,
      breadcrumb: 'Page',
    });
  }

  // 2. Home sections
  docs.push(
    {
      id: 'section:home-intro',
      type: 'section',
      title: 'Introduction & Bio',
      description: SITE.intro,
      keywords: ['intro', 'about', SITE.name, SITE.tagline],
      body: `${SITE.tagline} ${SITE.subTagline ?? ''} ${SITE.intro}`,
      url: '/',
      breadcrumb: 'Home',
    },
    {
      id: 'section:about-contact',
      type: 'section',
      title: 'Contact',
      description: ABOUT.contactNote,
      keywords: ['contact', 'email', 'reach out', SITE.email],
      body: `${ABOUT.contactNote} ${ABOUT.paragraphs.join(' ')}`,
      url: '/about#contact-heading',
      breadcrumb: 'About',
    }
  );

  // 3. Experience, Education, Certifications
  for (const entry of TIMELINE) {
    const isExp = entry.kind === 'experience';
    const anchor =
      entry.kind === 'experience'
        ? '/#experience-heading'
        : entry.kind === 'education'
          ? '/#education-heading'
          : '/#certifications-heading';
    docs.push({
      id: `timeline:${entry.id}`,
      type: isExp ? 'experience' : 'section',
      title: `${entry.title} — ${entry.organization}`,
      description: entry.period,
      keywords: [entry.kind, entry.organization, entry.title, entry.period],
      body: [entry.summary ?? '', ...(entry.highlights ?? [])].join(' '),
      url: anchor,
      breadcrumb: entry.kind.charAt(0).toUpperCase() + entry.kind.slice(1),
    });
  }

  // 4. Skills
  for (const group of SKILLS) {
    docs.push({
      id: `skill:${group.label}`,
      type: 'skill',
      title: group.label,
      description: group.items.join(', '),
      keywords: ['skills', group.label, ...group.items],
      body: group.items.join(' '),
      url: '/#skills-heading',
      breadcrumb: 'Home · Skills',
    });
  }

  // 5. Projects
  for (const project of PROJECTS) {
    docs.push({
      id: `project:${project.id}`,
      type: 'project',
      title: project.name,
      description: project.summary,
      keywords: ['project', project.role, ...project.stack],
      body: `${project.role} ${project.summary} ${project.stack.join(' ')}`,
      url: `/projects#project-${project.id}`,
      breadcrumb: 'Projects',
    });
  }

  // 6. Now, Uses, Colophon sections
  NOW.items.forEach((item, idx) => {
    docs.push({
      id: `now:${idx}`,
      type: 'section',
      title: item.heading,
      description: item.body,
      keywords: ['now', item.heading],
      body: item.body,
      url: `/now#now-${idx}`,
      breadcrumb: 'Now',
    });
  });

  for (const group of USES) {
    const id = `uses-${group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    docs.push({
      id: `uses:${group.category}`,
      type: 'section',
      title: `Uses: ${group.category}`,
      description: group.items.map((i) => i.name).join(', '),
      keywords: ['uses', group.category, ...group.items.map((i) => i.name)],
      body: group.items.map((i) => `${i.name} ${i.note ?? ''}`).join(' '),
      url: `/uses#${id}`,
      breadcrumb: 'Uses',
    });
  }

  for (const sec of COLOPHON_SECTIONS) {
    docs.push({
      id: `colophon:${sec.id}`,
      type: 'section',
      title: `Colophon: ${sec.heading}`,
      description: sec.paragraphs[0] ?? '',
      keywords: ['colophon', sec.heading],
      body: sec.paragraphs.join(' '),
      url: `/colophon#${sec.id}`,
      breadcrumb: 'Colophon',
    });
  }

  // 7. Blog posts & heading sections (exclude drafts)
  for (const [filePath, mod] of Object.entries(blogSearchModules)) {
    if (mod.frontmatter.draft) continue;
    const slug = extractSlug(filePath);
    const fullBody = mod.sections.map((s) => `${s.heading} ${s.text}`).join(' ');

    docs.push({
      id: `blog:${slug}`,
      type: 'blog',
      title: mod.frontmatter.title,
      description: mod.frontmatter.summary,
      keywords: mod.frontmatter.tags ?? [],
      body: fullBody,
      url: `/blog/${slug}`,
      breadcrumb: `Blog · ${mod.frontmatter.date}`,
    });

    for (const sec of mod.sections) {
      if (!sec.heading || !sec.id) continue;
      docs.push({
        id: `blog-sec:${slug}#${sec.id}`,
        type: 'blog',
        title: sec.heading,
        description: mod.frontmatter.title,
        keywords: mod.frontmatter.tags ?? [],
        body: sec.text,
        url: `/blog/${slug}#${sec.id}`,
        breadcrumb: `Blog · ${mod.frontmatter.title}`,
      });
    }
  }

  // 8. External links & actions
  for (const s of SITE.socials) {
    docs.push({
      id: `link:${s.label}`,
      type: 'link',
      title: s.label,
      description: s.href.replace(/^mailto:/, ''),
      keywords: ['social', 'link', s.label.toLowerCase()],
      body: `${s.label} ${s.href}`,
      url: s.href,
      breadcrumb: 'External Link',
      external: s.href.startsWith('http'),
    });
  }

  docs.push(
    {
      id: 'link:resume',
      type: 'link',
      title: 'Resume (PDF)',
      description: 'Download Mohd Mohitur Rahaman Resume PDF',
      keywords: ['resume', 'cv', 'pdf', 'download'],
      body: 'Mohd Mohitur Rahaman Resume PDF',
      url: SITE.resumeUrl,
      breadcrumb: 'Document',
      external: true,
    },
    {
      id: 'link:rss',
      type: 'link',
      title: 'RSS Feed',
      description: 'Subscribe to blog posts via RSS 2.0',
      keywords: ['rss', 'feed', 'xml', 'subscribe'],
      body: 'RSS 2.0 feed',
      url: '/rss.xml',
      breadcrumb: 'Feed',
      external: true,
    },
    {
      id: 'link:sitemap',
      type: 'link',
      title: 'Sitemap XML',
      description: 'Search engine XML sitemap',
      keywords: ['sitemap', 'xml', 'seo'],
      body: 'Sitemap XML',
      url: '/sitemap.xml',
      breadcrumb: 'Feed',
      external: true,
    },
    {
      id: 'action:toggle-theme',
      type: 'action',
      title: 'Toggle Light / Dark Theme',
      description: 'Switch between light and dark color themes',
      keywords: ['theme', 'dark', 'light', 'mode', 'appearance'],
      body: 'Toggle light dark theme mode',
      url: '#action-toggle-theme',
      breadcrumb: 'Action',
      actionId: 'toggle-theme',
    }
  );

  return docs;
}
