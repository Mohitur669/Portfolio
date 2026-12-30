import React from 'react';
import { Link, useRouter } from '../lib/router';

export const NotFound: React.FC = () => {
  const { pathname } = useRouter();
  const displayPath = pathname === '/404' ? '/unknown' : pathname;

  return (
    <div className="space-y-6 pt-2">
      <header className="space-y-1.5 border-b border-border pb-3">
        <p className="text-xs font-mono text-muted">HTTP 404 · Not Found</p>
        <h1 className="text-xl font-semibold">404 — Page not found</h1>
      </header>

      <div className="space-y-4">
        <p className="text-ink">
          Nothing lives at <code className="font-mono text-sm">{displayPath}</code>. The route may
          have moved or never existed.
        </p>

        <pre className="overflow-x-auto rounded border border-border bg-surface p-3 text-xs font-mono text-muted">
{`$ curl -I https://mohitur.com${displayPath}
HTTP/2 404
content-type: text/html; charset=utf-8`}
        </pre>

        <nav aria-label="404 navigation" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs font-mono">
          <Link to="/" className="text-accent no-underline">
            ← <span className="underline">home</span>
          </Link>
          <Link to="/blog" className="text-accent underline">
            blog
          </Link>
          <Link to="/projects" className="text-accent underline">
            projects
          </Link>
          <Link to="/archive" className="text-accent underline">
            archive
          </Link>
        </nav>
      </div>
    </div>
  );
};
