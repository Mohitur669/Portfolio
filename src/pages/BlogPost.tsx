import React from 'react';
import { getPostBySlug, formatPostDate } from '../lib/posts';
import { Link } from '../lib/router';
import { NotFound } from './NotFound';

export const BlogPost: React.FC<{ slug: string }> = ({ slug }) => {
  const post = getPostBySlug(slug);

  if (!post) {
    return <NotFound />;
  }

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

      <div className="prose" dangerouslySetInnerHTML={{ __html: post.html }} />
    </article>
  );
};
