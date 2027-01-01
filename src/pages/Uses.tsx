import React from 'react';
import { USES } from '../data/uses';

export const Uses: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">uses</h1>
        <p className="mt-1 text-muted">The stack, cloud, and tools I rely on daily.</p>
      </header>

      <div className="space-y-6 border-t border-border pt-4">
        {USES.map((group) => {
          const id = `uses-${group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
          return (
            <section key={group.category} id={id} className="scroll-mt-16">
              <h2 className="font-semibold border-b border-border pb-0.5 mb-2">{group.category}</h2>
            <ul className="space-y-1.5">
              {group.items.map((item) => (
                <li key={item.name}>
                  {item.href ? (
                    <a href={item.href} target="_blank" rel="noopener noreferrer" className="font-medium">
                      {item.name}
                    </a>
                  ) : (
                    <span className="font-medium text-ink">{item.name}</span>
                  )}
                  {item.note && <span className="text-muted"> — {item.note}</span>}
                </li>
              ))}
            </ul>
          </section>
          );
        })}
      </div>
    </div>
  );
};
