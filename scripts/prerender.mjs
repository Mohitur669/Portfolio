import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const ssrDir = path.join(rootDir, 'dist-ssr');

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function injectHeadMeta(template, headMeta) {
  const cleaned = template
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="(?:description|author|robots|twitter:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="(?:canonical|alternate)"[^>]*>\s*/gi, '')
    .replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');

  return cleaned.replace('</head>', `    ${headMeta}\n  </head>`);
}

function buildSitemapXml(site, routes, posts) {
  const postDateByRoute = new Map(
    posts.map((p) => [`/blog/${p.slug}`, p.date])
  );

  const urls = routes
    .filter((r) => r !== '/404')
    .map((route) => {
      const loc = route === '/' ? `${site.url}/` : `${site.url}${route}`;
      const lastmod = postDateByRoute.get(route);
      if (lastmod && /^\d{4}-\d{2}-\d{2}$/.test(lastmod)) {
        return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n  </url>`;
      }
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function buildRssXml(site, posts) {
  const items = posts
    .slice(0, 30)
    .map((post) => {
      const link = `${site.url}/blog/${post.slug}`;
      const pubDate = new Date(`${post.date}T00:00:00Z`).toUTCString();
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <description>${escapeXml(post.summary || post.title)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(site.name)}</title>
    <link>${escapeXml(site.url)}/</link>
    <description>${escapeXml(site.intro)}</description>
    <language>en-us</language>
    <atom:link href="${escapeXml(site.url)}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

async function main() {
  const template = await fs.readFile(path.join(distDir, 'index.html'), 'utf-8');
  const serverEntryUrl = pathToFileURL(path.join(ssrDir, 'entry-server.js')).href;
  const { render, getStaticRoutes, getFeedData } = await import(serverEntryUrl);

  const routes = getStaticRoutes();

  for (const route of routes) {
    const { html, headMeta } = render(route);
    let pageHtml = injectHeadMeta(template, headMeta);
    pageHtml = pageHtml.replace(
      '<div id="root"></div>',
      `<div id="root" data-route="${route}">${html}</div>`
    );

    let outFile;
    if (route === '/') {
      outFile = path.join(distDir, 'index.html');
    } else if (route === '/404') {
      outFile = path.join(distDir, '404.html');
    } else {
      outFile = path.join(distDir, route.slice(1), 'index.html');
    }

    await fs.mkdir(path.dirname(outFile), { recursive: true });
    await fs.writeFile(outFile, pageHtml, 'utf-8');
  }

  const { site, posts } = getFeedData();
  const sitemapXml = buildSitemapXml(site, routes, posts);
  const rssXml = buildRssXml(site, posts);

  await fs.writeFile(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf-8');
  await fs.writeFile(path.join(rootDir, 'public', 'sitemap.xml'), sitemapXml, 'utf-8');
  await fs.writeFile(path.join(distDir, 'rss.xml'), rssXml, 'utf-8');
  await fs.writeFile(path.join(rootDir, 'public', 'rss.xml'), rssXml, 'utf-8');

  await fs.rm(ssrDir, { recursive: true, force: true });
  console.log(`Pre-rendered ${routes.length} routes + sitemap.xml + rss.xml`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
