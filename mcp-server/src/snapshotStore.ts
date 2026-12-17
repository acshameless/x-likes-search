import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import MiniSearch from 'minisearch';

export interface SnapshotPost {
  id: string;
  text: string;
  author: {
    id: string;
    username: string;
    name: string;
    avatarUrl?: string;
  };
  createdAt?: string;
  media?: Array<{ type: 'photo' | 'video' | 'gif'; url?: string }>;
  urls?: string[];
  isBookmarked?: boolean;
  aiExtraction?: {
    summary: string;
    topics: string[];
    entities: string[];
    key_points: string[];
    importance: number;
  };
}

export interface SnapshotLike {
  id: string;
  postId: string;
  likedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  source: string;
  status: string;
}

export interface SnapshotTag {
  id: string;
  name: string;
  color: string;
  isAuto: boolean;
}

export interface SnapshotPostTag {
  postId: string;
  tagId: string;
}

export interface SnapshotNote {
  id: string;
  postId: string;
  content: string;
  updatedAt: string;
}

export interface KnowledgeSnapshot {
  version: string;
  exportedAt: string;
  posts: SnapshotPost[];
  likes: SnapshotLike[];
  tags: SnapshotTag[];
  postTags: SnapshotPostTag[];
  notes: SnapshotNote[];
}

export interface EnrichedSnapshotPost {
  post: SnapshotPost;
  like?: SnapshotLike;
  tags: SnapshotTag[];
  note?: SnapshotNote;
}

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/;
const TOKEN_REGEX =
  /[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/g;

function tokenize(text: string): string[] {
  const out: string[] = [];
  const matches = text.match(TOKEN_REGEX);
  if (!matches) return out;
  for (const seg of matches) {
    if (CJK_REGEX.test(seg)) {
      for (let i = 0; i < seg.length; i++) {
        out.push(seg[i]);
        if (i < seg.length - 1) out.push(seg.slice(i, i + 2));
      }
    } else {
      const lower = seg.toLowerCase();
      out.push(lower);
      if (lower.includes('-') || lower.includes('_')) {
        for (const part of lower.split(/[-_]+/)) {
          if (part && part !== lower) out.push(part);
        }
      }
    }
  }
  return out;
}

export function resolveSnapshotPath(): string {
  return (
    process.env.X_LIKES_DATA_PATH ||
    path.join(os.homedir(), '.x-likes-search', 'snapshot.json')
  );
}

export class SnapshotStore {
  constructor(private readonly snapshotPath: string = resolveSnapshotPath()) {}

  load(): EnrichedSnapshotPost[] {
    if (!fs.existsSync(this.snapshotPath)) {
      return [];
    }
    const raw = fs.readFileSync(this.snapshotPath, 'utf-8');
    const data = JSON.parse(raw) as KnowledgeSnapshot;

    const likesByPost = new Map((data.likes ?? []).map((l) => [l.postId, l]));
    const tagsById = new Map((data.tags ?? []).map((t) => [t.id, t]));
    const notesByPost = new Map((data.notes ?? []).map((n) => [n.postId, n]));
    const tagsByPost = new Map<string, SnapshotTag[]>();

    for (const pt of data.postTags ?? []) {
      const tag = tagsById.get(pt.tagId);
      if (!tag) continue;
      const list = tagsByPost.get(pt.postId) ?? [];
      list.push(tag);
      tagsByPost.set(pt.postId, list);
    }

    return (data.posts ?? []).map((post) => ({
      post,
      like: likesByPost.get(post.id),
      tags: tagsByPost.get(post.id) ?? [],
      note: notesByPost.get(post.id),
    }));
  }

  search(params: {
    query?: string;
    author?: string;
    tag?: string;
    after?: string;
    before?: string;
    limit?: number;
  }): Array<EnrichedSnapshotPost & { score: number }> {
    const items = this.load();
    const limit = Math.min(50, Math.max(1, params.limit ?? 10));

    const filtered = items.filter((item) => {
      if (params.author) {
        const target = params.author.replace(/^@/, '').toLowerCase();
        if (
          !item.post.author.username.toLowerCase().includes(target) &&
          !item.post.author.name.toLowerCase().includes(target)
        ) {
          return false;
        }
      }
      if (params.tag) {
        const t = params.tag.toLowerCase();
        if (!item.tags.some((tag) => tag.name.toLowerCase() === t)) {
          return false;
        }
      }
      if (params.after && (!item.post.createdAt || item.post.createdAt.slice(0, 10) < params.after)) {
        return false;
      }
      if (params.before && (!item.post.createdAt || item.post.createdAt.slice(0, 10) > params.before)) {
        return false;
      }
      return true;
    });

    const q = params.query?.trim();
    if (!q) {
      return filtered
        .sort((a, b) =>
          (b.post.createdAt ?? '').localeCompare(a.post.createdAt ?? '')
        )
        .slice(0, limit)
        .map((item) => ({ ...item, score: 1 }));
    }

    const index = new MiniSearch({
      fields: ['text', 'username', 'tags', 'note', 'summary'],
      storeFields: ['id'],
      tokenize,
      processTerm: (term) => term.toLowerCase(),
      searchOptions: {
        boost: { text: 3, tags: 2, note: 2, summary: 1.5 },
        prefix: true,
        fuzzy: 0.15,
      },
    });

    index.addAll(
      filtered.map((item) => ({
        id: item.post.id,
        text: item.post.text,
        username: item.post.author.username,
        tags: item.tags.map((t) => t.name).join(' '),
        note: item.note?.content ?? '',
        summary: item.post.aiExtraction?.summary ?? '',
      }))
    );

    const byId = new Map(filtered.map((item) => [item.post.id, item]));
    const hits = index.search(q);

    return hits
      .slice(0, limit)
      .map((hit) => {
        const item = byId.get(String(hit.id));
        return item ? { ...item, score: hit.score } : null;
      })
      .filter((x): x is EnrichedSnapshotPost & { score: number } => Boolean(x));
  }

  getPost(postId: string): EnrichedSnapshotPost | null {
    return this.load().find((i) => i.post.id === postId) ?? null;
  }

  listTags(): Array<{ name: string; count: number; isAuto: boolean }> {
    const items = this.load();
    const map = new Map<string, { name: string; count: number; isAuto: boolean }>();
    for (const item of items) {
      for (const tag of item.tags) {
        const existing = map.get(tag.name);
        if (existing) {
          existing.count++;
        } else {
          map.set(tag.name, { name: tag.name, count: 1, isAuto: tag.isAuto });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }

  getStats() {
    const exists = fs.existsSync(this.snapshotPath);
    const items = this.load();
    const authors = new Set(items.map((i) => i.post.author.username));
    const notes = items.filter((i) => Boolean(i.note?.content)).length;
    const bookmarked = items.filter((i) => Boolean(i.post.isBookmarked)).length;
    return {
      snapshotPath: this.snapshotPath,
      snapshotExists: exists,
      posts: items.length,
      authors: authors.size,
      tags: this.listTags().length,
      notes,
      bookmarked,
    };
  }
}
