import type { MediaItem, Post } from '@/types/models';
import { computeContentHash } from '@/utils/hash';

const X_API_BASE = 'https://api.x.com/2';

interface XApiUser {
  id: string;
  username: string;
  name: string;
  profile_image_url?: string;
}

interface XApiMedia {
  media_key: string;
  type: 'photo' | 'video' | 'animated_gif';
  url?: string;
  preview_image_url?: string;
}

interface XApiTweet {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  conversation_id?: string;
  lang?: string;
  attachments?: {
    media_keys?: string[];
  };
  entities?: {
    urls?: Array<{ expanded_url?: string; url?: string }>;
  };
}

interface XApiLikedTweetsResponse {
  data?: XApiTweet[];
  includes?: {
    users?: XApiUser[];
    media?: XApiMedia[];
  };
  meta?: {
    result_count?: number;
    next_token?: string;
  };
}

export interface XApiPageResult {
  posts: Post[];
  nextToken?: string;
  rateLimitRemaining?: number;
}

export async function fetchCurrentXUser(
  accessToken: string
): Promise<XApiUser> {
  const res = await fetch(
    `${X_API_BASE}/users/me?user.fields=profile_image_url`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    throw new Error(`X API /users/me failed (${res.status}).`);
  }

  const json = (await res.json()) as { data?: XApiUser };
  if (!json.data) {
    throw new Error('X API /users/me returned empty user data.');
  }
  return json.data;
}

export async function fetchLikedTweetsPage(
  userId: string,
  accessToken: string,
  paginationToken?: string,
  maxResults = 100
): Promise<XApiPageResult> {
  const url = new URL(`${X_API_BASE}/users/${encodeURIComponent(userId)}/liked_tweets`);
  url.searchParams.set('max_results', String(Math.min(100, Math.max(5, maxResults))));
  url.searchParams.set(
    'expansions',
    'author_id,attachments.media_keys'
  );
  url.searchParams.set(
    'tweet.fields',
    'created_at,conversation_id,lang,entities,attachments'
  );
  url.searchParams.set('user.fields', 'name,username,profile_image_url');
  url.searchParams.set('media.fields', 'type,url,preview_image_url');

  if (paginationToken) {
    url.searchParams.set('pagination_token', paginationToken);
  }

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 429) {
    const reset = res.headers.get('x-rate-limit-reset');
    throw new Error(
      `X API rate limit reached.${reset ? ` Resets at ${new Date(Number(reset) * 1000).toLocaleTimeString()}.` : ''}`
    );
  }

  if (!res.ok) {
    throw new Error(`X API liked_tweets failed (${res.status}).`);
  }

  const body = (await res.json()) as XApiLikedTweetsResponse;
  const usersById = new Map((body.includes?.users ?? []).map((u) => [u.id, u]));
  const mediaByKey = new Map(
    (body.includes?.media ?? []).map((m) => [m.media_key, m])
  );

  const posts: Post[] = (body.data ?? []).map((tweet) => {
    const author = tweet.author_id ? usersById.get(tweet.author_id) : undefined;
    const media: MediaItem[] = (tweet.attachments?.media_keys ?? [])
      .map((key) => mediaByKey.get(key))
      .filter((m): m is XApiMedia => Boolean(m))
      .map((m) => ({
        type: m.type === 'animated_gif' ? 'gif' : m.type,
        url: m.url ?? m.preview_image_url,
        previewUrl: m.preview_image_url,
      }));

    const urls = (tweet.entities?.urls ?? [])
      .map((u) => u.expanded_url ?? u.url)
      .filter((u): u is string => Boolean(u));

    return {
      id: tweet.id,
      text: tweet.text,
      author: {
        id: author?.id ?? tweet.author_id ?? 'unknown',
        username: author?.username ?? 'unknown',
        name: author?.name ?? 'Unknown',
        avatarUrl: author?.profile_image_url,
      },
      createdAt: tweet.created_at,
      conversationId: tweet.conversation_id,
      lang: tweet.lang,
      media,
      urls,
      contentHash: computeContentHash(`${tweet.id}:${tweet.text}`),
      rawData: tweet,
      isBookmarked: false,
    };
  });

  const remainingHeader = res.headers.get('x-rate-limit-remaining');
  return {
    posts,
    nextToken: body.meta?.next_token,
    rateLimitRemaining: remainingHeader ? Number(remainingHeader) : undefined,
  };
}
