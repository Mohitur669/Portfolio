import React from 'react';
import { Link } from '../lib/router';

export const Colophon: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">colophon</h1>
        <p className="mt-1 text-muted">How this website is built, compiled, and served.</p>
      </header>

      <div className="space-y-6 border-t border-border pt-4">
        <section className="space-y-2">
          <h2 className="font-semibold border-b border-border pb-0.5">stack</h2>
          <p>
            Built with React 18, Vite 6, TypeScript (strict mode), and Tailwind CSS. There is no UI
            component library, animation library, CMS, database, or backend server.
          </p>
          <p>
            Client-side navigation uses a minimal History API router without external routing
            dependencies.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold border-b border-border pb-0.5">
            pre-rendering &amp; markdown
          </h2>
          <p>
            Every route is pre-rendered to static HTML at build time via a Vite SSR pass and a
            Node pre-render script, generating per-page meta tags, Open Graph tags, and{' '}
            <code>sitemap.xml</code>.
          </p>
          <p>
            Blog posts are plain Markdown (<code>.md</code>, not MDX) with YAML frontmatter. A
            build-time Vite plugin parses frontmatter with <code>gray-matter</code>, converts
            Markdown with <code>marked</code>, and highlights code blocks with <code>shiki</code>{' '}
            (dual <code>github-light</code> / <code>github-dark</code> themes), shipping zero
            Markdown parser JavaScript to the browser.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold border-b border-border pb-0.5">typography &amp; theme</h2>
          <p>
            Typography uses the system UI and system monospace font stacks with no external web
            font requests. Light and dark modes are driven by CSS custom properties and persisted in{' '}
            <code>localStorage</code> with an inline pre-paint script to prevent flash of wrong
            theme.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold border-b border-border pb-0.5">hosting</h2>
          <p>
            Static assets are deployed on Vercel with clean URLs, and public documents are served
            from Cloudflare.
          </p>
        </section>

        <p>
          <Link to="/about">← back to about</Link>
        </p>
      </div>
    </div>
  );
};
