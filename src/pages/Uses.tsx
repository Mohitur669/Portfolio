import React from 'react';
import { USES } from '../data/uses';

export const Uses: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">uses</h1>
        <p className="mt-1 text-muted">Languages, frameworks, and tools I work with.</p>
      </header>

      <div className="space-y-6 border-t border-border pt-4">
        {USES.map((group) => (
          <section key={group.category}>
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
        ))}
      </div>
    </div>
  );
};
