# Architecture

## Five-Layer Architecture

```
Chrome Extension UI (Side Panel / Popup / Options)
        │
        ▼
Application Core (SearchService · SyncService · AIService · DataService · OAuth PKCE)
        │
        ├── Data Adapters (X API v2 · X Archive ZIP/JS · Web Capture DOM)
        │
        ▼
Local Data Layer (Dexie IndexedDB · MiniSearch Index · Vector Index)
        │
        ▼ (JSON Snapshot Export)
Read-Only MCP Server (stdio) ──► Cline / AgentDesk / Claude Desktop
```

## Security Invariants

1. Never asks for X password or extracts/uploads browser cookies.
2. Never bundles X App Secret in the extension (uses OAuth 2.0 PKCE public client).
3. Never writes OAuth tokens to console logs.
4. Tokens and API keys are stored strictly in `chrome.storage.local`.
5. Remote AI requests are strictly opt-in and only send context needed for user-initiated queries.
