import { db, type XLikesDatabase } from '@/database/schema';
import { KnowledgeRepository, repo } from '@/database/repositories';
import type { KnowledgeSnapshot, Post } from '@/types/models';
import { computeContentHash } from '@/utils/hash';
import { getTweetUrl } from '@/utils/cn';

export class DataService {
  constructor(
    private readonly database: XLikesDatabase = db,
    private readonly repository: KnowledgeRepository = repo
  ) {}

  async buildSnapshot(): Promise<KnowledgeSnapshot> {
    const [posts, likes, tags, postTags, notes] = await Promise.all([
      this.database.posts.toArray(),
      this.database.likes.toArray(),
      this.database.tags.toArray(),
      this.database.postTags.toArray(),
      this.database.notes.toArray(),
    ]);

    return {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      stats: {
        posts: posts.length,
        likes: likes.length,
        tags: tags.length,
        notes: notes.length,
      },
      posts,
      likes,
      tags,
      postTags,
      notes,
    };
  }

  async exportJSON(): Promise<Blob> {
    const snapshot = await this.buildSnapshot();
    return new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
  }

  async exportMarkdown(): Promise<Blob> {
    const enriched = await this.repository.getAllEnrichedPosts();
    const lines: string[] = [
      '# X Likes Search Export',
      '',
      `Exported at: ${new Date().toISOString()}`,
      `Total posts: ${enriched.length}`,
      '',
      '---',
      '',
    ];

    for (const item of enriched) {
      const url = getTweetUrl(item.post.id, item.post.author.username);
      const tagStr = item.tags.map((t) => `#${t.name}`).join(' ');
      lines.push(
        `## @${item.post.author.username} (${item.post.author.name})`,
        `- **Date**: ${item.post.createdAt ?? 'Unknown'}`,
        `- **Source**: ${item.like?.source ?? 'unknown'} (${item.like?.status ?? 'active'})`,
        `- **Link**: ${url}`,
        ...(tagStr ? [`- **Tags**: ${tagStr}`] : []),
        '',
        item.post.text,
        ''
      );
      if (item.post.aiExtraction) {
        lines.push(`> **AI Summary**: ${item.post.aiExtraction.summary}`, '');
      }
      if (item.note) {
        lines.push(`**Personal Note**: ${item.note.content}`, '');
      }
      lines.push('---', '');
    }

    return new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  }

  async exportCSV(): Promise<Blob> {
    const enriched = await this.repository.getAllEnrichedPosts();
    const escapeCsv = (val: string) =>
      `"${val.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;

    const headers = [
      'id',
      'username',
      'author_name',
      'created_at',
      'liked_at',
      'source',
      'status',
      'tags',
      'note',
      'url',
      'text',
    ];

    const rows = enriched.map((item) =>
      [
        item.post.id,
        item.post.author.username,
        item.post.author.name,
        item.post.createdAt ?? '',
        item.like?.likedAt ?? '',
        item.like?.source ?? '',
        item.like?.status ?? '',
        item.tags.map((t) => t.name).join(';'),
        item.note?.content ?? '',
        getTweetUrl(item.post.id, item.post.author.username),
        item.post.text,
      ]
        .map(escapeCsv)
        .join(',')
    );

    return new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
  }

  async restore(file: File): Promise<{ posts: number; tags: number; notes: number }> {
    const raw = await file.text();
    const parsed = JSON.parse(raw) as KnowledgeSnapshot;
    if (!Array.isArray(parsed.posts)) {
      throw new Error('Invalid backup file: missing posts array.');
    }

    await this.database.transaction(
      'rw',
      [
        this.database.posts,
        this.database.likes,
        this.database.tags,
        this.database.postTags,
        this.database.notes,
      ],
      async () => {
        if (parsed.posts.length) await this.database.posts.bulkPut(parsed.posts);
        if (parsed.likes?.length) await this.database.likes.bulkPut(parsed.likes);
        if (parsed.tags?.length) await this.database.tags.bulkPut(parsed.tags);
        if (parsed.postTags?.length) {
          await this.database.postTags.bulkPut(parsed.postTags);
        }
        if (parsed.notes?.length) await this.database.notes.bulkPut(parsed.notes);
      }
    );

    return {
      posts: parsed.posts.length,
      tags: parsed.tags?.length ?? 0,
      notes: parsed.notes?.length ?? 0,
    };
  }

  async clearAll(): Promise<void> {
    await this.repository.clearAll();
  }

  /**
   * Seeds realistic demo posts (Biotech, AI Agents, Investing, Dev) so users
   * can test full-text search, syntax queries, tags, notes, and AI chat immediately.
   */
  async seedDemoData(): Promise<number> {
    const samples: Array<{
      post: Post;
      likedAt: string;
      tags: string[];
      note?: string;
    }> = [
      {
        post: {
          id: '202611200001',
          text: 'BGM0504 在代谢疾病领域的最新 II 期临床研究进展：双靶点 GLP-1/GIP 激动剂在减重与血糖控制上展现出对比替尔泊肽的潜在差异化优势，BD 合作前景值得关注。 #GLP-1 #临床研发',
          author: { id: 'u_biotech', username: 'biotech', name: 'Biotech Insights' },
          createdAt: '2026-11-20T09:15:00Z',
          media: [{ type: 'photo', url: 'https://pbs.twimg.com/media/demo-bgm0504.jpg' }],
          urls: ['https://example.com/bgm0504-phase2'],
          contentHash: computeContentHash('202611200001'),
          isBookmarked: true,
        },
        likedAt: '2026-11-20T10:00:00Z',
        tags: ['生物医药', 'GLP-1', '投资'],
        note: '重点跟踪 BGM0504 III 期临床入组与海外 BD 进展。',
      },
      {
        post: {
          id: '202610080002',
          text: '一种新的 AI Agent 工作流架构：通过 MCP (Model Context Protocol) 将本地个人知识库与 Cline / AgentDesk 结合，实现 Local-first 的 RAG 检索与自动化研究报告生成。 #AI #Agent',
          author: { id: 'u_tech', username: 'technology', name: 'Tech Frontier' },
          createdAt: '2026-10-08T14:30:00Z',
          media: [],
          urls: ['https://modelcontextprotocol.io'],
          contentHash: computeContentHash('202610080002'),
          isBookmarked: true,
        },
        likedAt: '2026-10-09T08:20:00Z',
        tags: ['AI', '开发'],
        note: '可以直接作为 X Likes Search 的 MCP 架构参考。',
      },
      {
        post: {
          id: '202609150003',
          text: 'Comparing BM25 full-text search with dense vector embeddings for personal knowledge management: Hybrid search (Reciprocal Rank Fusion) consistently outperforms either method alone on bilingual Chinese + English notes.',
          author: { id: 'u_search', username: 'searchcraft', name: 'Search Craft' },
          createdAt: '2026-09-15T18:00:00Z',
          media: [],
          urls: ['https://example.com/hybrid-search-rrf'],
          contentHash: computeContentHash('202609150003'),
          isBookmarked: false,
        },
        likedAt: '2026-09-16T07:45:00Z',
        tags: ['AI', '开发'],
      },
      {
        post: {
          id: '202607220004',
          text: 'ADC 药物研发复盘：新一代可裂解连接子与拓扑异构酶抑制剂载荷正在重塑实体瘤二线治疗格局，重点关注临床 ORR 数据与间质性肺炎安全性窗口。',
          author: { id: 'u_biotech', username: 'biotech', name: 'Biotech Insights' },
          createdAt: '2026-07-22T11:40:00Z',
          media: [{ type: 'photo' }],
          urls: [],
          contentHash: computeContentHash('202607220004'),
          isBookmarked: false,
        },
        likedAt: '2026-07-23T02:10:00Z',
        tags: ['生物医药', '投资'],
      },
      {
        post: {
          id: '202606050005',
          text: 'Chrome Manifest V3 + Side Panel + IndexedDB (Dexie) is an underrated stack for local-first productivity tools. Zero server cost, instant offline queries, and full user data ownership.',
          author: { id: 'u_webdev', username: 'localfirstdev', name: 'Local-First Dev' },
          createdAt: '2026-06-05T16:12:00Z',
          media: [],
          urls: ['https://wxt.dev'],
          contentHash: computeContentHash('202606050005'),
          isBookmarked: false,
        },
        likedAt: '2026-06-05T19:00:00Z',
        tags: ['开发'],
      },
    ];

    await this.repository.upsertPostsAndLikes(
      samples.map((s) => ({
        post: s.post,
        likedAt: s.likedAt,
        source: 'archive' as const,
      }))
    );

    for (const s of samples) {
      for (const tagName of s.tags) {
        const tag = await this.repository.ensureTag(tagName, false);
        await this.repository.attachTag(s.post.id, tag.id);
      }
      if (s.note) {
        await this.repository.saveNote(s.post.id, s.note);
      }
    }

    return samples.length;
  }
}

export const dataService = new DataService();
