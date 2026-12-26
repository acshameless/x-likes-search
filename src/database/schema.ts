import Dexie, { type Table } from 'dexie';
import type {
  AuthorRecord,
  EmbeddingRecord,
  LikeRecord,
  Post,
  PostNote,
  PostTag,
  SearchHistoryItem,
  SyncJob,
  Tag,
  WatchlistSource,
} from '@/types/models';

export class XLikesDatabase extends Dexie {
  posts!: Table<Post, string>;
  likes!: Table<LikeRecord, string>;
  authors!: Table<AuthorRecord, string>;
  tags!: Table<Tag, string>;
  postTags!: Table<PostTag, string>;
  notes!: Table<PostNote, string>;
  embeddings!: Table<EmbeddingRecord, string>;
  syncJobs!: Table<SyncJob, string>;
  searchHistory!: Table<SearchHistoryItem, string>;
  watchlists!: Table<WatchlistSource, string>;

  constructor(name = 'XLikesSearchDB') {
    super(name);
    this.version(1).stores({
      posts: 'id, author.id, author.username, createdAt, isBookmarked, contentHash',
      likes: 'id, &postId, likedAt, source, status, firstSeenAt, lastSeenAt',
      authors: 'id, username, updatedAt',
      tags: 'id, &name, isAuto, createdAt',
      postTags: 'id, postId, tagId',
      notes: 'id, &postId, updatedAt',
      embeddings: 'postId, model, updatedAt',
      syncJobs: 'id, source, status, startedAt',
      searchHistory: 'id, query, timestamp',
    });
    this.version(2).stores({
      posts: 'id, author.id, author.username, createdAt, isBookmarked, contentHash',
      likes: 'id, &postId, likedAt, source, status, firstSeenAt, lastSeenAt',
      authors: 'id, username, updatedAt',
      tags: 'id, &name, isAuto, createdAt',
      postTags: 'id, postId, tagId',
      notes: 'id, &postId, updatedAt',
      embeddings: 'postId, model, updatedAt',
      syncJobs: 'id, source, status, startedAt',
      searchHistory: 'id, query, timestamp',
      watchlists: 'id, kind, target, createdAt',
    });
  }
}

export const db = new XLikesDatabase();
