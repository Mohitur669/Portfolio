import React from 'react';
import { getAllPosts, formatPostDate } from '../lib/posts';
import { Link } from '../lib/router';

export const Blog: React.FC = () => {
  const posts = getAllPosts();

  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">blog</h1>
        <p className="mt-1 text-muted">
          Notes on backend engineering, cloud infrastructure, and AI systems.{' '}
          <Link to="/archive">view archive</Link>.
        </p>
      </header>

      {posts.length === 0 ? (
        <p className="text-muted border-t border-border pt-4">No posts published yet.</p>
      ) : (
        <ul className="space-y-4 border-t border-border pt-4">
          {posts.map((post) => (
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
      )}
    </div>
  );
};
