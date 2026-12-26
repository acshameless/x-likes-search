import type { MediaItem, Post, QuotedPost, ThreadPart } from '@/types/models';
import { computeContentHash } from '@/utils/hash';
import { getTweetUrl } from '@/utils/cn';

const FXTWITTER_API_BASE = 'https://api.fxtwitter.com';
const X_STATUS_URL_REGEX =
  /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)\/([A-Za-z0-9_]+)\/status\/(\d+)/i;

interface FxTwitterPhoto {
  url?: string;
}

interface FxTwitterVideo {
  url?: string;
  thumbnail_url?: string;
  type?: string;
}

interface FxTwitterArticleBlock {
  text?: string;
  type?: string;
}

interface FxTwitterArticle {
  title?: string;
  preview_text?: string;
  cover_media?: {
    media_info?: {
      original_img_url?: string;
    };
  };
  content?: {
    blocks?: FxTwitterArticleBlock[];
  };
}

export interface FxTwitterTweet {
  id?: string;
  url?: string;
  text?: string;
  created_at?: string;
  created_timestamp?: number;
  lang?: string;
  replying_to?: string | null;
  replying_to_status?: string | null;
  author?: {
    id?: string;
    name?: string;
    screen_name?: string;
    avatar_url?: string;
  };
  media?: {
    photos?: FxTwitterPhoto[];
    videos?: FxTwitterVideo[];
  };
  quote?: FxTwitterTweet;
  article?: FxTwitterArticle;
}

interface FxTwitterResponse {
  code: number;
  message: string;
  tweet?: FxTwitterTweet;
}

export interface FxTwitterFetchResult {
  ok: boolean;
  status: number;
  post?: Post;
  rawTweet?: FxTwitterTweet;
  isArticle?: boolean;
  error?: string;
}

export interface ThreadFetchResult {
  ok: boolean;
  parts: ThreadPart[];
  post?: Post;
  error?: string;
}

export function parseXStatusUrl(
  url: string
): { username: string; tweetId: string } | null {
  const match = url.trim().match(X_STATUS_URL_REGEX);
  if (!match) return null;
  return {
    username: match[1],
    tweetId: match[2],
  };
}

function parseTimestamp(tweet: FxTwitterTweet): string | undefined {
  if (typeof tweet.created_timestamp === 'number' && tweet.created_timestamp > 0) {
    return new Date(tweet.created_timestamp * 1000).toISOString();
  }
  if (tweet.created_at) {
    const d = new Date(tweet.created_at);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  return undefined;
}

function extractMedia(tweet: FxTwitterTweet): MediaItem[] {
  const media: MediaItem[] = [];
  for (const photo of tweet.media?.photos ?? []) {
    if (photo.url) media.push({ type: 'photo', url: photo.url });
  }
  for (const video of tweet.media?.videos ?? []) {
    media.push({
      type: video.type === 'gif' ? 'gif' : 'video',
      url: video.url,
      previewUrl: video.thumbnail_url,
    });
  }
  const coverUrl = tweet.article?.cover_media?.media_info?.original_img_url;
  if (coverUrl && !media.some((m) => m.url === coverUrl)) {
    media.push({ type: 'photo', url: coverUrl });
  }
  return media;
}

function extractArticleText(article: FxTwitterArticle): string {
  const parts: string[] = [];
  if (article.title?.trim()) {
    parts.push(`# ${article.title.trim()}`);
  }
  const blocks = article.content?.blocks ?? [];
  if (blocks.length > 0) {
    const body = blocks
      .map((b) => b.text?.trim() ?? '')
      .filter(Boolean)
      .join('\n\n');
    if (body) parts.push(body);
  } else if (article.preview_text?.trim()) {
    parts.push(article.preview_text.trim());
  }
  return parts.join('\n\n').trim();
}

function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)]+/g) ?? [];
  return Array.from(new Set(matches));
}

function extractQuotedPost(quote?: FxTwitterTweet): QuotedPost | undefined {
  if (!quote) return undefined;
  const qText = (quote.text ?? '').trim();
  if (!qText && !quote.article) return undefined;
  const qUser = quote.author?.screen_name || 'unknown';
  const qName = quote.author?.name || qUser;
  return {
    id: quote.id,
    text: quote.article ? extractArticleText(quote.article) : qText,
    authorName: qName,
    authorUsername: qUser,
    createdAt: parseTimestamp(quote),
    media: extractMedia(quote),
    url: quote.id ? getTweetUrl(quote.id, qUser) : quote.url,
  };
}

export function normalizeFxTwitterTweet(
  tweet: FxTwitterTweet,
  fallbackId: string
): { post: Post; isArticle: boolean } {
  const id = tweet.id || fallbackId;
  const username = tweet.author?.screen_name || 'unknown';
  const authorName = tweet.author?.name || username;
  const authorId = tweet.author?.id || `user_${username.toLowerCase()}`;

  const isArticle = Boolean(tweet.article);
  const articleTitle = tweet.article?.title?.trim();
  const articleText = tweet.article ? extractArticleText(tweet.article) : '';
  const baseText = (tweet.text ?? '').trim();

  let fullText = articleText
    ? baseText && !articleText.includes(baseText)
      ? `${articleText}\n\n${baseText}`
      : articleText
    : baseText;

  const quote = extractQuotedPost(tweet.quote);

  if (!fullText) {
    fullText = `[Tweet ${id}]`;
  }

  const createdAt = parseTimestamp(tweet);
  const media = extractMedia(tweet);
  const urls = extractUrlsFromText(fullText);

  const post: Post = {
    id,
    text: fullText,
    author: {
      id: authorId,
      username,
      name: authorName,
      avatarUrl: tweet.author?.avatar_url,
    },
    createdAt,
    lang: tweet.lang,
    media,
    urls,
    contentHash: computeContentHash(`${id}:${fullText}`),
    rawData: tweet,
    isBookmarked: false,
    quote,
    isArticle,
    articleTitle,
  };

  return { post, isArticle };
}

export type FetchLike = typeof fetch;

export async function fetchTweetViaFxTwitter(
  tweetId: string,
  username = 'i',
  fetchImpl: FetchLike = fetch
): Promise<FxTwitterFetchResult> {
  const safeUser =
    username && username !== 'unknown' ? encodeURIComponent(username) : 'i';
  const endpoint = `${FXTWITTER_API_BASE}/${safeUser}/status/${encodeURIComponent(tweetId)}`;

  try {
    const res = await fetchImpl(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'XLikesSearch/0.3 (+https://xlikes.shameless.top)',
      },
    });

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          res.status === 404
            ? 'Tweet not found (deleted or protected account).'
            : res.status === 429
              ? 'FxTwitter rate limit reached. Please slow down.'
              : `FxTwitter API returned HTTP ${res.status}.`,
      };
    }

    const body = (await res.json()) as FxTwitterResponse;
    if (body.code !== 200 || !body.tweet) {
      return {
        ok: false,
        status: body.code || 500,
        error: body.message || 'FxTwitter returned empty tweet payload.',
      };
    }

    const { post, isArticle } = normalizeFxTwitterTweet(body.tweet, tweetId);
    return {
      ok: true,
      status: 200,
      post,
      rawTweet: body.tweet,
      isArticle,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: (err as Error).message || 'Network error calling FxTwitter API.',
    };
  }
}

/**
 * Reconstructs a self-reply Thread by walking `replying_to_status` upward
 * while the parent tweet belongs to the same author (cycle-safe, maxDepth=25).
 */
export async function fetchThreadViaFxTwitter(
  tweetId: string,
  username = 'i',
  fetchImpl: FetchLike = fetch,
  maxDepth = 25
): Promise<ThreadFetchResult> {
  const chain: Array<{ post: Post; raw: FxTwitterTweet }> = [];
  const visited = new Set<string>();

  let currentId: string | null | undefined = tweetId;
  let currentUser = username;
  let rootAuthorLower: string | null = null;

  while (currentId && !visited.has(currentId) && chain.length < maxDepth) {
    visited.add(currentId);
    const res = await fetchTweetViaFxTwitter(currentId, currentUser, fetchImpl);
    if (!res.ok || !res.post || !res.rawTweet) {
      if (chain.length === 0) {
        return { ok: false, parts: [], error: res.error };
      }
      break;
    }

    const authorLower = res.post.author.username.toLowerCase();
    if (!rootAuthorLower) {
      rootAuthorLower = authorLower;
    } else if (authorLower !== rootAuthorLower) {
      // Stop when climbing into a different author's parent tweet
      break;
    }

    chain.push({ post: res.post, raw: res.rawTweet });

    const parentId = res.rawTweet.replying_to_status;
    const parentUser = res.rawTweet.replying_to;
    if (
      parentId &&
      (!parentUser || parentUser.toLowerCase() === rootAuthorLower)
    ) {
      currentId = parentId;
      currentUser = res.post.author.username;
    } else {
      break;
    }
  }

  // Reverse into chronological order (1/N -> N/N)
  chain.reverse();
  const parts: ThreadPart[] = chain.map((c) => ({
    id: c.post.id,
    text: c.post.text,
    createdAt: c.post.createdAt,
    media: c.post.media,
  }));

  const target = chain[chain.length - 1].post;
  const combinedText =
    parts.length > 1
      ? parts.map((p, idx) => `${idx + 1}/${parts.length}\n${p.text}`).join('\n\n---\n\n')
      : target.text;

  const mergedMedia = Array.from(
    new Map(
      chain.flatMap((c) => c.post.media).map((m) => [m.url ?? Math.random().toString(), m])
    ).values()
  );

  const mergedPost: Post = {
    ...target,
    text: combinedText,
    media: mergedMedia,
    threadPosts: parts,
    contentHash: computeContentHash(`${target.id}:${combinedText}`),
  };

  return {
    ok: true,
    parts,
    post: mergedPost,
  };
}
