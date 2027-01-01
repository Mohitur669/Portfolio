// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildSearchIndex } from '../lib/search-index';
import { createSearchEngine, highlightMatches, searchDocuments } from '../lib/search-engine';
import { ThemeProvider } from '../context/ThemeContext';
import { RouterProvider } from '../lib/router';
import { SearchPalette } from '../components/SearchPalette';

afterEach(() => {
  cleanup();
});

describe('Search index & fuzzy engine', () => {
  it('builds documents across all site sources without drafts and splits blog sections', () => {
    const docs = buildSearchIndex();
    const types = new Set(docs.map((d) => d.type));

    expect(types.has('page')).toBe(true);
    expect(types.has('section')).toBe(true);
    expect(types.has('blog')).toBe(true);
    expect(types.has('project')).toBe(true);
    expect(types.has('experience')).toBe(true);
    expect(types.has('skill')).toBe(true);
    expect(types.has('link')).toBe(true);
    expect(types.has('action')).toBe(true);

    const blogSections = docs.filter((d) => d.id.startsWith('blog-sec:'));
    expect(blogSections.length).toBeGreaterThan(20);
    expect(blogSections.some((s) => s.url.includes('#'))).toBe(true);
  });

  it('tolerates typos and matches deep inside long post bodies', () => {
    const docs = buildSearchIndex();
    const engine = createSearchEngine(docs);

    const typoHits = searchDocuments(engine, 'sprnig boot');
    expect(typoHits.length).toBeGreaterThan(0);
    expect(
      typoHits.some((h) => `${h.doc.title} ${h.doc.keywords.join(' ')} ${h.doc.body}`.toLowerCase().includes('spring boot'))
    ).toBe(true);

    const deepHits = searchDocuments(engine, 'ACCOUNT_DELETE_R2_CONCURRENCY');
    expect(deepHits.length).toBeGreaterThan(0);
    expect(deepHits[0]?.doc.url).toContain('dpdp-account-deletion-and-post-commit-r2-purge');
  });

  it('ranks exact title matches ahead of body matches and highlights safely', () => {
    const docs = buildSearchIndex();
    const engine = createSearchEngine(docs);
    const hits = searchDocuments(engine, 'Colophon');

    expect(hits[0]?.doc.title).toBe('Colophon');
    const segments = highlightMatches('Colophon', [[0, 3]]);
    expect(segments).toEqual([
      { text: 'Colo', matched: true },
      { text: 'phon', matched: false },
    ]);
  });
});

describe('SearchPalette keyboard navigation', () => {
  it('opens, filters results, navigates with ArrowDown/Enter, and closes on Escape', async () => {
    const onClose = vi.fn();

    render(
      <ThemeProvider>
        <RouterProvider initialPath="/">
          <SearchPalette open={true} onClose={onClose} />
        </RouterProvider>
      </ThemeProvider>
    );

    const input = await screen.findByRole('combobox');
    await waitFor(() => {
      expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    });

    fireEvent.change(input, { target: { value: 'Colophon' } });
    await waitFor(() => {
      expect(screen.getAllByRole('option')[0]?.getAttribute('aria-selected')).toBe('true');
    });

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(screen.getAllByRole('option')[1]?.getAttribute('aria-selected')).toBe('true');
    });

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    await waitFor(() => {
      expect(screen.getAllByRole('option')[0]?.getAttribute('aria-selected')).toBe('true');
    });

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
