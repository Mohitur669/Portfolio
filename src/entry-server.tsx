import React from 'react';
import { renderToString } from 'react-dom/server';
import App, { resolveRouteMeta } from './App';
import { ThemeProvider } from './context/ThemeContext';
import { renderMetaTags } from './lib/seo';
import { getAllPosts, registerSsrPostHtml } from './lib/posts';
import { SITE } from './data/site';

const ssrContentModules = import.meta.glob<{
  frontmatter: import('./types').BlogFrontmatter;
  html: string;
  readingTime: string;
}>('./content/blog/*.md', { eager: true });

registerSsrPostHtml(ssrContentModules);

export function getStaticRoutes(): string[] {
  // '/videos' hidden until multiple videos are ready
  const staticPages = ['/', '/projects', '/blog', '/archive', '/now', '/uses', '/about', '/colophon'];
  const postRoutes = getAllPosts({ includeDrafts: false }).map((p) => `/blog/${p.slug}`);
  return [...staticPages, ...postRoutes, '/404'];
}

export function render(url: string): { html: string; headMeta: string } {
  const html = renderToString(
    <React.StrictMode>
      <ThemeProvider>
        <App initialPath={url} />
      </ThemeProvider>
    </React.StrictMode>
  );
  const meta = resolveRouteMeta(url);
  const headMeta = renderMetaTags(meta, SITE);
  return { html, headMeta };
}

export function getFeedData() {
  const posts = getAllPosts({ includeDrafts: false });
  return {
    site: SITE,
    posts,
  };
}
