# X Likes Search

> **Your Personal X Knowledge Engine** — A Local-First Chrome Manifest V3 extension + read-only MCP Server that transforms your X (Twitter) likes into a searchable, AI-assisted personal knowledge base.

🌐 **Official Website & Visual Guide:** https://xlikes.shameless.top  
📦 **Latest Chrome Extension Release:** https://github.com/acshameless/x-likes-search/releases/latest

## Core Principles

- **Local-first**: All posts, likes, tags, notes, and vector embeddings live in your browser's IndexedDB (`Dexie`). Zero server required.
- **Multi-source ingestion**: Never relies on fragile X DOM scraping as the sole source. Supports:
  1. **X Archive ZIP / `like.js` Import** (fastest historical import, zero API cost)
  2. **X API v2 OAuth 2.0 PKCE** (`GET /2/users/:id/liked_tweets`, read-only scopes, incremental & safe full reconciliation)
  3. **Web Capture** (progressive enhancement on `x.com` / `twitter.com` with 1-click page capture and lightweight `★ KB` save button)
- **Hybrid AI**: Zero-cost local vectorization & extractive summaries out-of-the-box, plus optional OpenAI-compatible API (`/chat/completions` & `/embeddings`) for deep RAG Q&A, structured knowledge extraction, and Markdown research reports.
- **Agent-ready via MCP**: Includes a read-only stdio **Model Context Protocol (MCP)** server (`mcp-server/`) so Cline, AgentDesk, or Claude Desktop can search your likes.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Extension | Chrome Manifest V3 + WXT |
| Frontend | React 19 + TypeScript + Tailwind CSS v4 |
| State | Zustand |
| Database | IndexedDB + Dexie |
| Search | MiniSearch (bilingual CJK + English tokenizer) + Custom Boolean Query Parser + Cosine Similarity Vector Index |
| Validation | Zod |
| Archive Import | JSZip |
| MCP Server | `@modelcontextprotocol/sdk` (stdio, read-only) |
| Testing | Vitest + fake-indexeddb |

## Quick Start

```bash
# 1. Install dependencies
pnpm install

# 2. Run unit & integration tests
pnpm test

# 3. Build Chrome MV3 extension
pnpm build

# 4. Build read-only MCP server
pnpm mcp:build
```

### Load in Chrome

1. Open `chrome://extensions/`
2. Enable **Developer mode**
3. Click **Load unpacked** and select `.output/chrome-mv3`
4. Click the **X Likes Search** icon → **打开侧边工作台** (Side Panel)

## Search Syntax

Supports bilingual full-text search, boolean logic, exact phrases, and structured filters:

```text
BGM0504
"GLP-1" AND 临床
BGM0504 AND (临床 OR BD)
author:biotech after:2026-01-01 before:2026-12-31
liked_after:2026-06-01
has:images has:links has:notes
tag:投资 -宏观
```

> Note: `after:` / `before:` filter by **tweet creation time**, while `liked_after:` / `liked_before:` filter by **like timestamp** (when available).

## Read-Only MCP Server Setup (Cline / AgentDesk / Claude Desktop)

1. In the extension **Settings** tab, click **导出 JSON / MCP 快照** and save the file to `~/.x-likes-search/snapshot.json` (or any custom path via `X_LIKES_DATA_PATH`).
2. Build the MCP server: `pnpm mcp:build`
3. Add to your MCP client config:

```json
{
  "mcpServers": {
    "x-likes-search": {
      "command": "node",
      "args": ["/path/to/x-likes-search/mcp-server/dist/index.js"],
      "env": {
        "X_LIKES_DATA_PATH": "/Users/yourname/.x-likes-search/snapshot.json"
      }
    }
  }
}
```

Available MCP tools (read-only):
- `search_likes`: Bilingual full-text search with `author`, `tag`, `after`, `before`, `limit`
- `get_post`: Retrieve full post, tags, personal notes, and AI extraction by Tweet ID
- `list_tags`: List all topic tags and post counts
- `get_stats`: Overview statistics of the local snapshot

## Documentation

- [docs/PRD.md](docs/PRD.md) — Product requirements & milestones
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Five-layer architecture & MCP bridge
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md) — IndexedDB schema & sync reconciliation rules
- [docs/API.md](docs/API.md) — Core service interfaces & MCP tool specifications
