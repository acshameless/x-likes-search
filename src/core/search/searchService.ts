import MiniSearch from 'minisearch';
import { KnowledgeRepository, repo } from '@/database/repositories';
import {
  evaluateBooleanExpr,
  matchesFilters,
  parseSearchQuery,
  type ParsedFilters,
} from '@/core/search/queryParser';
import { tokenizeBilingual } from '@/core/search/tokenizer';
import { computeLocalEmbedding, cosineSimilarity } from '@/core/search/vector';
import type { EnrichedPost, SearchOptions, SearchResult } from '@/types/models';

interface IndexedDoc {
  id: string;
  text: string;
  authorUsername: string;
  authorName: string;
  tagsText: string;
  noteText: string;
  summaryText: string;
}

export function buildSearchableText(item: EnrichedPost): string {
  return [
    item.post.articleTitle ?? '',
    item.post.text,
    item.post.author.username,
    item.post.author.name,
    item.post.quote?.text ?? '',
    item.post.quote?.authorUsername ?? '',
    item.post.threadPosts?.map((p) => p.text).join('\n') ?? '',
    item.tags.map((t) => t.name).join(' '),
    item.note?.content ?? '',
    item.post.aiExtraction?.summary ?? '',
    item.post.aiExtraction?.entities.join(' ') ?? '',
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
}

export function executeInMemorySearch(
  items: EnrichedPost[],
  rawQuery: string,
  options: SearchOptions = {},
  embeddingsByPostId?: Map<string, number[]>,
  queryVector?: number[]
): SearchResult[] {
  const parsed = parseSearchQuery(rawQuery);
  const mode = options.mode ?? 'fulltext';

  // Merge inline query filters with explicit UI options
  const mergedFilters: ParsedFilters = {
    author: options.author?.replace(/^@/, '').toLowerCase() || parsed.filters.author,
    after: options.startDate || parsed.filters.after,
    before: options.endDate || parsed.filters.before,
    likedAfter: options.likedStartDate || parsed.filters.likedAfter,
    likedBefore: options.likedEndDate || parsed.filters.likedBefore,
    tags: Array.from(
      new Set([
        ...parsed.filters.tags,
        ...(options.tags ?? []).map((t) => t.toLowerCase()),
      ])
    ),
    hasImages:
      options.mediaType === 'photo' || options.mediaType === 'gif'
        ? true
        : parsed.filters.hasImages,
    hasVideo:
      options.mediaType === 'video' ? true : parsed.filters.hasVideo,
    hasLinks: parsed.filters.hasLinks,
    hasNotes: parsed.filters.hasNotes,
    status:
      options.status && options.status !== 'all'
        ? options.status
        : parsed.filters.status,
  };

  // Step 1: Filter by structured criteria & bookmarked/mediaType options
  const candidates = items.filter((item) => {
    if (options.bookmarkedOnly && !item.post.isBookmarked) return false;
    if (options.mediaType === 'none' && item.post.media.length > 0) return false;
    if (options.mediaType === 'any' && item.post.media.length === 0) return false;
    return matchesFilters(item, mergedFilters);
  });

  // If no free-text / boolean expression, return filtered posts sorted by time
  if (!parsed.expr && parsed.positiveTerms.length === 0) {
    const results: SearchResult[] = candidates.map((item) => ({
      ...item,
      score: 1,
      matchedTerms: [],
      matchSource: 'filter',
    }));
    return sortAndLimit(results, options.sort ?? 'created_at', options.limit);
  }

  // Step 2: Full-text BM25 scoring with MiniSearch
  const miniSearch = new MiniSearch<IndexedDoc>({
    fields: ['text', 'authorUsername', 'authorName', 'tagsText', 'noteText', 'summaryText'],
    storeFields: ['id'],
    tokenize: tokenizeBilingual,
    processTerm: (term) => term.toLowerCase(),
    searchOptions: {
      boost: { text: 3, tagsText: 2.5, noteText: 2, summaryText: 1.5, authorUsername: 1.5 },
      prefix: true,
      fuzzy: 0.15,
    },
  });

  miniSearch.addAll(
    candidates.map((item) => ({
      id: item.post.id,
      text: item.post.text,
      authorUsername: item.post.author.username,
      authorName: item.post.author.name,
      tagsText: item.tags.map((t) => t.name).join(' '),
      noteText: item.note?.content ?? '',
      summaryText: item.post.aiExtraction?.summary ?? '',
    }))
  );

  const bm25Scores = new Map<string, { score: number; terms: string[] }>();
  if (mode !== 'semantic' && parsed.positiveTerms.length > 0) {
    const hits = miniSearch.search(parsed.positiveTerms.join(' '));
    for (const hit of hits) {
      bm25Scores.set(String(hit.id), {
        score: hit.score,
        terms: hit.terms,
      });
    }
  }

  // Step 3: Semantic cosine similarity scoring
  const semanticScores = new Map<string, number>();
  if (mode === 'semantic' || mode === 'hybrid') {
    const qText = parsed.positiveTerms.join(' ') || rawQuery;
    const qVec = queryVector ?? computeLocalEmbedding(qText);
    for (const item of candidates) {
      const storedVec = embeddingsByPostId?.get(item.post.id);
      const docVec =
        storedVec && storedVec.length === qVec.length
          ? storedVec
          : computeLocalEmbedding(buildSearchableText(item));
      const sim = cosineSimilarity(qVec, docVec);
      if (sim > 0.05) {
        semanticScores.set(item.post.id, sim);
      }
    }
  }

  // Step 4: Combine & enforce strict boolean AST for fulltext mode
  const results: SearchResult[] = [];
  for (const item of candidates) {
    const haystack = buildSearchableText(item);
    const passesBool = evaluateBooleanExpr(parsed.expr, haystack);
    const bm25 = bm25Scores.get(item.post.id);
    const sem = semanticScores.get(item.post.id) ?? 0;

    if (mode === 'fulltext') {
      if (!passesBool) continue;
      results.push({
        ...item,
        score: bm25?.score ?? 1,
        matchedTerms: bm25?.terms ?? parsed.positiveTerms,
        matchSource: 'fulltext',
      });
    } else if (mode === 'semantic') {
      if (sem <= 0.08) continue;
      results.push({
        ...item,
        score: sem,
        matchedTerms: parsed.positiveTerms,
        matchSource: 'semantic',
      });
    } else {
      // Hybrid fusion: BM25 normalized + semantic cosine similarity
      if (!passesBool && sem < 0.15) continue;
      const bm25Norm = bm25 ? bm25.score / (bm25.score + 5) : passesBool ? 0.35 : 0;
      const combined = 0.6 * bm25Norm + 0.4 * sem;
      results.push({
        ...item,
        score: combined,
        matchedTerms: bm25?.terms ?? parsed.positiveTerms,
        matchSource: bm25 && sem > 0.08 ? 'hybrid' : bm25 ? 'fulltext' : 'semantic',
      });
    }
  }

  return sortAndLimit(results, options.sort ?? 'relevance', options.limit);
}

function sortAndLimit(
  results: SearchResult[],
  sort: 'relevance' | 'created_at' | 'liked_at',
  limit?: number
): SearchResult[] {
  const sorted = [...results].sort((a, b) => {
    if (sort === 'created_at') {
      return (b.post.createdAt ?? '').localeCompare(a.post.createdAt ?? '');
    }
    if (sort === 'liked_at') {
      const aTime = a.like?.likedAt ?? a.like?.firstSeenAt ?? '';
      const bTime = b.like?.likedAt ?? b.like?.firstSeenAt ?? '';
      return bTime.localeCompare(aTime);
    }
    return b.score - a.score;
  });

  return limit && limit > 0 ? sorted.slice(0, limit) : sorted;
}

export class SearchService {
  constructor(private readonly repository: KnowledgeRepository = repo) {}

  async search(
    query: string,
    options: SearchOptions = {},
    queryVector?: number[]
  ): Promise<SearchResult[]> {
    const [items, embeddings] = await Promise.all([
      this.repository.getAllEnrichedPosts(),
      options.mode && options.mode !== 'fulltext'
        ? this.repository.getAllEmbeddings()
        : Promise.resolve([]),
    ]);

    const embMap = new Map(embeddings.map((e) => [e.postId, e.vector]));
    const results = executeInMemorySearch(
      items,
      query,
      options,
      embMap,
      queryVector
    );

    if (query.trim()) {
      void this.repository.addSearchHistory(query, results.length);
    }

    return results;
  }
}

export const searchService = new SearchService();
