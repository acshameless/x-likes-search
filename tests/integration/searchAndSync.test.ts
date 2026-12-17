import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { XLikesDatabase } from '@/database/schema';
import { KnowledgeRepository } from '@/database/repositories';
import { SearchService } from '@/core/search/searchService';
import { SyncService, type PageFetcher } from '@/core/sync/syncService';
import { AIService } from '@/core/ai/aiService';
import { DataService } from '@/core/data/dataService';
import type { Post } from '@/types/models';
import { computeContentHash } from '@/utils/hash';
import { SnapshotStore } from '../../mcp-server/src/snapshotStore';

function makePost(id: string, text: string, username = 'biotech', createdAt = '2026-11-20T00:00:00Z'): Post {
  return {
    id,
    text,
    author: { id: `u_${username}`, username, name: username },
    createdAt,
    media: [],
    urls: [],
    contentHash: computeContentHash(`${id}:${text}`),
    isBookmarked: false,
  };
}

describe('Integration: Sync Reconciliation, Bilingual Search, AI & MCP Snapshot', () => {
  let testDb: XLikesDatabase;
  let repository: KnowledgeRepository;
  let search: SearchService;
  let ai: AIService;
  let dataSvc: DataService;

  beforeEach(async () => {
    testDb = new XLikesDatabase(`TestDB_${Math.random().toString(36).slice(2)}`);
    repository = new KnowledgeRepository(testDb);
    search = new SearchService(repository);
    ai = new AIService(repository, search);
    dataSvc = new DataService(testDb, repository);
  });

  it('safely reconciles full scan vs interrupted scan without deleting notes', async () => {
    // Initial full sync with 2 posts
    const initialFetcher: PageFetcher = async () => ({
      posts: [
        makePost('p1', 'BGM0504 临床数据'),
        makePost('p2', 'AI Agent MCP 架构', 'technology'),
      ],
      nextToken: undefined,
    });
    const sync1 = new SyncService(repository, initialFetcher);
    const res1 = await sync1.runXApiSyncWithCredentials('full', 'u1', 'tok');
    expect(res1.added).toBe(2);
    expect(res1.inactive).toBe(0);

    // Add personal note on p2
    await repository.saveNote('p2', 'Keep this note even if unliked');

    // Interrupted full scan (throws on page 2) must NOT mark anything inactive
    let call = 0;
    const failingFetcher: PageFetcher = async () => {
      call++;
      if (call === 1) {
        return { posts: [makePost('p1', 'BGM0504 临床数据')], nextToken: 'page2' };
      }
      throw new Error('Network error');
    };
    const syncFail = new SyncService(repository, failingFetcher);
    await expect(
      syncFail.runXApiSyncWithCredentials('full', 'u1', 'tok')
    ).rejects.toThrow('Network error');

    const p2AfterFail = await repository.getEnrichedPost('p2');
    expect(p2AfterFail?.like?.status).toBe('active');

    // Clean full scan where p2 is genuinely unliked
    const cleanUnlikedFetcher: PageFetcher = async () => ({
      posts: [makePost('p1', 'BGM0504 临床数据')],
      nextToken: undefined,
    });
    const sync2 = new SyncService(repository, cleanUnlikedFetcher);
    const res2 = await sync2.runXApiSyncWithCredentials('full', 'u1', 'tok');
    expect(res2.completedFullScan).toBe(true);
    expect(res2.inactive).toBe(1);

    // p2 is marked inactive, but post & note are preserved!
    const p2AfterClean = await repository.getEnrichedPost('p2');
    expect(p2AfterClean?.like?.status).toBe('inactive');
    expect(p2AfterClean?.note?.content).toBe('Keep this note even if unliked');
  });

  it('supports bilingual fulltext, hybrid semantic search, AI classify, and MCP snapshot queries', async () => {
    await dataSvc.seedDemoData();

    // Chinese + English fulltext boolean query
    const hits = await search.search('BGM0504 AND (临床 OR BD)');
    expect(hits.length).toBe(1);
    expect(hits[0].post.id).toBe('202611200001');

    // Hybrid semantic search
    const indexRes = await ai.indexAllEmbeddings();
    expect(indexRes.indexed).toBeGreaterThanOrEqual(5);
    const semHits = await ai.semanticSearch('替尔泊肽 双靶点 GLP-1');
    expect(semHits.length).toBeGreaterThan(0);
    expect(semHits[0].post.id).toBe('202611200001');

    // Local AI classification
    const extraction = await ai.classify('202610080002');
    expect(extraction.topics).toContain('AI');

    // Export snapshot and verify read-only MCP SnapshotStore
    const snapshot = await dataSvc.buildSnapshot();
    const tmpFile = path.join(os.tmpdir(), `xlikes-mcp-test-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot), 'utf-8');

    try {
      const mcpStore = new SnapshotStore(tmpFile);
      const mcpResults = mcpStore.search({ query: 'Agent MCP', limit: 5 });
      expect(mcpResults.length).toBeGreaterThan(0);
      expect(mcpResults[0].post.id).toBe('202610080002');

      const stats = mcpStore.getStats();
      expect(stats.posts).toBe(5);
      expect(stats.snapshotExists).toBe(true);
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });
});
