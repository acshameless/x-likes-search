# Privacy Policy — X Likes Search

**Effective Date:** 2026-12-25

X Likes Search is a **local-first** Chrome extension. Your data stays in your browser by default.

## Data Stored Locally
- Liked posts, metadata, personal tags, personal notes, search history, and local embeddings are stored in your browser's local **IndexedDB** (`Dexie`).
- Extension settings, optional X OAuth 2.0 tokens, and optional OpenAI-compatible API keys are stored in `chrome.storage.local`.

## Network Requests
X Likes Search only makes network requests when you explicitly trigger a feature:
1. **X API (`https://api.x.com/*`)**: Only when you connect your X account via OAuth 2.0 PKCE and initiate sync. No passwords or browser cookies are collected or transmitted.
2. **FxTwitter API (`https://api.fxtwitter.com/*`)**: Only when you paste a public X URL or click "Hydrate Metadata" to fetch public post details.
3. **AI Provider (Optional)**: Only when you configure your own OpenAI-compatible endpoint and API key and explicitly run AI chat, summarization, or classification.

## Data Ownership & Deletion
- We do not operate any telemetry, analytics, or remote backend server for this extension.
- You can export all your data (JSON, Markdown, CSV) or permanently delete all local data at any time from the **Settings** tab.
