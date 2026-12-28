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
    .replace(/<meta\s+name="(?:description|author|twitter:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');

  return cleaned.replace('</head>', `    ${headMeta}\n  </head>`);
}

function buildSitemapXml(site, routes) {
  const urls = routes
    .filter((r) => r !== '/404')
    .map((route) => {
      const loc = route === '/' ? `${site.url}/` : `${site.url}${route}`;
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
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

  const { site } = getFeedData();
  const sitemapXml = buildSitemapXml(site, routes);
  await fs.writeFile(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf-8');
  await fs.writeFile(path.join(rootDir, 'public', 'sitemap.xml'), sitemapXml, 'utf-8');

  await fs.rm(ssrDir, { recursive: true, force: true });
  console.log(`Pre-rendered ${routes.length} routes + sitemap.xml`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
