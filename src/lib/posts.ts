import type { BlogFrontmatter, BlogPost } from '../types';

interface MarkdownModule {
  frontmatter: BlogFrontmatter;
  html: string;
  readingTime: string;
}

const rawModules = import.meta.glob<MarkdownModule>('../content/blog/*.md', { eager: true });

function extractSlug(filePath: string): string {
  const filename = filePath.split('/').pop() ?? '';
  return filename.replace(/\.md$/, '');
}

function extractYear(dateStr: string): string {
  const match = /^(\d{4})/.exec(dateStr.trim());
  return match?.[1] ?? 'Unknown';
}

export function formatPostDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function getAllPosts(options?: { includeDrafts?: boolean }): BlogPost[] {
  const includeDrafts = options?.includeDrafts ?? import.meta.env.DEV;

  const posts: BlogPost[] = Object.entries(rawModules).map(([path, mod]) => {
    const slug = extractSlug(path);
    return {
      slug,
      title: mod.frontmatter.title,
      date: mod.frontmatter.date,
      tags: mod.frontmatter.tags ?? [],
      summary: mod.frontmatter.summary ?? '',
      draft: Boolean(mod.frontmatter.draft),
      html: mod.html,
      readingTime: mod.readingTime,
      year: extractYear(mod.frontmatter.date),
    };
  });

  return posts
    .filter((post) => includeDrafts || !post.draft)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function getPostBySlug(
  slug: string,
  options?: { includeDrafts?: boolean }
): BlogPost | undefined {
  return getAllPosts(options).find((post) => post.slug === slug);
}

export function getPostsByYear(
  options?: { includeDrafts?: boolean }
): Array<{ year: string; posts: BlogPost[] }> {
  const grouped = new Map<string, BlogPost[]>();
  for (const post of getAllPosts(options)) {
    const existing = grouped.get(post.year) ?? [];
    existing.push(post);
    grouped.set(post.year, existing);
  }
  return Array.from(grouped.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([year, posts]) => ({ year, posts }));
}
