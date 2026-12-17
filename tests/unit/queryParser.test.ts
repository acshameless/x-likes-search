import { describe, expect, it } from 'vitest';
import {
  evaluateBooleanExpr,
  matchesFilters,
  parseSearchQuery,
} from '@/core/search/queryParser';
import type { EnrichedPost } from '@/types/models';

const sampleItem: EnrichedPost = {
  post: {
    id: '101',
    text: 'BGM0504 在 GLP-1 领域 II 期临床进展及海外 BD 潜力',
    author: { id: 'u1', username: 'biotech', name: 'Biotech Insights' },
    createdAt: '2026-11-20T09:00:00Z',
    media: [{ type: 'photo', url: 'https://example.com/1.jpg' }],
    urls: ['https://example.com/report'],
    contentHash: 'abc',
    isBookmarked: true,
  },
  like: {
    id: 'l1',
    postId: '101',
    likedAt: '2026-11-25T12:00:00Z',
    firstSeenAt: '2026-11-25T12:00:00Z',
    lastSeenAt: '2026-11-25T12:00:00Z',
    source: 'x_api',
    status: 'active',
  },
  tags: [
    { id: 't1', name: '投资', color: '#3b82f6', isAuto: false, createdAt: '2026-11-25T12:00:00Z' },
  ],
  note: {
    id: 'n1',
    postId: '101',
    content: '重点跟踪',
    updatedAt: '2026-11-25T12:00:00Z',
  },
};

describe('parseSearchQuery & boolean evaluation', () => {
  it('parses AND / OR / parentheses and exact phrases', () => {
    const parsed = parseSearchQuery('BGM0504 AND (临床 OR 宏观)');
    expect(parsed.positiveTerms).toEqual(['BGM0504', '临床', '宏观']);
    expect(
      evaluateBooleanExpr(parsed.expr, sampleItem.post.text.toLowerCase())
    ).toBe(true);

    const failParsed = parseSearchQuery('BGM0504 AND (宏观 OR 消费)');
    expect(
      evaluateBooleanExpr(failParsed.expr, sampleItem.post.text.toLowerCase())
    ).toBe(false);
  });

  it('supports negation with -term', () => {
    const parsed = parseSearchQuery('"GLP-1" -ADC');
    expect(
      evaluateBooleanExpr(parsed.expr, sampleItem.post.text.toLowerCase())
    ).toBe(true);

    const excluded = parseSearchQuery('"GLP-1" -BD');
    expect(
      evaluateBooleanExpr(excluded.expr, sampleItem.post.text.toLowerCase())
    ).toBe(false);
  });

  it('separates tweet createdAt (after/before) from likedAt (liked_after/liked_before)', () => {
    const qCreatedPass = parseSearchQuery('author:biotech after:2026-11-01 before:2026-11-21');
    expect(matchesFilters(sampleItem, qCreatedPass.filters)).toBe(true);

    // likedAt is 2026-11-25, so liked_before:2026-11-22 must fail even though createdAt is 2026-11-20
    const qLikedFail = parseSearchQuery('liked_before:2026-11-22');
    expect(matchesFilters(sampleItem, qLikedFail.filters)).toBe(false);

    const qLikedPass = parseSearchQuery('liked_after:2026-11-24 has:images has:links has:notes tag:投资');
    expect(matchesFilters(sampleItem, qLikedPass.filters)).toBe(true);
  });
});
