export interface ColophonSection {
  id: string;
  heading: string;
  paragraphs: string[];
}

export const COLOPHON_SECTIONS: ColophonSection[] = [
  {
    id: 'stack',
    heading: 'stack',
    paragraphs: [
      'Built with React 18, Vite 6, TypeScript (strict mode), and Tailwind CSS. There is no UI component library, animation library, CMS, database, or backend server.',
      'Client-side navigation uses a minimal History API router without external routing dependencies.',
    ],
  },
  {
    id: 'prerendering-markdown',
    heading: 'pre-rendering & markdown',
    paragraphs: [
      'Every route is pre-rendered to static HTML at build time via a Vite SSR pass and a Node pre-render script, generating per-page meta tags, Open Graph tags, JSON-LD, rss.xml, and sitemap.xml.',
      'Blog posts are plain Markdown (.md, not MDX) with YAML frontmatter. A build-time Vite plugin parses frontmatter with gray-matter, converts Markdown with marked, and highlights code blocks with shiki (dual github-light / github-dark themes), shipping zero Markdown parser JavaScript to the browser.',
    ],
  },
  {
    id: 'typography-theme',
    heading: 'typography & theme',
    paragraphs: [
      'Typography uses the system UI and system monospace font stacks with no external web font requests. Light and dark modes are driven by CSS custom properties and persisted in localStorage with an inline pre-paint script to prevent flash of wrong theme.',
    ],
  },
  {
    id: 'hosting',
    heading: 'hosting',
    paragraphs: [
      'Static assets are deployed with clean URLs, and public documents are served from Cloudflare.',
    ],
  },
];
