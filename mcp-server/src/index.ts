#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { SnapshotStore } from './snapshotStore.js';

const store = new SnapshotStore();

const server = new McpServer({
  name: 'x-likes-search-mcp',
  version: '0.1.0',
});

server.tool(
  'search_likes',
  'Search the user personal X (Twitter) likes knowledge base using bilingual full-text search and filters (read-only).',
  {
    query: z.string().optional().describe('Search keywords (English or Chinese)'),
    author: z.string().optional().describe('Filter by X username (e.g. biotech)'),
    tag: z.string().optional().describe('Filter by tag name (e.g. GLP-1, AI)'),
    after: z.string().optional().describe('Filter posts created on or after YYYY-MM-DD'),
    before: z.string().optional().describe('Filter posts created on or before YYYY-MM-DD'),
    limit: z.number().int().min(1).max(50).optional().describe('Max results (default 10)'),
  },
  async (params) => {
    const results = store.search(params);
    const payload = results.map((r) => ({
      id: r.post.id,
      username: r.post.author.username,
      authorName: r.post.author.name,
      createdAt: r.post.createdAt ?? null,
      url: `https://x.com/${r.post.author.username === 'unknown' ? 'i' : r.post.author.username}/status/${r.post.id}`,
      text: r.post.text,
      tags: r.tags.map((t) => t.name),
      note: r.note?.content ?? null,
      aiSummary: r.post.aiExtraction?.summary ?? null,
      score: Number(r.score.toFixed(3)),
    }));

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { total: payload.length, results: payload },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  'get_post',
  'Retrieve full details, personal notes, tags, and AI extraction for a specific Tweet ID.',
  {
    postId: z.string().describe('The X Tweet ID'),
  },
  async ({ postId }) => {
    const item = store.getPost(postId);
    if (!item) {
      return {
        content: [{ type: 'text', text: `Post ${postId} not found in snapshot.` }],
        isError: true,
      };
    }
    return {
      content: [{ type: 'text', text: JSON.stringify(item, null, 2) }],
    };
  }
);

server.tool(
  'list_tags',
  'List all topic tags and post counts in the X Likes knowledge base.',
  {},
  async () => {
    const tags = store.listTags();
    return {
      content: [{ type: 'text', text: JSON.stringify({ tags }, null, 2) }],
    };
  }
);

server.tool(
  'get_stats',
  'Get overview statistics and snapshot path status for the X Likes knowledge base.',
  {},
  async () => {
    const stats = store.getStats();
    return {
      content: [{ type: 'text', text: JSON.stringify(stats, null, 2) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Fatal error in x-likes-search-mcp:', err);
  process.exit(1);
});
