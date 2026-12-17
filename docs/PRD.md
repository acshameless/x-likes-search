# X Likes Search — Product Requirements Document (PRD)

## Vision

Transform personal X (Twitter) likes from a passive, unsearchable bookmark pile into a **local-first personal knowledge engine** with instant search, structured notes, hybrid AI Q&A, and MCP integration for AI Agents.

## Core Capabilities

1. **Multi-Source Ingestion**: X Archive ZIP/`like.js` import, X API v2 OAuth 2.0 PKCE (`GET /2/users/:id/liked_tweets`), and progressive Web Capture.
2. **Safe Sync & Reconciliation**: Separate post storage from like status (`active` / `inactive` / `unknown`). Unliking never deletes saved posts, tags, or notes.
3. **Search Workbench**: Bilingual CJK + English full-text search, boolean operators (`AND`, `OR`, `NOT`, parentheses), exact phrases, structured filters (`author:`, `after:`, `before:`, `liked_after:`, `has:images`, `tag:`), and hybrid semantic search.
4. **AI Knowledge Base**: Hybrid local + OpenAI-compatible remote LLM for auto-classification, structured JSON extraction, RAG Q&A with Tweet ID citations, and Markdown research reports.
5. **Data Ownership & Openness**: Export JSON, Markdown, CSV, full backup/restore, and read-only MCP server for external AI Agents (Cline, AgentDesk, Claude Desktop).
