import React from 'react';
import { NOW } from '../data/now';
import { formatPostDate } from '../lib/posts';

export const Now: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">now</h1>
        <p className="mt-1 text-xs text-muted">
          last updated: <time dateTime={NOW.lastUpdated}>{formatPostDate(NOW.lastUpdated)}</time>
        </p>
      </header>

      <div className="space-y-4 border-t border-border pt-4">
        {NOW.items.map((item, idx) => (
          <section key={item.heading} id={`now-${idx}`} className="scroll-mt-16">
            <h2 className="font-semibold">{item.heading}</h2>
            <p className="mt-0.5 text-muted">{item.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
};
