import React from 'react';
import { Link, useRouter } from '../lib/router';
import { useTheme } from '../context/ThemeContext';
import { SITE } from '../data/site';

const NAV_ITEMS = [
  { label: 'home', to: '/' },
  { label: 'projects', to: '/projects' },
  { label: 'blog', to: '/blog' },
  { label: 'archive', to: '/archive', desktopOnly: true },
  { label: 'uses', to: '/uses' },
  { label: 'about', to: '/about' },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useRouter();
  const { resolvedTheme, toggleTheme } = useTheme();

  const handleResumeDownload = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    try {
      const res = await fetch(SITE.resumeUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'Mohd_Mohitur_Rahaman_Resume.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.location.assign(SITE.resumeUrl);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-2 focus:py-1 focus:bg-bg focus:text-ink focus:border focus:border-border"
      >
        Skip to content
      </a>

      <header className="w-full max-w-[970px] mx-auto px-[15px] pt-6 pb-4">
        <div className="flex items-baseline justify-between gap-4 border-b border-border pb-2">
          <nav aria-label="Primary" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm sm:text-[15px]">
            {NAV_ITEMS.map((item) => {
              const isActive =
                item.to === '/'
                  ? pathname === '/'
                  : pathname === item.to || pathname.startsWith(`${item.to}/`);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isActive ? 'page' : undefined}
                  className={`${item.desktopOnly ? 'hidden sm:inline ' : ''}${
                    isActive ? 'text-ink font-semibold no-underline' : 'text-accent'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-baseline gap-3 shrink-0">
            <a
              href={SITE.resumeUrl}
              download="Mohd_Mohitur_Rahaman_Resume.pdf"
              onClick={handleResumeDownload}
              className="text-xs font-mono text-accent underline"
            >
              resume
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="text-xs font-mono text-muted hover:text-ink underline"
            >
              {resolvedTheme === 'dark' ? 'light' : 'dark'}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 w-full max-w-[970px] mx-auto px-[15px] pb-12 text-[16px] sm:text-[17px]">
        {children}
      </main>

      <footer className="w-full max-w-[970px] mx-auto px-[15px] py-5 border-t border-border text-sm text-muted flex flex-wrap items-center justify-between gap-2">
        <span>{SITE.name}</span>
        <div className="flex items-center gap-3">
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted"
          >
            sitemap
          </a>
          <Link to="/about" className="text-muted">contact</Link>
        </div>
      </footer>
    </div>
  );
};
