import type { BlogFrontmatter, BlogPost } from '../types';

interface MarkdownMetaModule {
  frontmatter: BlogFrontmatter;
  readingTime: string;
}

interface MarkdownContentModule extends MarkdownMetaModule {
  html: string;
}

const metaModules = import.meta.glob<MarkdownMetaModule>('../content/blog/*.md', {
  eager: true,
  query: '?meta',
});

const lazyContentModules = import.meta.glob<MarkdownContentModule>('../content/blog/*.md', {
  eager: false,
});

const ssrHtmlBySlug = new Map<string, string>();
const pendingHtmlLoads = new Map<string, Promise<string>>();

export function registerSsrPostHtml(modules: Record<string, MarkdownContentModule>): void {
  for (const [path, mod] of Object.entries(modules)) {
    ssrHtmlBySlug.set(extractSlug(path), mod.html);
  }
}

export function getCachedPostHtml(slug: string): string {
  return ssrHtmlBySlug.get(slug) ?? '';
}

function extractSlug(filePath: string): string {
  const filename = filePath.split('/').pop() ?? '';
  return filename.replace(/\.md(?:\?.*)?$/, '');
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

  const posts: BlogPost[] = Object.entries(metaModules).map(([path, mod]) => {
    const slug = extractSlug(path);
    return {
      slug,
      title: mod.frontmatter.title,
      date: mod.frontmatter.date,
      tags: mod.frontmatter.tags ?? [],
      summary: mod.frontmatter.summary ?? '',
      draft: Boolean(mod.frontmatter.draft),
      html: ssrHtmlBySlug.get(slug) ?? '',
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

export async function loadPostHtml(slug: string): Promise<string> {
  const cached = ssrHtmlBySlug.get(slug);
  if (cached) return cached;

  const inflight = pendingHtmlLoads.get(slug);
  if (inflight) return inflight;

  const entry = Object.entries(lazyContentModules).find(([path]) => extractSlug(path) === slug);
  if (!entry) return '';

  const promise = entry[1]()
    .then((mod) => {
      ssrHtmlBySlug.set(slug, mod.html);
      pendingHtmlLoads.delete(slug);
      return mod.html;
    })
    .catch(() => {
      pendingHtmlLoads.delete(slug);
      return '';
    });

  pendingHtmlLoads.set(slug, promise);
  return promise;
}

export function prefetchPosts(slugs: string[]): () => void {
  if (typeof window === 'undefined' || slugs.length === 0) return () => {};
  const run = () => {
    for (const slug of slugs) {
      if (slug && !ssrHtmlBySlug.has(slug)) {
        void loadPostHtml(slug);
      }
    }
  };
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(run, { timeout: 1000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = setTimeout(run, 100);
  return () => clearTimeout(timer);
}

export function getAdjacentPosts(
  slug: string,
  options?: { includeDrafts?: boolean }
): { previous?: BlogPost; next?: BlogPost } {
  const posts = getAllPosts(options);
  const index = posts.findIndex((p) => p.slug === slug);
  if (index === -1) return {};
  return {
    next: index > 0 ? posts[index - 1] : undefined,
    previous: index < posts.length - 1 ? posts[index + 1] : undefined,
  };
}

export function getRelatedPosts(
  slug: string,
  limit = 3,
  options?: { includeDrafts?: boolean }
): BlogPost[] {
  const posts = getAllPosts(options);
  const current = posts.find((p) => p.slug === slug);
  if (!current) return [];

  const currentTags = new Set(current.tags.map((t) => t.toLowerCase()));
  return posts
    .filter((p) => p.slug !== slug)
    .map((p) => {
      const overlap = p.tags.reduce(
        (acc, t) => acc + (currentTags.has(t.toLowerCase()) ? 1 : 0),
        0
      );
      return { post: p, overlap };
    })
    .filter((item) => item.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || b.post.date.localeCompare(a.post.date))
    .slice(0, limit)
    .map((item) => item.post);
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
