import React, { useEffect, useState } from 'react';
import { Link, useRouter } from '../lib/router';
import { useTheme } from '../context/ThemeContext';
import { SITE } from '../data/site';
import { loadSearchContext } from '../lib/search-loader';
import { SearchIcon } from './Icons';
import { SearchPalette } from './SearchPalette';

const NAV_ITEMS = [
  { label: 'home', to: '/' },
  { label: 'projects', to: '/projects' },
  { label: 'blog', to: '/blog' },
  // { label: 'videos', to: '/videos' },
  { label: 'archive', to: '/archive', desktopOnly: true },
  { label: 'uses', to: '/uses' },
  { label: 'about', to: '/about' },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useRouter();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutHint, setShortcutHint] = useState('Ctrl+K');

  useEffect(() => {
    const isMac = /mac/i.test(navigator.platform || navigator.userAgent);
    setShortcutHint(isMac ? '⌘K' : 'Ctrl+K');
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              onMouseEnter={() => void loadSearchContext()}
              onFocus={() => void loadSearchContext()}
              aria-label="Search"
              title={`Search (${shortcutHint})`}
              className="inline-flex items-center justify-center self-center text-muted hover:text-ink leading-none"
            >
              <SearchIcon className="w-3.5 h-3.5" />
            </button>
            <a
              href={SITE.resumeUrl}
              target="_blank"
              rel="noopener noreferrer"
              download="Mohd_Mohitur_Rahaman_Resume.pdf"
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
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
};
