# Core Module & MCP API

## Extension Services

- `SyncService`: `connect()`, `disconnect()`, `syncLatest()`, `syncAll()`, `importArchive(file)`, `ingestWebCapturedPosts(posts)`, `getStatus()`
- `SearchService`: `search(query, options)` supporting `fulltext`, `semantic`, and `hybrid` modes
- `AIService`: `embed(text)`, `indexAllEmbeddings()`, `classify(postId)`, `semanticSearch(query)`, `chat(query)`, `summarize(postIds)`
- `DataService`: `exportJSON()`, `exportMarkdown()`, `exportCSV()`, `restore(file)`, `clearAll()`, `seedDemoData()`

## Read-Only MCP Tools (`mcp-server/src/index.ts`)

| Tool | Description |
| --- | --- |
| `search_likes` | Bilingual full-text search with `query`, `author`, `tag`, `after`, `before`, `limit` |
| `get_post` | Fetch full post, personal notes, tags, and AI extraction by `postId` |
| `list_tags` | List all tags and post counts |
| `get_stats` | Return snapshot path status and knowledge base counts |
