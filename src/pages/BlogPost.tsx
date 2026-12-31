import React, { useEffect, useState } from 'react';
import {
  formatPostDate,
  getAdjacentPosts,
  getCachedPostHtml,
  getPostBySlug,
  getRelatedPosts,
  loadPostHtml,
  prefetchPosts,
} from '../lib/posts';
import { Link } from '../lib/router';
import { NotFound } from './NotFound';

export const BlogPost: React.FC<{ slug: string }> = ({ slug }) => {
  const post = getPostBySlug(slug);
  const [html, setHtml] = useState<string>(() => {
    const cached = post?.html || getCachedPostHtml(slug);
    if (cached) return cached;
    if (typeof document !== 'undefined') {
      const preRendered = document.querySelector(`#root[data-route="/blog/${slug}"] .prose`);
      if (preRendered) return preRendered.innerHTML;
    }
    return '';
  });

  useEffect(() => {
    let cancelled = false;
    if (!post) return;
    const cached = post.html || getCachedPostHtml(slug);
    if (cached) {
      setHtml(cached);
      return;
    }
    loadPostHtml(slug).then((loaded) => {
      if (!cancelled && loaded) {
        setHtml(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [slug, post]);

  if (!post) {
    return <NotFound />;
  }

  const { previous, next } = getAdjacentPosts(slug);
  const related = getRelatedPosts(slug, 3);

  useEffect(() => {
    const slugs = [previous?.slug, next?.slug, ...related.map((r) => r.slug)].filter(
      (s): s is string => Boolean(s)
    );
    return prefetchPosts(slugs);
  }, [slug]);

  return (
    <article className="space-y-5 pt-2">
      <header className="space-y-1.5 border-b border-border pb-3">
        <p className="text-xs">
          <Link to="/blog">← back to blog</Link>
        </p>
        <h1 className="text-xl font-semibold">{post.title}</h1>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <time dateTime={post.date}>{formatPostDate(post.date)}</time>
          <span>·</span>
          <span>{post.readingTime}</span>
          {post.tags.length > 0 && (
            <>
              <span>·</span>
              <span className="font-mono">{post.tags.map((t) => `#${t}`).join(' ')}</span>
            </>
          )}
          {post.draft && <span>[draft]</span>}
        </div>
      </header>

      <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />

      {(previous || next || related.length > 0) && (
        <footer className="space-y-5 border-t border-border pt-5 text-sm">
          {(previous || next) && (
            <nav
              aria-label="Post navigation"
              className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono"
            >
              <div>
                {previous ? (
                  <Link
                    to={`/blog/${previous.slug}`}
                    aria-label={`Previous post: ${previous.title}`}
                    className="text-accent no-underline"
                  >
                    ← <span className="underline">prev</span>
                  </Link>
                ) : (
                  <span className="text-muted opacity-50">← prev</span>
                )}
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="text-accent no-underline"
                >
                  ↑ <span className="underline">back to top</span>
                </button>
              </div>
              <div>
                {next ? (
                  <Link
                    to={`/blog/${next.slug}`}
                    aria-label={`Next post: ${next.title}`}
                    className="text-accent no-underline"
                  >
                    <span className="underline">next</span> →
                  </Link>
                ) : (
                  <span className="text-muted opacity-50">next →</span>
                )}
              </div>
            </nav>
          )}

          {related.length > 0 && (
            <section className="space-y-2 border-t border-border pt-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                related posts
              </h2>
              <ul className="space-y-1.5">
                {related.map((item) => (
                  <li key={item.slug} className="flex items-baseline justify-between gap-3">
                    <Link to={`/blog/${item.slug}`} className="min-w-0 flex-1 truncate">
                      {item.title}
                    </Link>
                    <span className="shrink-0 text-xs text-muted tabular-nums">
                      {formatPostDate(item.date)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </footer>
      )}
    </article>
  );
};
