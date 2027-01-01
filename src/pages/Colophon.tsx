import React from 'react';
import { COLOPHON_SECTIONS } from '../data/colophon';
import { Link } from '../lib/router';

export const Colophon: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">colophon</h1>
        <p className="mt-1 text-muted">How this website is built, compiled, and served.</p>
      </header>

      <div className="space-y-6 border-t border-border pt-4">
        {COLOPHON_SECTIONS.map((sec) => (
          <section key={sec.id} id={sec.id} className="space-y-2 scroll-mt-16">
            <h2 className="font-semibold border-b border-border pb-0.5">{sec.heading}</h2>
            {sec.paragraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </section>
        ))}

        <p className="text-xs text-muted pt-2 border-t border-border">
          <Link to="/about">← back to about</Link>
        </p>
      </div>
    </div>
  );
};
