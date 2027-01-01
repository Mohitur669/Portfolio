import Fuse, { type FuseResultMatch, type RangeTuple } from 'fuse.js';
import type { SearchDocument } from './search-index';

export interface SearchHit {
  doc: SearchDocument;
  score: number;
  titleMatches: RangeTuple[];
  snippet: string;
  snippetMatches: RangeTuple[];
}

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

export function createSearchEngine(docs: SearchDocument[]): Fuse<SearchDocument> {
  return new Fuse(docs, {
    keys: [
      { name: 'title', weight: 4 },
      { name: 'keywords', weight: 3 },
      { name: 'description', weight: 2 },
      { name: 'body', weight: 1 },
    ],
    ignoreLocation: true,
    threshold: 0.35,
    minMatchCharLength: 2,
    includeMatches: true,
    includeScore: true,
  });
}

function mergeRanges(ranges: readonly RangeTuple[]): RangeTuple[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: RangeTuple[] = [[sorted[0]![0], sorted[0]![1]]];
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i]!;
    const last = merged[merged.length - 1]!;
    if (start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

export function highlightMatches(text: string, indices: readonly RangeTuple[]): HighlightSegment[] {
  if (!text) return [];
  const merged = mergeRanges(indices);
  if (merged.length === 0) return [{ text, matched: false }];

  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const [start, end] of merged) {
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), matched: false });
    }
    segments.push({ text: text.slice(start, end + 1), matched: true });
    cursor = end + 1;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), matched: false });
  }

  return segments;
}

function buildSnippet(
  doc: SearchDocument,
  matches: readonly FuseResultMatch[] | undefined
): { snippet: string; snippetMatches: RangeTuple[] } {
  const bodyMatch = matches?.find((m) => m.key === 'body');
  if (bodyMatch && bodyMatch.value && bodyMatch.indices.length > 0) {
    const [firstStart] = bodyMatch.indices[0]!;
    const windowStart = Math.max(0, firstStart - 45);
    const windowEnd = Math.min(bodyMatch.value.length, windowStart + 140);
    const slice = bodyMatch.value.slice(windowStart, windowEnd);
    const prefix = windowStart > 0 ? '…' : '';
    const suffix = windowEnd < bodyMatch.value.length ? '…' : '';
    const offset = prefix.length - windowStart;
    const shifted: RangeTuple[] = [];
    for (const [s, e] of bodyMatch.indices) {
      if (e >= windowStart && s < windowEnd) {
        shifted.push([
          Math.max(0, s) + offset,
          Math.min(windowEnd - 1, e) + offset,
        ]);
      }
    }
    return { snippet: `${prefix}${slice}${suffix}`, snippetMatches: shifted };
  }

  const descMatch = matches?.find((m) => m.key === 'description');
  if (descMatch && descMatch.value) {
    return { snippet: descMatch.value, snippetMatches: [...descMatch.indices] };
  }

  const fallback = doc.description || doc.body;
  return {
    snippet: fallback.length > 140 ? `${fallback.slice(0, 140)}…` : fallback,
    snippetMatches: [],
  };
}

export function searchDocuments(
  engine: Fuse<SearchDocument>,
  rawQuery: string,
  limit = 24
): SearchHit[] {
  const query = rawQuery.trim();
  if (!query) return [];

  const lowerQuery = query.toLowerCase();
  const results = engine.search(query, { limit: limit * 2 });

  const hits: SearchHit[] = results.map((res) => {
    const lowerTitle = res.item.title.toLowerCase();
    let adjustedScore = res.score ?? 1;

    if (lowerTitle === lowerQuery) {
      adjustedScore -= 0.5;
    } else if (lowerTitle.startsWith(lowerQuery)) {
      adjustedScore -= 0.3;
    } else if (lowerTitle.includes(lowerQuery)) {
      adjustedScore -= 0.15;
    }

    // Prefer top-level blog posts slightly over sub-sections at equal relevance
    if (res.item.id.startsWith('blog:')) {
      adjustedScore -= 0.05;
    }

    const titleMatch = res.matches?.find((m) => m.key === 'title');
    const { snippet, snippetMatches } = buildSnippet(res.item, res.matches);

    return {
      doc: res.item,
      score: adjustedScore,
      titleMatches: titleMatch ? [...titleMatch.indices] : [],
      snippet,
      snippetMatches,
    };
  });

  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit);
}
