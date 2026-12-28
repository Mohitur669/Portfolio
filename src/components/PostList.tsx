import React from 'react';
import { Link } from '../lib/router';
import { formatPostDate } from '../lib/posts';
import type { BlogPost } from '../types';

export const PostList: React.FC<{ posts: BlogPost[]; showTags?: boolean }> = ({
  posts,
  showTags = false,
}) => {
  if (posts.length === 0) {
    return <p className="text-muted">No posts published yet.</p>;
  }

  return (
    <ul className="space-y-1.5">
      {posts.map((post) => (
        <li
          key={post.slug}
          className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4"
        >
          <div className="min-w-0">
            <Link to={`/blog/${post.slug}`}>{post.title}</Link>
            {post.draft && (
              <span className="ml-1.5 text-xs font-mono text-muted">[draft]</span>
            )}
            {showTags && post.tags.length > 0 && (
              <span className="ml-2 text-xs text-muted">
                {post.tags.map((t) => `#${t}`).join(' ')}
              </span>
            )}
          </div>
          <time dateTime={post.date} className="text-xs text-muted shrink-0">
            {formatPostDate(post.date)}
          </time>
        </li>
      ))}
    </ul>
  );
};
