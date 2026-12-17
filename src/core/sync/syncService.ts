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
import type { Post, SyncJob } from '@/types/models';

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

  async ingestWebCapturedPosts(posts: Post[]): Promise<ImportResult> {
    const job = await this.repository.createSyncJob('web_capture', 'capture');
    try {
      const res = await this.repository.upsertPostsAndLikes(
        posts.map((post) => ({
          post,
          likedAt: null,
          source: 'web_capture' as const,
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
}

export const syncService = new SyncService();
