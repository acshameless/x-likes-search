-- X Likes Search Cloud D1 Schema (SQLite + FTS5)

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_username TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_avatar_url TEXT,
  created_at TEXT,
  liked_at TEXT,
  source TEXT NOT NULL DEFAULT 'web_capture',
  status TEXT NOT NULL DEFAULT 'active',
  is_bookmarked INTEGER NOT NULL DEFAULT 0,
  is_article INTEGER NOT NULL DEFAULT 0,
  article_title TEXT,
  collections_json TEXT NOT NULL DEFAULT '["like"]',
  media_json TEXT NOT NULL DEFAULT '[]',
  urls_json TEXT NOT NULL DEFAULT '[]',
  quote_json TEXT,
  thread_json TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  note_text TEXT,
  ai_summary TEXT,
  content_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_username);
CREATE INDEX IF NOT EXISTS idx_posts_updated ON posts(updated_at DESC);

-- Full-Text Search virtual table (unicode61 works cleanly for English + CJK queries)
CREATE VIRTUAL TABLE IF NOT EXISTS posts_fts USING fts5(
  post_id UNINDEXED,
  title,
  text,
  author_username,
  author_name,
  quote_text,
  tags_text,
  note_text
);
