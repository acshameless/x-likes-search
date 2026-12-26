import {
  fetchThreadViaFxTwitter,
  fetchTweetViaFxTwitter,
  parseXStatusUrl,
  type FetchLike,
} from '@/adapters/fxtwitter/client';
import {
  fetchCurrentXUser,
  fetchLikedTweetsPage,
  type XApiPageResult,
} from '@/adapters/x-api/client';
import { parseXArchiveFile } from '@/adapters/x-archive/parser';
import {
  connectXOAuth,
  disconnectXOAuth,
  getStoredTokens,
  getValidAccessToken,
  saveTokens,
} from '@/core/auth/oauth';
import { getSettings } from '@/core/settings/settingsService';
import { KnowledgeRepository, repo } from '@/database/repositories';
import type { CollectionKind, Post, SyncJob } from '@/types/models';

export interface SyncResult {
  jobId: string;
  added: number;
  updated: number;
  inactive: number;
  pagesFetched: number;
  completedFullScan: boolean;
}

export interface ImportResult {
  jobId: string;
  added: number;
  updated: number;
  skipped: number;
  sourceFile?: string;
  isArticle?: boolean;
  postId?: string;
}

export interface HydrationResult {
  hydrated: number;
  failed: number;
  remaining: number;
}

export interface SyncStatus {
  connected: boolean;
  username?: string;
  lastJob?: SyncJob;
}

export type PageFetcher = (
  userId: string,
  accessToken: string,
  paginationToken?: string
) => Promise<XApiPageResult>;

export class SyncService {
  constructor(
    private readonly repository: KnowledgeRepository = repo,
    private readonly pageFetcher: PageFetcher = fetchLikedTweetsPage
  ) {}

  async connect(): Promise<{ userId: string; username: string }> {
    const settings = await getSettings();
    const tokens = await connectXOAuth(
      settings.xApi.clientId,
      settings.xApi.redirectUri
    );
    const user = await fetchCurrentXUser(tokens.accessToken);
    await saveTokens({
      ...tokens,
      userId: user.id,
      username: user.username,
    });
    return { userId: user.id, username: user.username };
  }

  async disconnect(): Promise<void> {
    const settings = await getSettings();
    await disconnectXOAuth(settings.xApi.clientId);
  }

  async getStatus(): Promise<SyncStatus> {
    const [tokens, jobs] = await Promise.all([
      getStoredTokens(),
      this.repository.getRecentSyncJobs(1),
    ]);
    return {
      connected: Boolean(tokens?.accessToken),
      username: tokens?.username,
      lastJob: jobs[0],
    };
  }

  /**
   * Incremental sync: fetches newest liked tweets and stops as soon as
   * it encounters posts already synced as active.
   */
  async syncLatest(maxPages = 10): Promise<SyncResult> {
    return this.runXApiSync('incremental', maxPages);
  }

  /**
   * Full reconciliation scan: fetches all accessible pages.
   * Only marks missing x_api likes as `inactive` if the entire scan completes
   * without interruption, errors, or hitting maxPages early.
   */
  async syncAll(maxPages = 50): Promise<SyncResult> {
    return this.runXApiSync('full', maxPages);
  }

  async runXApiSyncWithCredentials(
    mode: 'incremental' | 'full',
    userId: string,
    accessToken: string,
    maxPages = 20
  ): Promise<SyncResult> {
    const job = await this.repository.createSyncJob('x_api', mode);
    let totalAdded = 0;
    let totalUpdated = 0;
    let inactiveCount = 0;
    let pagesFetched = 0;
    let nextToken: string | undefined;
    let reachedEndNaturally = false;
    const seenIds = new Set<string>();

    try {
      while (pagesFetched < maxPages) {
        const page = await this.pageFetcher(userId, accessToken, nextToken);
        pagesFetched++;

        let encounteredExisting = false;
        const batch: Array<{ post: Post; likedAt: null; source: 'x_api' }> = [];

        for (const post of page.posts) {
          seenIds.add(post.id);
          if (mode === 'incremental') {
            const exists = await this.repository.hasActiveLike(post.id);
            if (exists) {
              encounteredExisting = true;
            }
          }
          batch.push({ post, likedAt: null, source: 'x_api' });
        }

        if (batch.length > 0) {
          const res = await this.repository.upsertPostsAndLikes(batch);
          totalAdded += res.added;
          totalUpdated += res.updated;
        }

        if (mode === 'incremental' && encounteredExisting) {
          break;
        }

        if (!page.nextToken) {
          reachedEndNaturally = true;
          break;
        }
        nextToken = page.nextToken;
      }

      // Safety rule: ONLY mark likes inactive after an uninterrupted full scan that reached the natural end.
      if (mode === 'full' && reachedEndNaturally) {
        inactiveCount = await this.repository.markMissingLikesInactive(
          seenIds,
          'x_api'
        );
      }

      await this.repository.finishSyncJob(job.id, {
        status: 'completed',
        addedCount: totalAdded,
        updatedCount: totalUpdated,
        inactiveCount,
      });

      return {
        jobId: job.id,
        added: totalAdded,
        updated: totalUpdated,
        inactive: inactiveCount,
        pagesFetched,
        completedFullScan: mode === 'full' && reachedEndNaturally,
      };
    } catch (err) {
      await this.repository.finishSyncJob(job.id, {
        status: 'failed',
        addedCount: totalAdded,
        updatedCount: totalUpdated,
        inactiveCount: 0,
        error: (err as Error).message,
      });
      throw err;
    }
  }

  private async runXApiSync(
    mode: 'incremental' | 'full',
    maxPages: number
  ): Promise<SyncResult> {
    const settings = await getSettings();
    const tokens = await getValidAccessToken(settings.xApi.clientId);
    let userId = tokens.userId;
    if (!userId) {
      const user = await fetchCurrentXUser(tokens.accessToken);
      userId = user.id;
      await saveTokens({ ...tokens, userId: user.id, username: user.username });
    }
    return this.runXApiSyncWithCredentials(
      mode,
      userId,
      tokens.accessToken,
      maxPages
    );
  }

  async importArchive(file: File): Promise<ImportResult> {
    const job = await this.repository.createSyncJob('archive', 'import');
    try {
      const parsed = await parseXArchiveFile(file, file.name);
      const res = await this.repository.upsertPostsAndLikes(
        parsed.posts.map((post) => ({
          post,
          likedAt: null,
          source: 'archive' as const,
        }))
      );

      await this.repository.finishSyncJob(job.id, {
        status: 'completed',
        addedCount: res.added,
        updatedCount: res.updated,
      });

      return {
        jobId: job.id,
        added: res.added,
        updated: res.updated,
        skipped: parsed.skipped,
        sourceFile: parsed.sourceFile,
      };
    } catch (err) {
      await this.repository.finishSyncJob(job.id, {
        status: 'failed',
        error: (err as Error).message,
      });
      throw err;
    }
  }

  async ingestWebCapturedPosts(
    posts: Post[],
    options: { collection?: CollectionKind; autoTag?: string } = {}
  ): Promise<ImportResult> {
    const job = await this.repository.createSyncJob('web_capture', 'capture');
    try {
      const res = await this.repository.upsertPostsAndLikes(
        posts.map((post) => ({
          post,
          likedAt: null,
          source: 'web_capture' as const,
          collection: options.collection ?? 'like',
        }))
      );

      if (options.autoTag?.trim()) {
        const tag = await this.repository.ensureTag(options.autoTag.trim(), false);
        for (const p of posts) {
          await this.repository.attachTag(p.id, tag.id);
        }
      }

      await this.repository.finishSyncJob(job.id, {
        status: 'completed',
        addedCount: res.added,
        updatedCount: res.updated,
      });

      return {
        jobId: job.id,
        added: res.added,
        updated: res.updated,
        skipped: 0,
      };
    } catch (err) {
      await this.repository.finishSyncJob(job.id, {
        status: 'failed',
        error: (err as Error).message,
      });
      throw err;
    }
  }

  /**
   * Reconstructs a full multi-tweet Thread via FxTwitter upward self-reply traversal.
   */
  async reconstructThread(
    postId: string,
    fetchImpl: FetchLike = fetch
  ): Promise<{ partsCount: number; postId: string }> {
    const existing = await this.repository.getEnrichedPost(postId);
    const username = existing?.post.author.username ?? 'i';
    const thread = await fetchThreadViaFxTwitter(postId, username, fetchImpl);
    if (!thread.ok || !thread.post) {
      throw new Error(thread.error ?? '未能还原该 Thread');
    }

    await this.repository.upsertPostsAndLikes([
      {
        post: thread.post,
        likedAt: existing?.like?.likedAt ?? null,
        source: existing?.like?.source ?? 'web_capture',
        collection: existing?.post.collections?.[0] ?? 'like',
      },
    ]);

    if (thread.parts.length > 1) {
      const tag = await this.repository.ensureTag('Thread', true, '#06b6d4');
      await this.repository.attachTag(thread.post.id, tag.id);
    }

    return { partsCount: thread.parts.length, postId: thread.post.id };
  }

  /**
   * Captures a single public X post or X Article by URL via FxTwitter API (free, no API key).
   */
  async importFromUrl(
    url: string,
    fetchImpl: FetchLike = fetch
  ): Promise<ImportResult> {
    const parsed = parseXStatusUrl(url);
    if (!parsed) {
      throw new Error(
        '请输入有效的 X 帖子链接，例如 https://x.com/username/status/123456789'
      );
    }

    const job = await this.repository.createSyncJob('web_capture', 'capture');
    try {
      const fetched = await fetchTweetViaFxTwitter(
        parsed.tweetId,
        parsed.username,
        fetchImpl
      );
      if (!fetched.ok || !fetched.post) {
        throw new Error(fetched.error ?? 'FxTwitter 抓取失败');
      }

      const res = await this.repository.upsertPostsAndLikes([
        {
          post: fetched.post,
          likedAt: null,
          source: 'web_capture',
        },
      ]);

      if (fetched.isArticle) {
        const tag = await this.repository.ensureTag('X-Article', true, '#8b5cf6');
        await this.repository.attachTag(fetched.post.id, tag.id);
      }

      await this.repository.finishSyncJob(job.id, {
        status: 'completed',
        addedCount: res.added,
        updatedCount: res.updated,
      });

      return {
        jobId: job.id,
        added: res.added,
        updated: res.updated,
        skipped: 0,
        isArticle: fetched.isArticle,
        postId: fetched.post.id,
      };
    } catch (err) {
      await this.repository.finishSyncJob(job.id, {
        status: 'failed',
        error: (err as Error).message,
      });
      throw err;
    }
  }

  async countPostsNeedingHydration(): Promise<number> {
    const all = await this.repository.getAllEnrichedPosts();
    return all.filter(
      (i) => i.post.author.username === 'unknown' || !i.post.createdAt
    ).length;
  }

  /**
   * Politely hydrates historical Archive posts missing author/timestamp/media
   * using the free FxTwitter API with built-in throttling.
   */
  async hydrateMissingMetadata(options: {
    limit?: number;
    delayMs?: number;
    fetchImpl?: FetchLike;
    onProgress?: (done: number, total: number) => void;
  } = {}): Promise<HydrationResult> {
    const limit = options.limit ?? 30;
    const delayMs = options.delayMs ?? 300;
    const fetchImpl = options.fetchImpl ?? fetch;

    const all = await this.repository.getAllEnrichedPosts();
    const candidates = all.filter(
      (i) => i.post.author.username === 'unknown' || !i.post.createdAt
    );
    const batch = candidates.slice(0, limit);

    let hydrated = 0;
    let failed = 0;

    for (let i = 0; i < batch.length; i++) {
      const item = batch[i];
      const fetched = await fetchTweetViaFxTwitter(
        item.post.id,
        item.post.author.username,
        fetchImpl
      );

      if (fetched.ok && fetched.post) {
        await this.repository.upsertPostsAndLikes([
          {
            post: fetched.post,
            likedAt: item.like?.likedAt ?? null,
            source: item.like?.source ?? 'archive',
          },
        ]);
        if (fetched.isArticle) {
          const tag = await this.repository.ensureTag('X-Article', true, '#8b5cf6');
          await this.repository.attachTag(fetched.post.id, tag.id);
        }
        hydrated++;
      } else {
        failed++;
      }

      options.onProgress?.(i + 1, batch.length);

      if (delayMs > 0 && i < batch.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    return {
      hydrated,
      failed,
      remaining: Math.max(0, candidates.length - batch.length),
    };
  }

  /**
   * Pushes local IndexedDB posts, tags, notes, quotes, and threads to the user's
   * Cloudflare D1 Cloud Worker (https://xlikes.shameless.top/api/sync/push).
   */
  async pushAllToCloud(fetchImpl: FetchLike = fetch): Promise<{
    added: number;
    updated: number;
    total: number;
  }> {
    const settings = await getSettings();
    const baseUrl = (
      settings.integrations?.cloudSyncUrl || 'https://xlikes.shameless.top'
    ).replace(/\/+$/, '');
    const token = settings.integrations?.cloudSyncToken?.trim() ?? '';

    const all = await this.repository.getAllEnrichedPosts();
    if (all.length === 0) {
      return { added: 0, updated: 0, total: 0 };
    }

    let totalAdded = 0;
    let totalUpdated = 0;
    const chunkSize = 50;

    for (let i = 0; i < all.length; i += chunkSize) {
      const chunk = all.slice(i, i + chunkSize).map((item) => ({
        id: item.post.id,
        text: item.post.text,
        author: item.post.author,
        createdAt: item.post.createdAt ?? null,
        likedAt: item.like?.likedAt ?? null,
        source: item.like?.source ?? 'web_capture',
        status: item.like?.status ?? 'active',
        isBookmarked: item.post.isBookmarked,
        isArticle: Boolean(item.post.isArticle),
        articleTitle: item.post.articleTitle ?? null,
        collections: item.post.collections ?? ['like'],
        media: item.post.media,
        urls: item.post.urls,
        quote: item.post.quote ?? null,
        threadPosts: item.post.threadPosts ?? null,
        tags: item.tags.map((t) => t.name),
        note: item.note?.content ?? null,
        aiSummary: item.post.aiExtraction?.summary ?? null,
        contentHash: item.post.contentHash,
      }));

      const res = await fetchImpl(`${baseUrl}/api/sync/push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ posts: chunk }),
      });

      if (res.status === 401) {
        throw new Error('云端同步 Token 无效，请在「更多 → 设置」填写正确的 Cloud Sync Token。');
      }
      if (!res.ok) {
        throw new Error(`云端同步失败 (HTTP ${res.status})`);
      }

      const data = (await res.json()) as { added?: number; updated?: number };
      totalAdded += data.added ?? 0;
      totalUpdated += data.updated ?? 0;
    }

    return { added: totalAdded, updated: totalUpdated, total: all.length };
  }
}

export const syncService = new SyncService();
