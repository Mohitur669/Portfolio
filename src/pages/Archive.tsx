import React from 'react';
import { getPostsByYear } from '../lib/posts';
import { PostList } from '../components/PostList';

export const Archive: React.FC = () => {
  const groups = getPostsByYear();

  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">archive</h1>
        <p className="mt-1 text-muted">Every post, filed by year.</p>
      </header>

      {groups.length === 0 ? (
        <p className="text-muted border-t border-border pt-4">No posts published yet.</p>
      ) : (
        <div className="space-y-6 border-t border-border pt-4">
          {groups.map((group) => (
            <section key={group.year} aria-labelledby={`year-${group.year}`}>
              <h2
                id={`year-${group.year}`}
                className="font-semibold font-mono border-b border-border pb-0.5 mb-2"
              >
                {group.year}
              </h2>
              <PostList posts={group.posts} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
