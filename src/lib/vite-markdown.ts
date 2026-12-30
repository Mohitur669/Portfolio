import fs from 'node:fs/promises';
import type { Plugin } from 'vite';
import matter from 'gray-matter';
import { Marked } from 'marked';
import { createHighlighter, type Highlighter } from 'shiki';

let highlighterPromise: Promise<Highlighter> | null = null;

function getHighlighterInstance(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: ['github-light', 'github-dark'],
      langs: [
        'ts',
        'tsx',
        'js',
        'jsx',
        'java',
        'bash',
        'sh',
        'json',
        'yaml',
        'sql',
        'python',
        'markdown',
        'html',
        'css',
        'text',
      ],
    });
  }
  return highlighterPromise;
}

function calculateReadingTime(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 220));
  return `${minutes} min read`;
}

function extractFrontmatter(parsed: matter.GrayMatterFile<string>) {
  const rawDate = parsed.data.date;
  const dateStr =
    rawDate instanceof Date
      ? rawDate.toISOString().slice(0, 10)
      : String(rawDate ?? '');

  return {
    title: String(parsed.data.title ?? 'Untitled'),
    date: dateStr,
    tags: Array.isArray(parsed.data.tags) ? parsed.data.tags.map(String) : [],
    summary: String(parsed.data.summary ?? ''),
    draft: Boolean(parsed.data.draft ?? false),
  };
}

export function markdownPlugin(): Plugin {
  return {
    name: 'vite-plugin-markdown-shiki',
    async load(id) {
      if (!id.endsWith('.md?meta')) return null;
      const filePath = id.slice(0, -'?meta'.length);
      const raw = await fs.readFile(filePath, 'utf-8');
      const parsed = matter(raw);
      const data = extractFrontmatter(parsed);
      const readingTime = calculateReadingTime(parsed.content);
      return `export const frontmatter = ${JSON.stringify(data)};\nexport const readingTime = ${JSON.stringify(readingTime)};\nexport default { frontmatter, readingTime };`;
    },
    async transform(code, id) {
      if (!id.endsWith('.md')) return null;

      const parsed = matter(code);
      const highlighter = await getHighlighterInstance();
      const loadedLangs = highlighter.getLoadedLanguages();

      const marked = new Marked({
        gfm: true,
        breaks: false,
        renderer: {
          code({ text, lang }) {
            const normalizedLang = (lang || 'text').toLowerCase();
            const safeLang = loadedLangs.includes(normalizedLang) ? normalizedLang : 'text';
            return highlighter.codeToHtml(text, {
              lang: safeLang,
              themes: {
                light: 'github-light',
                dark: 'github-dark',
              },
            });
          },
        },
      });

      const html = await marked.parse(parsed.content);
      const readingTime = calculateReadingTime(parsed.content);
      const data = extractFrontmatter(parsed);

      return {
        code: `export const frontmatter = ${JSON.stringify(data)};\nexport const html = ${JSON.stringify(html)};\nexport const readingTime = ${JSON.stringify(readingTime)};\nexport default { frontmatter, html, readingTime };`,
        map: null,
      };
    },
  };
}
