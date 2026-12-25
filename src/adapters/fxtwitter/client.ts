import type { MediaItem, Post } from '@/types/models';
import { computeContentHash } from '@/utils/hash';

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

interface FxTwitterTweet {
  id?: string;
  url?: string;
  text?: string;
  created_at?: string;
  created_timestamp?: number;
  lang?: string;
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
  isArticle?: boolean;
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

export function normalizeFxTwitterTweet(
  tweet: FxTwitterTweet,
  fallbackId: string
): { post: Post; isArticle: boolean } {
  const id = tweet.id || fallbackId;
  const username = tweet.author?.screen_name || 'unknown';
  const authorName = tweet.author?.name || username;
  const authorId = tweet.author?.id || `user_${username.toLowerCase()}`;

  const isArticle = Boolean(tweet.article);
  const articleText = tweet.article ? extractArticleText(tweet.article) : '';
  const baseText = (tweet.text ?? '').trim();

  let fullText = articleText
    ? baseText && !articleText.includes(baseText)
      ? `${articleText}\n\n${baseText}`
      : articleText
    : baseText;

  if (tweet.quote?.text) {
    const qUser = tweet.quote.author?.screen_name ?? 'unknown';
    fullText = `${fullText}\n\n> Quoting @${qUser}: ${tweet.quote.text.trim()}`.trim();
  }

  if (!fullText) {
    fullText = `[Tweet ${id}]`;
  }

  let createdAt: string | undefined;
  if (typeof tweet.created_timestamp === 'number' && tweet.created_timestamp > 0) {
    createdAt = new Date(tweet.created_timestamp * 1000).toISOString();
  } else if (tweet.created_at) {
    const d = new Date(tweet.created_at);
    if (!Number.isNaN(d.getTime())) {
      createdAt = d.toISOString();
    }
  }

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
  };

  return { post, isArticle };
}

export type FetchLike = typeof fetch;

/**
 * Fetches a single public X post or X Article via the open-source FxTwitter API.
 * Free, no API key required. Please respect polite rate limits.
 */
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
        'User-Agent': 'XLikesSearch/0.1 (+https://github.com/acshameless/x-likes-search)',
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
