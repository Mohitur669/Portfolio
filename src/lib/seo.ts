import type { SiteConfig } from '../types';
import { SITE } from '../data/site';

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  type?: 'website' | 'article' | 'profile';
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

export function renderMetaTags(meta: PageMeta, site: SiteConfig = SITE): string {
  const fullTitle = escapeHtmlAttr(buildFullTitle(meta.title, site));
  const description = escapeHtmlAttr(meta.description);
  const canonicalUrl = escapeHtmlAttr(
    meta.path === '/' ? `${site.url}/` : `${site.url}${meta.path}`
  );
  const ogType = meta.type ?? 'website';
  const ogImage = escapeHtmlAttr(site.ogImage);

  return [
    `<title>${fullTitle}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta name="author" content="${escapeHtmlAttr(site.name)}" />`,
    `<link rel="canonical" href="${canonicalUrl}" />`,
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
    `<meta name="twitter:image" content="${ogImage}" />`,
  ].join('\n    ');
}
