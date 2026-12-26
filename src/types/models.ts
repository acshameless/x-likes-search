import { z } from 'zod';

export const MediaItemSchema = z.object({
  type: z.enum(['photo', 'video', 'gif']),
  url: z.string().optional(),
  previewUrl: z.string().optional(),
});

export type MediaItem = z.infer<typeof MediaItemSchema>;

export const AuthorInfoSchema = z.object({
  id: z.string(),
  username: z.string(),
  name: z.string(),
  avatarUrl: z.string().optional(),
});

export type AuthorInfo = z.infer<typeof AuthorInfoSchema>;

export const AIExtractionSchema = z.object({
  summary: z.string(),
  topics: z.array(z.string()),
  entities: z.array(z.string()),
  key_points: z.array(z.string()),
  importance: z.number().min(1).max(5),
  extractedAt: z.string(),
});

export type AIExtraction = z.infer<typeof AIExtractionSchema>;

export const QuotedPostSchema = z.object({
  id: z.string().optional(),
  text: z.string(),
  authorName: z.string(),
  authorUsername: z.string(),
  createdAt: z.string().optional(),
  media: z.array(MediaItemSchema).default([]),
  url: z.string().optional(),
});

export type QuotedPost = z.infer<typeof QuotedPostSchema>;

export const ThreadPartSchema = z.object({
  id: z.string(),
  text: z.string(),
  createdAt: z.string().optional(),
  media: z.array(MediaItemSchema).default([]),
});

export type ThreadPart = z.infer<typeof ThreadPartSchema>;

export const CollectionKindSchema = z.enum(['like', 'bookmark', 'watchlist', 'manual']);
export type CollectionKind = z.infer<typeof CollectionKindSchema>;

export const PostSchema = z.object({
  id: z.string(),
  text: z.string(),
  author: AuthorInfoSchema,
  createdAt: z.string().optional(),
  conversationId: z.string().optional(),
  lang: z.string().optional(),
  media: z.array(MediaItemSchema).default([]),
  urls: z.array(z.string()).default([]),
  contentHash: z.string(),
  rawData: z.unknown().optional(),
  isBookmarked: z.boolean().default(false),
  aiExtraction: AIExtractionSchema.optional(),
  /** Structured quoted tweet context */
  quote: QuotedPostSchema.optional(),
  /** Ordered parts when a multi-tweet thread has been reconstructed */
  threadPosts: z.array(ThreadPartSchema).optional(),
  /** Set when post is an X Article */
  isArticle: z.boolean().optional(),
  articleTitle: z.string().optional(),
  /** Which collections this post belongs to (e.g. like, bookmark, watchlist) */
  collections: z.array(CollectionKindSchema).optional(),
});

export type Post = z.infer<typeof PostSchema>;

export interface WatchlistSource {
  id: string;
  name: string;
  kind: 'profile' | 'list';
  target: string; // username (without @) or full x.com/i/lists/<id> URL
  tagName: string;
  lastSyncedAt?: string;
  createdAt: string;
}

export const LikeSourceSchema = z.enum(['x_api', 'archive', 'web_capture']);
export type LikeSource = z.infer<typeof LikeSourceSchema>;

export const LikeStatusSchema = z.enum(['active', 'inactive', 'unknown']);
export type LikeStatus = z.infer<typeof LikeStatusSchema>;

export const LikeRecordSchema = z.object({
  id: z.string(),
  postId: z.string(),
  /** Null when the data source (e.g. X API / Archive) does not provide the actual like timestamp. */
  likedAt: z.string().nullable(),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
  source: LikeSourceSchema,
  status: LikeStatusSchema,
});

export type LikeRecord = z.infer<typeof LikeRecordSchema>;

export interface AuthorRecord {
  id: string;
  username: string;
  name: string;
  avatarUrl?: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  isAuto: boolean;
  createdAt: string;
}

export interface PostTag {
  id: string; // `${postId}:${tagId}`
  postId: string;
  tagId: string;
}

export interface PostNote {
  id: string;
  postId: string;
  content: string;
  updatedAt: string;
}

export interface EmbeddingRecord {
  postId: string;
  vector: number[];
  model: string;
  updatedAt: string;
}

export interface SyncJob {
  id: string;
  source: LikeSource;
  mode: 'incremental' | 'full' | 'import' | 'capture';
  status: 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt?: string;
  addedCount: number;
  updatedCount: number;
  inactiveCount: number;
  error?: string;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  timestamp: string;
  resultCount: number;
}

export interface EnrichedPost {
  post: Post;
  like?: LikeRecord;
  tags: Tag[];
  note?: PostNote;
}

export interface SearchOptions {
  author?: string;
  startDate?: string;
  endDate?: string;
  likedStartDate?: string;
  likedEndDate?: string;
  tags?: string[];
  mediaType?: 'photo' | 'video' | 'gif' | 'any' | 'none';
  status?: LikeStatus | 'all';
  bookmarkedOnly?: boolean;
  sort?: 'relevance' | 'created_at' | 'liked_at';
  mode?: 'fulltext' | 'semantic' | 'hybrid';
  limit?: number;
}

export interface SearchResult {
  post: Post;
  like?: LikeRecord;
  tags: Tag[];
  note?: PostNote;
  score: number;
  matchedTerms: string[];
  matchSource: 'fulltext' | 'semantic' | 'hybrid' | 'filter';
}

export interface AIAnswer {
  answer: string;
  citations: Array<{
    postId: string;
    username: string;
    authorName: string;
    snippet: string;
    url: string;
  }>;
  model: string;
  createdAt: string;
}

export interface AppSettings {
  xApi: {
    clientId: string;
    redirectUri: string;
    autoSyncEnabled: boolean;
    autoSyncIntervalMinutes: number;
  };
  ai: {
    mode: 'local' | 'remote' | 'hybrid';
    baseUrl: string;
    apiKey: string;
    chatModel: string;
    embeddingModel: string;
    useRemoteEmbeddings: boolean;
  };
  integrations?: {
    cloudSyncUrl?: string;
    cloudSyncToken?: string;
    clipGithubRepo: string;
    clipGithubToken: string;
    nowledgeMemUrl: string;
    nowledgeMemToken: string;
  };
  ui: {
    theme: 'system' | 'light' | 'dark';
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  xApi: {
    clientId: '',
    redirectUri: '',
    autoSyncEnabled: false,
    autoSyncIntervalMinutes: 60,
  },
  ai: {
    mode: 'hybrid',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    chatModel: 'gpt-4o-mini',
    embeddingModel: 'text-embedding-3-small',
    useRemoteEmbeddings: false,
  },
  integrations: {
    cloudSyncUrl: 'https://xlikes.shameless.top',
    cloudSyncToken: '',
    clipGithubRepo: 'acshameless/ai-blog-pipeline',
    clipGithubToken: '',
    nowledgeMemUrl: 'http://127.0.0.1:14242',
    nowledgeMemToken: '',
  },
  ui: {
    theme: 'system',
  },
};

export interface KnowledgeSnapshot {
  version: string;
  exportedAt: string;
  stats: {
    posts: number;
    likes: number;
    tags: number;
    notes: number;
  };
  posts: Post[];
  likes: LikeRecord[];
  tags: Tag[];
  postTags: PostTag[];
  notes: PostNote[];
}
