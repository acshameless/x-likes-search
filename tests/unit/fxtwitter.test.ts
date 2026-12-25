import { describe, expect, it } from 'vitest';
import {
  fetchTweetViaFxTwitter,
  parseXStatusUrl,
  type FetchLike,
} from '@/adapters/fxtwitter/client';
import { XLikesDatabase } from '@/database/schema';
import { KnowledgeRepository } from '@/database/repositories';
import { SyncService } from '@/core/sync/syncService';
import { computeContentHash } from '@/utils/hash';

function mockJsonFetch(payload: unknown, status = 200): FetchLike {
  return (async () =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })) as unknown as FetchLike;
}

describe('FxTwitter adapter & SyncService hydration', () => {
  it('parses x.com, twitter.com, and fxtwitter.com status URLs', () => {
    expect(parseXStatusUrl('https://x.com/karpathy/status/1899999999')).toEqual({
      username: 'karpathy',
      tweetId: '1899999999',
    });
    expect(
      parseXStatusUrl('https://mobile.twitter.com/biotech/status/123456?s=20')
    ).toEqual({
      username: 'biotech',
      tweetId: '123456',
    });
    expect(parseXStatusUrl('https://example.com/not-x')).toBeNull();
  });

  it('normalizes standard tweets with media and quoted tweet', async () => {
    const fetcher = mockJsonFetch({
      code: 200,
      message: 'OK',
      tweet: {
        id: '10001',
        text: 'Local-first AI knowledge base is awesome https://example.com',
        created_timestamp: 1766678400,
        lang: 'en',
        author: {
          id: 'u_99',
          name: 'Alice Dev',
          screen_name: 'alicedev',
          avatar_url: 'https://pbs.twimg.com/avatar.jpg',
        },
        media: {
          photos: [{ url: 'https://pbs.twimg.com/media/1.jpg' }],
        },
        quote: {
          text: 'Original quoted insight',
          author: { screen_name: 'bob' },
        },
      },
    });

    const res = await fetchTweetViaFxTwitter('10001', 'alicedev', fetcher);
    expect(res.ok).toBe(true);
    expect(res.isArticle).toBe(false);
    expect(res.post?.author.username).toBe('alicedev');
    expect(res.post?.text).toContain('Quoting @bob: Original quoted insight');
    expect(res.post?.media).toHaveLength(1);
    expect(res.post?.createdAt).toBe(new Date(1766678400 * 1000).toISOString());
  });

  it('extracts X Article title, blocks, and cover image and auto-tags #X-Article', async () => {
    const testDb = new XLikesDatabase(`FxArticle_${Date.now()}`);
    const repository = new KnowledgeRepository(testDb);
    const sync = new SyncService(repository);

    const articleFetcher = mockJsonFetch({
      code: 200,
      message: 'OK',
      tweet: {
        id: '20002',
        text: 'Read my new X Article',
        created_timestamp: 1766678400,
        author: {
          id: 'u_art',
          name: 'Dr. Biotech',
          screen_name: 'biotech_md',
        },
        article: {
          title: 'Deep Dive into Dual GLP-1/GIP Agonists',
          cover_media: {
            media_info: {
              original_img_url: 'https://pbs.twimg.com/article-cover.jpg',
            },
          },
          content: {
            blocks: [
              { text: 'Paragraph 1: Clinical efficacy comparison.' },
              { text: 'Paragraph 2: Safety and tolerability profile.' },
            ],
          },
        },
      },
    });

    const res = await sync.importFromUrl(
      'https://x.com/biotech_md/status/20002',
      articleFetcher
    );
    expect(res.added).toBe(1);
    expect(res.isArticle).toBe(true);

    const saved = await repository.getEnrichedPost('20002');
    expect(saved?.post.text).toContain('# Deep Dive into Dual GLP-1/GIP Agonists');
    expect(saved?.post.text).toContain('Paragraph 2: Safety and tolerability profile.');
    expect(saved?.tags.map((t) => t.name)).toContain('X-Article');
  });

  it('hydrates Archive posts missing author/date while preserving notes and handling 404 gracefully', async () => {
    const testDb = new XLikesDatabase(`FxHydrate_${Date.now()}`);
    const repository = new KnowledgeRepository(testDb);
    const sync = new SyncService(repository);

    await repository.upsertPostsAndLikes([
      {
        post: {
          id: '30001',
          text: 'Short archive text',
          author: { id: 'unknown', username: 'unknown', name: 'Unknown Author' },
          media: [],
          urls: [],
          contentHash: computeContentHash('30001'),
          isBookmarked: true,
        },
        likedAt: null,
        source: 'archive',
      },
      {
        post: {
          id: '30002',
          text: 'Deleted tweet text',
          author: { id: 'unknown', username: 'unknown', name: 'Unknown Author' },
          media: [],
          urls: [],
          contentHash: computeContentHash('30002'),
          isBookmarked: false,
        },
        likedAt: null,
        source: 'archive',
      },
    ]);
    await repository.saveNote('30001', 'My precious note');

    expect(await sync.countPostsNeedingHydration()).toBe(2);

    const mixedFetcher: FetchLike = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('30001')) {
        return new Response(
          JSON.stringify({
            code: 200,
            message: 'OK',
            tweet: {
              id: '30001',
              text: 'Full hydrated tweet text with details',
              created_timestamp: 1766678400,
              author: { id: 'u1', name: 'Real Author', screen_name: 'realauthor' },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ code: 404, message: 'NOT_FOUND' }), {
        status: 404,
      });
    }) as unknown as FetchLike;

    const result = await sync.hydrateMissingMetadata({
      delayMs: 0,
      fetchImpl: mixedFetcher,
    });

    expect(result.hydrated).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.remaining).toBe(0);

    const hydrated = await repository.getEnrichedPost('30001');
    expect(hydrated?.post.author.username).toBe('realauthor');
    expect(hydrated?.post.createdAt).toBeTruthy();
    expect(hydrated?.post.isBookmarked).toBe(true);
    expect(hydrated?.note?.content).toBe('My precious note');
  });
});
