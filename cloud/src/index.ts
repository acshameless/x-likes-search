/**
 * X Likes Search Cloud Worker (Zero-dependency Cloudflare Worker + D1 + Assets)
 * Serves:
 *  - /             Official Landing Page & Guide (Static Assets)
 *  - /app          Big-Screen Web Knowledge Workbench (Static Assets)
 *  - /api/*        REST API for Chrome Extension Sync, Mobile URL Capture & Web Workbench
 *  - /mcp          Live Read-Only Streamable HTTP MCP (JSON-RPC 2.0) for AI Agents
 */

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  XLIKES_API_TOKEN?: string;
}

interface CloudPostPayload {
  id: string;
  text: string;
  author: {
    id: string;
    username: string;
    name: string;
    avatarUrl?: string;
  };
  createdAt?: string | null;
  likedAt?: string | null;
  source?: string;
  status?: string;
  isBookmarked?: boolean;
  isArticle?: boolean;
  articleTitle?: string | null;
  collections?: string[];
  media?: unknown[];
  urls?: string[];
  quote?: {
    id?: string;
    text: string;
    authorName: string;
    authorUsername: string;
    url?: string;
  } | null;
  threadPosts?: Array<{ id: string; text: string; createdAt?: string; media?: unknown[] }> | null;
  tags?: string[];
  note?: string | null;
  aiSummary?: string | null;
  contentHash?: string;
}

interface DbPostRow {
  id: string;
  text: string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar_url: string | null;
  created_at: string | null;
  liked_at: string | null;
  source: string;
  status: string;
  is_bookmarked: number;
  is_article: number;
  article_title: string | null;
  collections_json: string;
  media_json: string;
  urls_json: string;
  quote_json: string | null;
  thread_json: string | null;
  tags_json: string;
  note_text: string | null;
  ai_summary: string | null;
  content_hash: string;
  updated_at: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function isAuthorized(req: Request, env: Env): boolean {
  const expected = env.XLIKES_API_TOKEN?.trim();
  if (!expected) return true; // Open in local dev if secret not set
  const auth = req.headers.get('Authorization') ?? '';
  if (auth === `Bearer ${expected}`) return true;
  const url = new URL(req.url);
  if (url.searchParams.get('token') === expected) return true;
  return false;
}

function rowToDto(row: DbPostRow) {
  const safeParse = <T>(raw: string | null, fallback: T): T => {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  return {
    id: row.id,
    text: row.text,
    author: {
      id: row.author_id,
      username: row.author_username,
      name: row.author_name,
      avatarUrl: row.author_avatar_url ?? undefined,
    },
    createdAt: row.created_at,
    likedAt: row.liked_at,
    source: row.source,
    status: row.status,
    isBookmarked: row.is_bookmarked === 1,
    isArticle: row.is_article === 1,
    articleTitle: row.article_title,
    collections: safeParse<string[]>(row.collections_json, ['like']),
    media: safeParse<unknown[]>(row.media_json, []),
    urls: safeParse<string[]>(row.urls_json, []),
    quote: safeParse(row.quote_json, null),
    threadPosts: safeParse(row.thread_json, null),
    tags: safeParse<string[]>(row.tags_json, []),
    note: row.note_text,
    aiSummary: row.ai_summary,
    updatedAt: row.updated_at,
    url: `https://x.com/${row.author_username === 'unknown' ? 'i' : row.author_username}/status/${row.id}`,
  };
}

async function upsertPost(db: D1Database, item: CloudPostPayload): Promise<'added' | 'updated'> {
  const now = new Date().toISOString();
  const existing = await db
    .prepare('SELECT * FROM posts WHERE id = ?')
    .bind(item.id)
    .first<DbPostRow>();

  const existingCollections = existing
    ? (JSON.parse(existing.collections_json || '["like"]') as string[])
    : [];
  const mergedCollections = Array.from(
    new Set([...existingCollections, ...(item.collections ?? ['like'])])
  );

  const existingTags = existing
    ? (JSON.parse(existing.tags_json || '[]') as string[])
    : [];
  const mergedTags = Array.from(new Set([...existingTags, ...(item.tags ?? [])]));

  const text =
    existing && existing.text.length > item.text.length ? existing.text : item.text;
  const username =
    item.author.username && item.author.username !== 'unknown'
      ? item.author.username
      : existing?.author_username ?? 'unknown';
  const authorName =
    item.author.name && item.author.name !== 'Unknown'
      ? item.author.name
      : existing?.author_name ?? username;

  const quoteJson = item.quote
    ? JSON.stringify(item.quote)
    : existing?.quote_json ?? null;
  const threadJson =
    item.threadPosts && item.threadPosts.length > 0
      ? JSON.stringify(item.threadPosts)
      : existing?.thread_json ?? null;
  const noteText =
    item.note !== undefined ? item.note : existing?.note_text ?? null;
  const isBookmarked =
    item.isBookmarked !== undefined
      ? item.isBookmarked
        ? 1
        : 0
      : existing?.is_bookmarked ?? 0;
  const isArticle = item.isArticle || existing?.is_article === 1 ? 1 : 0;
  const articleTitle = item.articleTitle ?? existing?.article_title ?? null;

  await db
    .prepare(
      `INSERT INTO posts (
        id, text, author_id, author_username, author_name, author_avatar_url,
        created_at, liked_at, source, status, is_bookmarked, is_article, article_title,
        collections_json, media_json, urls_json, quote_json, thread_json, tags_json,
        note_text, ai_summary, content_hash, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        text=excluded.text,
        author_id=excluded.author_id,
        author_username=excluded.author_username,
        author_name=excluded.author_name,
        author_avatar_url=COALESCE(excluded.author_avatar_url, posts.author_avatar_url),
        created_at=COALESCE(excluded.created_at, posts.created_at),
        liked_at=COALESCE(excluded.liked_at, posts.liked_at),
        is_bookmarked=excluded.is_bookmarked,
        is_article=excluded.is_article,
        article_title=COALESCE(excluded.article_title, posts.article_title),
        collections_json=excluded.collections_json,
        media_json=excluded.media_json,
        urls_json=excluded.urls_json,
        quote_json=excluded.quote_json,
        thread_json=excluded.thread_json,
        tags_json=excluded.tags_json,
        note_text=excluded.note_text,
        ai_summary=COALESCE(excluded.ai_summary, posts.ai_summary),
        updated_at=excluded.updated_at`
    )
    .bind(
      item.id,
      text,
      item.author.id || `user_${username.toLowerCase()}`,
      username,
      authorName,
      item.author.avatarUrl ?? existing?.author_avatar_url ?? null,
      item.createdAt ?? existing?.created_at ?? null,
      item.likedAt ?? existing?.liked_at ?? null,
      item.source ?? existing?.source ?? 'web_capture',
      item.status ?? existing?.status ?? 'active',
      isBookmarked,
      isArticle,
      articleTitle,
      JSON.stringify(mergedCollections),
      JSON.stringify(
        item.media && item.media.length > 0
          ? item.media
          : existing
            ? JSON.parse(existing.media_json || '[]')
            : []
      ),
      JSON.stringify(
        item.urls && item.urls.length > 0
          ? item.urls
          : existing
            ? JSON.parse(existing.urls_json || '[]')
            : []
      ),
      quoteJson,
      threadJson,
      JSON.stringify(mergedTags),
      noteText,
      item.aiSummary ?? existing?.ai_summary ?? null,
      item.contentHash ?? item.id,
      now
    )
    .run();

  // Refresh FTS5 row
  await db.prepare('DELETE FROM posts_fts WHERE post_id = ?').bind(item.id).run();
  const quoteObj = quoteJson
    ? (JSON.parse(quoteJson) as { text?: string; authorUsername?: string })
    : null;
  await db
    .prepare(
      `INSERT INTO posts_fts (post_id, title, text, author_username, author_name, quote_text, tags_text, note_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      item.id,
      articleTitle ?? '',
      text,
      username,
      authorName,
      quoteObj?.text ?? '',
      mergedTags.join(' '),
      noteText ?? ''
    )
    .run();

  return existing ? 'updated' : 'added';
}

async function fetchFxTwitterServerSide(
  tweetId: string,
  username = 'i'
): Promise<CloudPostPayload> {
  const safeUser = username && username !== 'unknown' ? encodeURIComponent(username) : 'i';
  const res = await fetch(
    `https://api.fxtwitter.com/${safeUser}/status/${encodeURIComponent(tweetId)}`,
    {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'XLikesSearchCloud/0.4 (+https://xlikes.shameless.top)',
      },
    }
  );
  if (!res.ok) {
    throw new Error(`FxTwitter returned HTTP ${res.status}`);
  }
  const body = (await res.json()) as {
    code: number;
    tweet?: {
      id?: string;
      text?: string;
      created_timestamp?: number;
      author?: { id?: string; name?: string; screen_name?: string; avatar_url?: string };
      media?: {
        photos?: Array<{ url?: string }>;
        videos?: Array<{ url?: string; thumbnail_url?: string; type?: string }>;
      };
      quote?: {
        id?: string;
        text?: string;
        author?: { name?: string; screen_name?: string };
      };
      article?: {
        title?: string;
        preview_text?: string;
        cover_media?: { media_info?: { original_img_url?: string } };
        content?: { blocks?: Array<{ text?: string }> };
      };
    };
  };
  const t = body.tweet;
  if (body.code !== 200 || !t) {
    throw new Error('FxTwitter returned empty tweet');
  }

  const isArticle = Boolean(t.article);
  const articleTitle = t.article?.title?.trim() ?? null;
  let fullText = (t.text ?? '').trim();
  if (t.article) {
    const blocks = (t.article.content?.blocks ?? [])
      .map((b) => b.text?.trim() ?? '')
      .filter(Boolean)
      .join('\n\n');
    const bodyText = blocks || t.article.preview_text || '';
    fullText = [articleTitle ? `# ${articleTitle}` : '', bodyText]
      .filter(Boolean)
      .join('\n\n');
  }

  const media: Array<{ type: string; url?: string; previewUrl?: string }> = [];
  for (const p of t.media?.photos ?? []) {
    if (p.url) media.push({ type: 'photo', url: p.url });
  }
  for (const v of t.media?.videos ?? []) {
    media.push({
      type: v.type === 'gif' ? 'gif' : 'video',
      url: v.url,
      previewUrl: v.thumbnail_url,
    });
  }
  const cover = t.article?.cover_media?.media_info?.original_img_url;
  if (cover && !media.some((m) => m.url === cover)) {
    media.push({ type: 'photo', url: cover });
  }

  const qUser = t.quote?.author?.screen_name;
  const quote =
    t.quote?.text
      ? {
          id: t.quote.id,
          text: t.quote.text,
          authorName: t.quote.author?.name ?? qUser ?? 'Unknown',
          authorUsername: qUser ?? 'unknown',
          url: t.quote.id
            ? `https://x.com/${qUser ?? 'i'}/status/${t.quote.id}`
            : undefined,
        }
      : null;

  const user = t.author?.screen_name ?? username;
  return {
    id: t.id ?? tweetId,
    text: fullText || `[Tweet ${tweetId}]`,
    author: {
      id: t.author?.id ?? `user_${user.toLowerCase()}`,
      username: user,
      name: t.author?.name ?? user,
      avatarUrl: t.author?.avatar_url,
    },
    createdAt: t.created_timestamp
      ? new Date(t.created_timestamp * 1000).toISOString()
      : null,
    source: 'web_capture',
    isArticle,
    articleTitle,
    collections: ['bookmark'],
    media,
    quote,
    tags: isArticle ? ['X-Article'] : [],
  };
}

async function queryPosts(
  db: D1Database,
  params: {
    q?: string;
    collection?: string;
    tag?: string;
    author?: string;
    limit?: number;
  }
) {
  const limit = Math.min(100, Math.max(1, params.limit ?? 40));
  const q = params.q?.trim();

  let rows: DbPostRow[] = [];

  if (q) {
    // Use LIKE fallback for CJK substrings & short queries + FTS5 match
    const likePattern = `%${q}%`;
    const res = await db
      .prepare(
        `SELECT * FROM posts
         WHERE (
           text LIKE ? OR
           coalesce(article_title, '') LIKE ? OR
           author_username LIKE ? OR
           author_name LIKE ? OR
           coalesce(quote_json, '') LIKE ? OR
           coalesce(tags_json, '') LIKE ? OR
           coalesce(note_text, '') LIKE ?
         )
         ORDER BY coalesce(created_at, updated_at) DESC
         LIMIT 200`
      )
      .bind(
        likePattern,
        likePattern,
        likePattern,
        likePattern,
        likePattern,
        likePattern,
        likePattern
      )
      .all<DbPostRow>();
    rows = res.results ?? [];
  } else {
    const res = await db
      .prepare(
        `SELECT * FROM posts
         ORDER BY coalesce(created_at, updated_at) DESC
         LIMIT 200`
      )
      .all<DbPostRow>();
    rows = res.results ?? [];
  }

  let items = rows.map(rowToDto);

  if (params.collection && params.collection !== 'all') {
    if (params.collection === 'article') {
      items = items.filter(
        (i) => i.isArticle || (Array.isArray(i.threadPosts) && i.threadPosts.length > 1)
      );
    } else if (params.collection === 'starred') {
      items = items.filter((i) => i.isBookmarked);
    } else {
      items = items.filter((i) => i.collections.includes(params.collection!));
    }
  }

  if (params.tag) {
    const t = params.tag.toLowerCase();
    items = items.filter((i) => i.tags.some((x) => x.toLowerCase() === t));
  }

  if (params.author) {
    const a = params.author.replace(/^@/, '').toLowerCase();
    items = items.filter((i) => i.author.username.toLowerCase().includes(a));
  }

  return items.slice(0, limit);
}

async function getStats(db: D1Database) {
  const all = await db
    .prepare(
      'SELECT author_username, is_bookmarked, is_article, collections_json, tags_json, note_text FROM posts'
    )
    .all<Pick<DbPostRow, 'author_username' | 'is_bookmarked' | 'is_article' | 'collections_json' | 'tags_json' | 'note_text'>>();

  const rows = all.results ?? [];
  const authors = new Set<string>();
  const tagCounts = new Map<string, number>();
  let bookmarks = 0;
  let likes = 0;
  let articles = 0;
  let notes = 0;
  let starred = 0;

  for (const r of rows) {
    if (r.author_username && r.author_username !== 'unknown') {
      authors.add(r.author_username);
    }
    if (r.is_bookmarked) starred++;
    if (r.is_article) articles++;
    if (r.note_text) notes++;
    const cols = JSON.parse(r.collections_json || '["like"]') as string[];
    if (cols.includes('like')) likes++;
    if (cols.includes('bookmark')) bookmarks++;
    const tags = JSON.parse(r.tags_json || '[]') as string[];
    for (const t of tags) {
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }
  }

  return {
    posts: rows.length,
    likes,
    bookmarks,
    articles,
    starred,
    notes,
    authors: authors.size,
    tags: Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
  };
}

/**
 * Live Read-Only Remote MCP JSON-RPC 2.0 handler (/mcp).
 */
async function handleMcpRequest(req: Request, env: Env): Promise<Response> {
  const rpc = (await req.json()) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };

  const reply = (result: unknown) =>
    json({ jsonrpc: '2.0', id: rpc.id ?? null, result });
  const fail = (code: number, message: string) =>
    json({ jsonrpc: '2.0', id: rpc.id ?? null, error: { code, message } });

  if (rpc.method === 'initialize') {
    return reply({
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'x-likes-search-cloud-mcp', version: '0.4.0' },
    });
  }

  if (rpc.method === 'notifications/initialized') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (rpc.method === 'tools/list') {
    return reply({
      tools: [
        {
          name: 'search_x_knowledge',
          description:
            'Search synced X likes, bookmarks, watchlist posts, quotes, threads, and X Articles in real time (read-only).',
          inputSchema: {
            type: 'object',
            properties: {
              q: { type: 'string', description: 'Search keywords (English or Chinese)' },
              collection: {
                type: 'string',
                description: 'Filter: all | like | bookmark | watchlist | article | starred',
              },
              tag: { type: 'string', description: 'Filter by tag name' },
              author: { type: 'string', description: 'Filter by X username' },
              limit: { type: 'number', description: 'Max results (default 15)' },
            },
          },
        },
        {
          name: 'get_x_post',
          description: 'Get full post detail, thread parts, quote context, and notes by Tweet ID.',
          inputSchema: {
            type: 'object',
            required: ['id'],
            properties: { id: { type: 'string' } },
          },
        },
        {
          name: 'list_x_tags',
          description: 'List all tags and post counts in the X knowledge base.',
          inputSchema: { type: 'object', properties: {} },
        },
        {
          name: 'get_x_stats',
          description: 'Get overview statistics of the live X knowledge base.',
          inputSchema: { type: 'object', properties: {} },
        },
      ],
    });
  }

  if (rpc.method === 'tools/call') {
    const name = String(rpc.params?.name ?? '');
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;

    if (name === 'search_x_knowledge') {
      const results = await queryPosts(env.DB, {
        q: typeof args.q === 'string' ? args.q : undefined,
        collection: typeof args.collection === 'string' ? args.collection : undefined,
        tag: typeof args.tag === 'string' ? args.tag : undefined,
        author: typeof args.author === 'string' ? args.author : undefined,
        limit: typeof args.limit === 'number' ? args.limit : 15,
      });
      return reply({
        content: [
          {
            type: 'text',
            text: JSON.stringify({ total: results.length, results }, null, 2),
          },
        ],
      });
    }

    if (name === 'get_x_post') {
      const id = String(args.id ?? '');
      const row = await env.DB.prepare('SELECT * FROM posts WHERE id = ?')
        .bind(id)
        .first<DbPostRow>();
      if (!row) {
        return reply({
          isError: true,
          content: [{ type: 'text', text: `Post ${id} not found.` }],
        });
      }
      return reply({
        content: [{ type: 'text', text: JSON.stringify(rowToDto(row), null, 2) }],
      });
    }

    if (name === 'list_x_tags' || name === 'get_x_stats') {
      const stats = await getStats(env.DB);
      return reply({
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              name === 'list_x_tags' ? { tags: stats.tags } : stats,
              null,
              2
            ),
          },
        ],
      });
    }

    return fail(-32601, `Unknown tool: ${name}`);
  }

  return fail(-32601, `Unsupported MCP method: ${rpc.method}`);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(req.url);
    const { pathname } = url;

    // Public health check
    if (pathname === '/api/health') {
      const countRow = await env.DB.prepare('SELECT COUNT(*) as c FROM posts').first<{
        c: number;
      }>();
      return json({
        ok: true,
        service: 'x-likes-search-cloud',
        version: '0.4.0',
        posts: countRow?.c ?? 0,
        authRequired: Boolean(env.XLIKES_API_TOKEN),
      });
    }

    // Protected API & Remote MCP routes
    if (pathname.startsWith('/api/') || pathname === '/mcp') {
      if (!isAuthorized(req, env)) {
        return json({ error: 'Unauthorized: invalid or missing Bearer token' }, 401);
      }

      if (pathname === '/mcp' && req.method === 'POST') {
        return handleMcpRequest(req, env);
      }

      if (pathname === '/api/stats' && req.method === 'GET') {
        return json(await getStats(env.DB));
      }

      if (pathname === '/api/tags' && req.method === 'GET') {
        const stats = await getStats(env.DB);
        return json({ tags: stats.tags });
      }

      if (pathname === '/api/posts' && req.method === 'GET') {
        const items = await queryPosts(env.DB, {
          q: url.searchParams.get('q') ?? undefined,
          collection: url.searchParams.get('collection') ?? undefined,
          tag: url.searchParams.get('tag') ?? undefined,
          author: url.searchParams.get('author') ?? undefined,
          limit: url.searchParams.get('limit')
            ? Number(url.searchParams.get('limit'))
            : undefined,
        });
        return json({ total: items.length, items });
      }

      if (pathname === '/api/sync/push' && req.method === 'POST') {
        const body = (await req.json()) as { posts?: CloudPostPayload[] };
        const list = Array.isArray(body.posts) ? body.posts : [];
        let added = 0;
        let updated = 0;
        for (const item of list) {
          if (!item?.id || !item?.text) continue;
          const res = await upsertPost(env.DB, item);
          if (res === 'added') added++;
          else updated++;
        }
        return json({ ok: true, added, updated, totalProcessed: added + updated });
      }

      if (pathname === '/api/capture/url' && req.method === 'POST') {
        const body = (await req.json()) as { url?: string; tag?: string };
        const rawUrl = body.url?.trim() ?? '';
        const match = rawUrl.match(
          /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)\/([A-Za-z0-9_]+)\/status\/(\d+)/i
        );
        if (!match) {
          return json({ error: 'Invalid X status URL' }, 400);
        }
        try {
          const payload = await fetchFxTwitterServerSide(match[2], match[1]);
          if (body.tag?.trim()) {
            payload.tags = Array.from(new Set([...(payload.tags ?? []), body.tag.trim()]));
          }
          const status = await upsertPost(env.DB, payload);
          return json({ ok: true, status, post: payload }, 201);
        } catch (err) {
          return json({ error: (err as Error).message }, 502);
        }
      }

      const postMatch = pathname.match(/^\/api\/posts\/([^/]+)$/);
      if (postMatch) {
        const postId = decodeURIComponent(postMatch[1]);
        if (req.method === 'GET') {
          const row = await env.DB.prepare('SELECT * FROM posts WHERE id = ?')
            .bind(postId)
            .first<DbPostRow>();
          if (!row) return json({ error: 'Not found' }, 404);
          return json(rowToDto(row));
        }
        if (req.method === 'PATCH') {
          const body = (await req.json()) as {
            isBookmarked?: boolean;
            note?: string | null;
            tags?: string[];
          };
          const row = await env.DB.prepare('SELECT * FROM posts WHERE id = ?')
            .bind(postId)
            .first<DbPostRow>();
          if (!row) return json({ error: 'Not found' }, 404);
          const dto = rowToDto(row);
          await upsertPost(env.DB, {
            ...dto,
            isBookmarked: body.isBookmarked ?? dto.isBookmarked,
            note: body.note !== undefined ? body.note : dto.note,
            tags: body.tags ?? dto.tags,
          });
          const updated = await env.DB.prepare('SELECT * FROM posts WHERE id = ?')
            .bind(postId)
            .first<DbPostRow>();
          return json(updated ? rowToDto(updated) : dto);
        }
        if (req.method === 'DELETE') {
          await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(postId).run();
          await env.DB.prepare('DELETE FROM posts_fts WHERE post_id = ?')
            .bind(postId)
            .run();
          return new Response(null, { status: 204, headers: CORS_HEADERS });
        }
      }

      return json({ error: 'API route not found' }, 404);
    }

    // Serve /app -> /app.html cleanly
    if (pathname === '/app' || pathname === '/app/') {
      const appUrl = new URL('/app.html', req.url);
      return env.ASSETS.fetch(new Request(appUrl.toString(), req));
    }

    // Fallback to static assets (/, /screenshots/*, etc.)
    return env.ASSETS.fetch(req);
  },
};
