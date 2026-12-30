import type { BlogPost, SiteConfig } from '../types';
import { SITE } from '../data/site';

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  type?: 'website' | 'article' | 'profile';
  noindex?: boolean;
  post?: BlogPost;
}

export function buildFullTitle(pageTitle?: string, site: SiteConfig = SITE): string {
  if (!pageTitle || pageTitle === site.name) return site.name;
  return `${pageTitle} — ${site.shortName}`;
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildCanonicalUrl(path: string, site: SiteConfig = SITE): string {
  return path === '/' ? `${site.url}/` : `${site.url}${path}`;
}

export function renderJsonLd(meta: PageMeta, site: SiteConfig = SITE): string {
  if (meta.noindex) return '';

  const canonicalUrl = buildCanonicalUrl(meta.path, site);
  const sameAs = site.socials
    .map((s) => s.href)
    .filter((href) => href.startsWith('https://'));

  const person = {
    '@type': 'Person',
    '@id': `${site.url}/#person`,
    name: site.name,
    url: `${site.url}/`,
    jobTitle: site.tagline,
    description: site.intro,
    image: site.ogImage,
    sameAs,
  };

  const graph: Record<string, unknown>[] = [];

  if (meta.path === '/') {
    graph.push(person, {
      '@type': 'WebSite',
      '@id': `${site.url}/#website`,
      url: `${site.url}/`,
      name: site.name,
      description: meta.description,
      publisher: { '@id': `${site.url}/#person` },
    });
  } else if (meta.path === '/about') {
    graph.push(person);
  }

  if (meta.post) {
    graph.push({
      '@type': 'BlogPosting',
      headline: meta.post.title,
      description: meta.description,
      datePublished: meta.post.date,
      url: canonicalUrl,
      mainEntityOfPage: canonicalUrl,
      image: site.ogImage,
      keywords: meta.post.tags.join(', '),
      author: {
        '@type': 'Person',
        name: site.name,
        url: `${site.url}/`,
      },
      publisher: {
        '@type': 'Person',
        name: site.name,
        url: `${site.url}/`,
      },
    });
  }

  if (meta.path !== '/') {
    const items: Array<{ '@type': string; position: number; name: string; item: string }> = [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${site.url}/` },
    ];
    if (meta.post) {
      items.push(
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${site.url}/blog` },
        { '@type': 'ListItem', position: 3, name: meta.post.title, item: canonicalUrl }
      );
    } else {
      items.push({ '@type': 'ListItem', position: 2, name: meta.title, item: canonicalUrl });
    }
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: items,
    });
  }

  if (graph.length === 0) return '';

  const payload = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  }).replace(/</g, '\\u003c');

  return `<script type="application/ld+json">${payload}</script>`;
}

export function renderMetaTags(meta: PageMeta, site: SiteConfig = SITE): string {
  const fullTitle = escapeHtmlAttr(buildFullTitle(meta.title, site));
  const description = escapeHtmlAttr(meta.description);
  const canonicalUrl = escapeHtmlAttr(buildCanonicalUrl(meta.path, site));
  const ogType = meta.type ?? 'website';
  const ogImage = escapeHtmlAttr(site.ogImage);

  const lines = [
    `<title>${fullTitle}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="author" content="${escapeHtmlAttr(site.name)}" />`,
  ];

  if (meta.noindex) {
    lines.push(`<meta name="robots" content="noindex, nofollow" />`);
  } else {
    lines.push(`<link rel="canonical" href="${canonicalUrl}" />`);
  }

  lines.push(
    `<link rel="alternate" type="application/rss+xml" title="${escapeHtmlAttr(site.name)} RSS Feed" href="${escapeHtmlAttr(site.url)}/rss.xml" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:url" content="${canonicalUrl}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(site.name)}" />`,
    `<meta property="og:title" content="${fullTitle}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${ogImage}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:creator" content="${escapeHtmlAttr(site.twitterHandle)}" />`,
    `<meta name="twitter:title" content="${fullTitle}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${ogImage}" />`
  );

  const jsonLd = renderJsonLd(meta, site);
  if (jsonLd) {
    lines.push(jsonLd);
  }

  return lines.join('\n    ');
}
