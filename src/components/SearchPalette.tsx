import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { useRouter } from '../lib/router';
import type { HighlightSegment, SearchHit } from '../lib/search-engine';
import type { SearchDocument, SearchDocumentType } from '../lib/search-index';
import { loadSearchContext, type LoadedSearchContext } from '../lib/search-loader';
import { SearchIcon } from './Icons';

interface SearchPaletteProps {
  open: boolean;
  onClose: () => void;
}

const TYPE_LABELS: Record<SearchDocumentType, string> = {
  page: 'Pages',
  section: 'Sections',
  blog: 'Blog',
  project: 'Projects',
  experience: 'Experience',
  skill: 'Skills',
  link: 'Links',
  action: 'Actions',
};

const TYPE_BADGES: Record<SearchDocumentType, string> = {
  page: 'PG',
  section: 'SEC',
  blog: 'POST',
  project: 'PRJ',
  experience: 'EXP',
  skill: 'SKL',
  link: 'LNK',
  action: 'ACT',
};

const HighlightedText: React.FC<{
  text: string;
  segments: HighlightSegment[];
}> = ({ text, segments }) => {
  if (segments.length === 0) return <>{text}</>;
  return (
    <>
      {segments.map((seg, i) =>
        seg.matched ? (
          <mark
            key={i}
            className="bg-blue-500/15 dark:bg-sky-400/25 text-ink rounded-[2px] px-0.5 font-semibold"
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
};

export const SearchPalette: React.FC<SearchPaletteProps> = ({ open, onClose }) => {
  const { navigate } = useRouter();
  const { toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [ctx, setCtx] = useState<LoadedSearchContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  // Load search index lazily when opened
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadSearchContext()
      .then((loaded) => {
        if (!cancelled) {
          setCtx(loaded);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Failed to load search index. Please try again.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Body scroll lock, focus save/restore, autofocus
  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    return () => {
      cancelAnimationFrame(timer);
      document.body.style.overflow = prevOverflow;
      setQuery('');
      setActiveIndex(0);
      previouslyFocusedRef.current?.focus();
    };
  }, [open]);

  const items: SearchHit[] = useMemo(() => {
    if (!ctx) return [];
    const trimmed = query.trim();
    if (!trimmed) {
      const quickIds = new Set([
        'action:toggle-theme',
        'link:resume',
        'section:about-contact',
        'page:/blog',
        'page:/projects',
        'page:/now',
        'page:/uses',
      ]);
      const quickDocs = ctx.docs.filter((d) => quickIds.has(d.id));
      return quickDocs.map((doc) => ({
        doc,
        score: 0,
        titleMatches: [],
        snippet: doc.description,
        snippetMatches: [],
      }));
    }
    return ctx.search(trimmed, 24);
  }, [ctx, query]);

  const grouped = useMemo(() => {
    const map = new Map<SearchDocumentType, Array<{ hit: SearchHit; flatIndex: number }>>();
    items.forEach((hit, flatIndex) => {
      const list = map.get(hit.doc.type) ?? [];
      list.push({ hit, flatIndex });
      map.set(hit.doc.type, list);
    });
    return Array.from(map.entries());
  }, [items]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  const executeItem = (doc: SearchDocument) => {
    onClose();
    if (doc.actionId === 'toggle-theme') {
      toggleTheme();
      return;
    }
    if (doc.external) {
      window.open(doc.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (doc.url.startsWith('mailto:')) {
      window.location.href = doc.url;
      return;
    }
    navigate(doc.url);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'Tab' && dialogRef.current) {
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'input, button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length > 0) {
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
    if (items.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      const selected = items[activeIndex];
      if (selected) {
        e.preventDefault();
        executeItem(selected.doc);
      }
    }
  };

  if (!open) return null;

  const activeItem = items[activeIndex];
  const activeOptionId = activeItem ? `search-option-${activeIndex}` : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-bg/70 sm:bg-black/45 backdrop-blur-sm motion-reduce:transition-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Site search"
        className="w-full h-full sm:h-auto sm:max-h-[78vh] sm:max-w-2xl sm:mt-16 bg-bg border-0 sm:border sm:border-border sm:rounded-lg shadow-xl flex flex-col overflow-hidden"
      >
        {/* Search Input Row */}
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5 shrink-0">
          <SearchIcon className="w-4 h-4 text-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results-list"
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label="Search site"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search posts, projects, skills, sections, actions..."
            className="w-full bg-transparent text-ink placeholder:text-muted text-sm sm:text-base focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="text-xs font-mono text-muted hover:text-ink border border-border rounded px-1.5 py-0.5 shrink-0"
          >
            Esc
          </button>
        </div>

        {/* Results */}
        <div
          id="search-results-list"
          role="listbox"
          aria-label="Search results"
          className="flex-1 overflow-y-auto px-2 py-2 space-y-3"
        >
          {loading && !ctx && (
            <p className="px-3 py-6 text-center text-sm text-muted font-mono">
              Loading search index…
            </p>
          )}

          {error && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              {error}
            </p>
          )}

          {!loading && !error && ctx && items.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              No results found for &ldquo;{query}&rdquo;.
            </p>
          )}

          {!error &&
            ctx &&
            grouped.map(([type, entries]) => (
              <div key={type} className="space-y-1">
                <div className="px-2.5 text-[11px] font-mono uppercase tracking-wider text-muted">
                  {query.trim() ? TYPE_LABELS[type] : 'Quick Links & Actions'}
                </div>
                <div className="space-y-0.5">
                  {entries.map(({ hit, flatIndex }) => {
                    const isActive = flatIndex === activeIndex;
                    const titleSegs = ctx.highlight(hit.doc.title, hit.titleMatches);
                    const snippetSegs = ctx.highlight(hit.snippet, hit.snippetMatches);

                    return (
                      <button
                        key={hit.doc.id}
                        id={`search-option-${flatIndex}`}
                        ref={(el) => {
                          itemRefs.current[flatIndex] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onClick={() => executeItem(hit.doc)}
                        className={`w-full text-left px-2.5 py-2 rounded flex items-start gap-2.5 transition-colors motion-reduce:transition-none ${
                          isActive ? 'bg-surface' : 'hover:bg-surface/60'
                        }`}
                      >
                        <span className="mt-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded border border-border text-muted shrink-0">
                          {TYPE_BADGES[hit.doc.type]}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-medium text-ink truncate">
                              <HighlightedText text={hit.doc.title} segments={titleSegs} />
                            </span>
                            <span className="text-[11px] font-mono text-muted shrink-0 truncate max-w-[40%]">
                              {hit.doc.breadcrumb}
                            </span>
                          </div>
                          {hit.snippet && (
                            <p className="text-xs text-muted line-clamp-2 mt-0.5">
                              <HighlightedText text={hit.snippet} segments={snippetSegs} />
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>

        {/* Footer hints */}
        <div className="hidden sm:flex items-center justify-between border-t border-border px-3.5 py-2 text-[11px] font-mono text-muted shrink-0">
          <span>↑↓ navigate · Enter open · Esc close</span>
          <span>/ or ⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
