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

export function slugifyHeading(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~[\]()]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, (block) => {
      const lines = block.split('\n').slice(1, -1);
      return ` ${lines.join(' ')} `;
    })
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\|/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitMarkdownSections(content: string): Array<{ id: string; heading: string; text: string }> {
  const sections: Array<{ id: string; heading: string; text: string }> = [];
  const lines = content.split('\n');
  let currentHeading = '';
  let currentId = '';
  let buffer: string[] = [];
  let inCodeFence = false;

  const flush = () => {
    const cleaned = stripMarkdown(buffer.join('\n'));
    if (cleaned) {
      sections.push({ id: currentId, heading: currentHeading, text: cleaned });
    }
    buffer = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
    }
    if (!inCodeFence) {
      const match = /^(#{2,3})\s+(.+)$/.exec(line);
      if (match) {
        flush();
        currentHeading = stripMarkdown(match[2] ?? '');
        currentId = slugifyHeading(currentHeading);
        continue;
      }
    }
    buffer.push(line);
  }
  flush();

  return sections;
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
      if (id.endsWith('.md?meta')) {
        const filePath = id.slice(0, -'?meta'.length);
        const raw = await fs.readFile(filePath, 'utf-8');
        const parsed = matter(raw);
        const data = extractFrontmatter(parsed);
        const readingTime = calculateReadingTime(parsed.content);
        return `export const frontmatter = ${JSON.stringify(data)};\nexport const readingTime = ${JSON.stringify(readingTime)};\nexport default { frontmatter, readingTime };`;
      }
      if (id.endsWith('.md?search')) {
        const filePath = id.slice(0, -'?search'.length);
        const raw = await fs.readFile(filePath, 'utf-8');
        const parsed = matter(raw);
        const data = extractFrontmatter(parsed);
        const sections = splitMarkdownSections(parsed.content);
        return `export const frontmatter = ${JSON.stringify(data)};\nexport const sections = ${JSON.stringify(sections)};\nexport default { frontmatter, sections };`;
      }
      return null;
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
          heading({ tokens, depth }) {
            const inner = this.parser.parseInline(tokens);
            const headingId = slugifyHeading(inner);
            return `<h${depth} id="${headingId}" class="scroll-mt-16">${inner}</h${depth}>\n`;
          },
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
