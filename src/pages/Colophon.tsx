import React from 'react';
import { Link } from '../lib/router';

export const Colophon: React.FC = () => {
  return (
    <div className="space-y-6 pt-2">
      <header>
        <h1 className="text-xl font-semibold">colophon</h1>
        <p className="mt-1 text-muted">How this website is built and served.</p>
      </header>

      <div className="space-y-3 border-t border-border pt-4">
        <p>
          This site is built with React, Vite, TypeScript (strict), and Tailwind CSS. Every route is
          pre-rendered to static HTML at build time without a backend or database.
        </p>
        <p>
          Blog posts are written in plain Markdown (<code>.md</code>), not MDX, and compiled at
          build time using <code>gray-matter</code>, <code>marked</code>, and <code>shiki</code>{' '}
          for dual light/dark syntax highlighting—shipping zero Markdown parser JavaScript to the
          browser.
        </p>
        <p>
          Typography uses the system UI and monospace font stacks. The layout and restraint are
          inspired by{' '}
          <a href="https://karpathy.ai" target="_blank" rel="noopener noreferrer">
            karpathy.ai
          </a>{' '}
          and{' '}
          <a href="https://isak.me" target="_blank" rel="noopener noreferrer">
            isak.me
          </a>
          .
        </p>
        <p>
          <Link to="/about">← back to about</Link>
        </p>
      </div>
    </div>
  );
};
