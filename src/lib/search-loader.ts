import type Fuse from 'fuse.js';
import type { HighlightSegment, SearchHit } from './search-engine';
import type { SearchDocument } from './search-index';
import type { RangeTuple } from 'fuse.js';

export interface LoadedSearchContext {
  docs: SearchDocument[];
  engine: Fuse<SearchDocument>;
  search: (query: string, limit?: number) => SearchHit[];
  highlight: (text: string, indices: readonly RangeTuple[]) => HighlightSegment[];
}

let cachedPromise: Promise<LoadedSearchContext> | null = null;

export function loadSearchContext(): Promise<LoadedSearchContext> {
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      import('./search-index'),
      import('./search-engine'),
    ])
      .then(([{ buildSearchIndex }, { createSearchEngine, searchDocuments, highlightMatches }]) => {
        const docs = buildSearchIndex();
        const engine = createSearchEngine(docs);
        return {
          docs,
          engine,
          search: (query: string, limit = 24) => searchDocuments(engine, query, limit),
          highlight: highlightMatches,
        };
      })
      .catch((err) => {
        cachedPromise = null;
        throw err;
      });
  }
  return cachedPromise;
}
