import { db, type XLikesDatabase } from '@/database/schema';
import type {
  AIExtraction,
  AuthorRecord,
  CollectionKind,
  EmbeddingRecord,
  EnrichedPost,
  LikeRecord,
  LikeSource,
  Post,
  PostNote,
  PostTag,
  SearchHistoryItem,
  SyncJob,
  Tag,
  WatchlistSource,
} from '@/types/models';
import { generateId } from '@/utils/hash';

const TAG_PALETTE = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#84cc16',
];

export interface UpsertBatchResult {
  added: number;
  updated: number;
}

export class KnowledgeRepository {
  constructor(private readonly database: XLikesDatabase = db) {}

  async upsertPostsAndLikes(
    items: Array<{
      post: Post;
      likedAt?: string | null;
      source: LikeSource;
      collection?: CollectionKind;
    }>
  ): Promise<UpsertBatchResult> {
    const now = new Date().toISOString();
    let added = 0;
    let updated = 0;

    await this.database.transaction(
      'rw',
      [this.database.posts, this.database.likes, this.database.authors],
      async () => {
        for (const item of items) {
          const incomingCollections = new Set<CollectionKind>(
            item.post.collections ?? []
          );
          if (item.collection) incomingCollections.add(item.collection);
          if (incomingCollections.size === 0) incomingCollections.add('like');

          const existingPost = await this.database.posts.get(item.post.id);
          if (!existingPost) {
            await this.database.posts.put({
              ...item.post,
              collections: Array.from(incomingCollections),
            });
            added++;
          } else {
            const mergedCollections = Array.from(
              new Set<CollectionKind>([
                ...(existingPost.collections ?? ['like']),
                ...incomingCollections,
              ])
            );
            // Merge carefully: never lose existing bookmark, AI extraction, quote, thread, or richer metadata
            const mergedPost: Post = {
              ...existingPost,
              ...item.post,
              text:
                item.post.text.length >= existingPost.text.length
                  ? item.post.text
                  : existingPost.text,
              author: {
                id:
                  item.post.author.id && item.post.author.id !== 'unknown'
                    ? item.post.author.id
                    : existingPost.author.id,
                username:
                  item.post.author.username &&
                  item.post.author.username !== 'unknown'
                    ? item.post.author.username
                    : existingPost.author.username,
                name:
                  item.post.author.name && item.post.author.name !== 'Unknown'
                    ? item.post.author.name
                    : existingPost.author.name,
                avatarUrl:
                  item.post.author.avatarUrl ?? existingPost.author.avatarUrl,
              },
              createdAt: item.post.createdAt ?? existingPost.createdAt,
              media:
                item.post.media.length > 0
                  ? item.post.media
                  : existingPost.media,
              urls:
                item.post.urls.length > 0 ? item.post.urls : existingPost.urls,
              quote: item.post.quote ?? existingPost.quote,
              threadPosts:
                (item.post.threadPosts?.length ?? 0) >=
                (existingPost.threadPosts?.length ?? 0)
                  ? item.post.threadPosts ?? existingPost.threadPosts
                  : existingPost.threadPosts,
              isArticle: item.post.isArticle ?? existingPost.isArticle,
              articleTitle: item.post.articleTitle ?? existingPost.articleTitle,
              collections: mergedCollections,
              isBookmarked: existingPost.isBookmarked,
              aiExtraction: existingPost.aiExtraction ?? item.post.aiExtraction,
            };
            await this.database.posts.put(mergedPost);
            updated++;
          }

          if (item.post.author.username && item.post.author.username !== 'unknown') {
            const authorRecord: AuthorRecord = {
              id: item.post.author.id,
              username: item.post.author.username,
              name: item.post.author.name,
              avatarUrl: item.post.author.avatarUrl,
              updatedAt: now,
            };
            await this.database.authors.put(authorRecord);
          }

          const existingLike = await this.database.likes
            .where('postId')
            .equals(item.post.id)
            .first();

          if (!existingLike) {
            const likeRecord: LikeRecord = {
              id: generateId('like'),
              postId: item.post.id,
              likedAt: item.likedAt ?? null,
              firstSeenAt: now,
              lastSeenAt: now,
              source: item.source,
              status: 'active',
            };
            await this.database.likes.put(likeRecord);
          } else {
            await this.database.likes.update(existingLike.id, {
              likedAt: item.likedAt ?? existingLike.likedAt,
              lastSeenAt: now,
              status: 'active',
            });
          }
        }
      }
    );

    return { added, updated };
  }

  /**
   * Only called after a COMPLETE, uninterrupted full scan of a source's likes.
   * Never deletes posts or notes; only marks missing likes as inactive.
   */
  async markMissingLikesInactive(
    seenPostIds: Set<string>,
    source: LikeSource
  ): Promise<number> {
    let inactiveCount = 0;
    const allActive = await this.database.likes
      .where('status')
      .equals('active')
      .toArray();

    await this.database.transaction('rw', this.database.likes, async () => {
      for (const like of allActive) {
        if (like.source === source && !seenPostIds.has(like.postId)) {
          await this.database.likes.update(like.id, { status: 'inactive' });
          inactiveCount++;
        }
      }
    });

    return inactiveCount;
  }

  async hasActiveLike(postId: string): Promise<boolean> {
    const like = await this.database.likes.where('postId').equals(postId).first();
    return Boolean(like && like.status === 'active');
  }

  async getAllEnrichedPosts(): Promise<EnrichedPost[]> {
    const [posts, likes, tags, postTags, notes] = await Promise.all([
      this.database.posts.toArray(),
      this.database.likes.toArray(),
      this.database.tags.toArray(),
      this.database.postTags.toArray(),
      this.database.notes.toArray(),
    ]);

    const likeByPost = new Map(likes.map((l) => [l.postId, l]));
    const tagById = new Map(tags.map((t) => [t.id, t]));
    const noteByPost = new Map(notes.map((n) => [n.postId, n]));
    const tagsByPost = new Map<string, Tag[]>();

    for (const pt of postTags) {
      const tag = tagById.get(pt.tagId);
      if (!tag) continue;
      const list = tagsByPost.get(pt.postId) ?? [];
      list.push(tag);
      tagsByPost.set(pt.postId, list);
    }

    return posts.map((post) => ({
      post,
      like: likeByPost.get(post.id),
      tags: tagsByPost.get(post.id) ?? [],
      note: noteByPost.get(post.id),
    }));
  }

  async getEnrichedPost(postId: string): Promise<EnrichedPost | null> {
    const post = await this.database.posts.get(postId);
    if (!post) return null;

    const [like, postTags, note] = await Promise.all([
      this.database.likes.where('postId').equals(postId).first(),
      this.database.postTags.where('postId').equals(postId).toArray(),
      this.database.notes.where('postId').equals(postId).first(),
    ]);

    const tagIds = postTags.map((pt) => pt.tagId);
    const tags = tagIds.length
      ? ((await this.database.tags.bulkGet(tagIds)).filter(Boolean) as Tag[])
      : [];

    return { post, like, tags, note };
  }

  async toggleBookmark(postId: string): Promise<boolean> {
    const post = await this.database.posts.get(postId);
    if (!post) return false;
    const next = !post.isBookmarked;
    await this.database.posts.update(postId, { isBookmarked: next });
    return next;
  }

  async saveAIExtraction(postId: string, extraction: AIExtraction): Promise<void> {
    await this.database.posts.update(postId, { aiExtraction: extraction });
    for (const topic of extraction.topics) {
      const tag = await this.ensureTag(topic, true);
      await this.attachTag(postId, tag.id);
    }
  }

  async ensureTag(name: string, isAuto = false, color?: string): Promise<Tag> {
    const trimmed = name.trim();
    const existing = await this.database.tags.where('name').equals(trimmed).first();
    if (existing) return existing;

    const count = await this.database.tags.count();
    const tag: Tag = {
      id: generateId('tag'),
      name: trimmed,
      color: color ?? TAG_PALETTE[count % TAG_PALETTE.length],
      isAuto,
      createdAt: new Date().toISOString(),
    };
    await this.database.tags.put(tag);
    return tag;
  }

  async attachTag(postId: string, tagId: string): Promise<void> {
    const id = `${postId}:${tagId}`;
    await this.database.postTags.put({ id, postId, tagId });
  }

  async detachTag(postId: string, tagId: string): Promise<void> {
    await this.database.postTags.delete(`${postId}:${tagId}`);
  }

  async deleteTag(tagId: string): Promise<void> {
    await this.database.transaction(
      'rw',
      [this.database.tags, this.database.postTags],
      async () => {
        await this.database.postTags.where('tagId').equals(tagId).delete();
        await this.database.tags.delete(tagId);
      }
    );
  }

  async getAllTagsWithCounts(): Promise<Array<Tag & { count: number }>> {
    const [tags, postTags] = await Promise.all([
      this.database.tags.toArray(),
      this.database.postTags.toArray(),
    ]);
    const counts = new Map<string, number>();
    for (const pt of postTags) {
      counts.set(pt.tagId, (counts.get(pt.tagId) ?? 0) + 1);
    }
    return tags
      .map((t) => ({ ...t, count: counts.get(t.id) ?? 0 }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  async saveNote(postId: string, content: string): Promise<PostNote | null> {
    const trimmed = content.trim();
    const existing = await this.database.notes.where('postId').equals(postId).first();
    if (!trimmed) {
      if (existing) await this.database.notes.delete(existing.id);
      return null;
    }
    const note: PostNote = {
      id: existing?.id ?? generateId('note'),
      postId,
      content: trimmed,
      updatedAt: new Date().toISOString(),
    };
    await this.database.notes.put(note);
    return note;
  }

  async saveEmbedding(record: EmbeddingRecord): Promise<void> {
    await this.database.embeddings.put(record);
  }

  async getAllEmbeddings(): Promise<EmbeddingRecord[]> {
    return this.database.embeddings.toArray();
  }

  async createSyncJob(
    source: LikeSource,
    mode: SyncJob['mode']
  ): Promise<SyncJob> {
    const job: SyncJob = {
      id: generateId('sync'),
      source,
      mode,
      status: 'running',
      startedAt: new Date().toISOString(),
      addedCount: 0,
      updatedCount: 0,
      inactiveCount: 0,
    };
    await this.database.syncJobs.put(job);
    return job;
  }

  async finishSyncJob(
    id: string,
    update: Partial<Pick<SyncJob, 'status' | 'addedCount' | 'updatedCount' | 'inactiveCount' | 'error'>>
  ): Promise<void> {
    await this.database.syncJobs.update(id, {
      ...update,
      finishedAt: new Date().toISOString(),
    });
  }

  async getRecentSyncJobs(limit = 20): Promise<SyncJob[]> {
    return this.database.syncJobs.orderBy('startedAt').reverse().limit(limit).toArray();
  }

  async addSearchHistory(query: string, resultCount: number): Promise<void> {
    const trimmed = query.trim();
    if (!trimmed) return;
    const item: SearchHistoryItem = {
      id: generateId('sh'),
      query: trimmed,
      timestamp: new Date().toISOString(),
      resultCount,
    };
    await this.database.searchHistory.put(item);
  }

  async getStats() {
    const [posts, likes, authors, tags, notes, embeddings, bookmarked] =
      await Promise.all([
        this.database.posts.count(),
        this.database.likes.where('status').equals('active').count(),
        this.database.authors.count(),
        this.database.tags.count(),
        this.database.notes.count(),
        this.database.embeddings.count(),
        this.database.posts.filter((p) => p.isBookmarked).count(),
      ]);

    return { posts, activeLikes: likes, authors, tags, notes, embeddings, bookmarked };
  }

  async getAllAuthors(): Promise<AuthorRecord[]> {
    return this.database.authors.orderBy('username').toArray();
  }

  async listWatchlists(): Promise<WatchlistSource[]> {
    return this.database.watchlists.orderBy('createdAt').reverse().toArray();
  }

  async saveWatchlist(input: {
    name: string;
    kind: 'profile' | 'list';
    target: string;
    tagName: string;
  }): Promise<WatchlistSource> {
    const item: WatchlistSource = {
      id: generateId('wl'),
      name: input.name.trim(),
      kind: input.kind,
      target: input.target.trim().replace(/^@/, ''),
      tagName: input.tagName.trim() || input.name.trim(),
      createdAt: new Date().toISOString(),
    };
    await this.database.watchlists.put(item);
    return item;
  }

  async markWatchlistSynced(id: string): Promise<void> {
    await this.database.watchlists.update(id, {
      lastSyncedAt: new Date().toISOString(),
    });
  }

  async deleteWatchlist(id: string): Promise<void> {
    await this.database.watchlists.delete(id);
  }

  async clearAll(): Promise<void> {
    await this.database.transaction(
      'rw',
      [
        this.database.posts,
        this.database.likes,
        this.database.authors,
        this.database.tags,
        this.database.postTags,
        this.database.notes,
        this.database.embeddings,
        this.database.syncJobs,
        this.database.searchHistory,
      ],
      async () => {
        await Promise.all([
          this.database.posts.clear(),
          this.database.likes.clear(),
          this.database.authors.clear(),
          this.database.tags.clear(),
          this.database.postTags.clear(),
          this.database.notes.clear(),
          this.database.embeddings.clear(),
          this.database.syncJobs.clear(),
          this.database.searchHistory.clear(),
        ]);
      }
    );
  }
}

export const repo = new KnowledgeRepository();
