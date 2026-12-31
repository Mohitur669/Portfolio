import React, { useEffect, useState } from 'react';
import { getAllPosts, formatPostDate, prefetchPosts } from '../lib/posts';
import { Link } from '../lib/router';

const POSTS_PER_PAGE = 5;

export const Blog: React.FC = () => {
  const posts = getAllPosts();
  const totalPages = Math.max(1, Math.ceil(posts.length / POSTS_PER_PAGE));
  const [page, setPage] = useState(1);

  useEffect(() => {
    const param = Number(new URLSearchParams(window.location.search).get('page'));
    if (Number.isInteger(param) && param >= 1 && param <= totalPages) {
      setPage(param);
    }
  }, [totalPages]);

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setPage(clamped);
    const url = clamped === 1 ? '/blog' : `/blog?page=${clamped}`;
    window.history.pushState({}, '', url);
    window.scrollTo(0, 0);
  };

  const start = (page - 1) * POSTS_PER_PAGE;
  const visiblePosts = posts.slice(start, start + POSTS_PER_PAGE);

  useEffect(() => {
    return prefetchPosts(visiblePosts.map((p) => p.slug));
  }, [page]);

  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">blog</h1>
        <p className="mt-1 text-muted">
          Deep dives into the Tech. <Link to="/archive">view archive</Link>.
        </p>
      </header>

      {posts.length === 0 ? (
        <p className="text-muted border-t border-border pt-4">No posts published yet.</p>
      ) : (
        <>
          <ul className="space-y-4 border-t border-border pt-4">
            {visiblePosts.map((post) => (
              <li key={post.slug} className="space-y-0.5">
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4">
                  <Link to={`/blog/${post.slug}`} className="font-medium">
                    {post.title}
                  </Link>
                  <div className="flex items-center gap-2 text-xs text-muted shrink-0">
                    <time dateTime={post.date}>{formatPostDate(post.date)}</time>
                    <span>·</span>
                    <span>{post.readingTime}</span>
                  </div>
                </div>
                {post.summary && <p className="text-muted">{post.summary}</p>}
                {post.tags.length > 0 && (
                  <p className="text-xs font-mono text-muted">
                    {post.tags.map((tag) => `#${tag}`).join(' ')}
                    {post.draft && <span className="ml-2">[draft]</span>}
                  </p>
                )}
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <nav
              aria-label="Blog pagination"
              className="border-t border-border pt-4 flex flex-wrap items-center justify-between gap-3 text-xs font-mono"
            >
              <button
                type="button"
                onClick={() => goToPage(page - 1)}
                disabled={page === 1}
                className={
                  page === 1
                    ? 'text-muted opacity-50 cursor-default'
                    : 'text-accent'
                }
              >
                ← <span className={page === 1 ? '' : 'underline'}>prev</span>
              </button>

              <div className="flex items-center gap-2">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => goToPage(num)}
                    aria-current={num === page ? 'page' : undefined}
                    className={
                      num === page
                        ? 'text-ink font-semibold px-1'
                        : 'text-accent underline px-1'
                    }
                  >
                    {num}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => goToPage(page + 1)}
                disabled={page === totalPages}
                className={
                  page === totalPages
                    ? 'text-muted opacity-50 cursor-default'
                    : 'text-accent'
                }
              >
                <span className={page === totalPages ? '' : 'underline'}>next</span> →
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
};
