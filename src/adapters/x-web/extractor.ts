import type { MediaItem, Post } from '@/types/models';
import { computeContentHash } from '@/utils/hash';

/**
 * Isolated DOM adapter for extracting currently loaded tweets on x.com / twitter.com.
 * Progressive enhancement: never touches private GraphQL endpoints or cookies.
 */
export function extractTweetsFromDocument(doc: Document): Post[] {
  const articles = doc.querySelectorAll('article[data-testid="tweet"]');
  const posts: Post[] = [];
  const seenIds = new Set<string>();

  articles.forEach((article) => {
    const post = extractTweetFromArticle(article);
    if (post && !seenIds.has(post.id)) {
      seenIds.add(post.id);
      posts.push(post);
    }
  });

  return posts;
}

export function extractTweetFromArticle(article: Element): Post | null {
  // Locate the status link & timestamp: <a href="/username/status/12345"><time datetime="...">
  const timeEl = article.querySelector('time[datetime]');
  const statusLink =
    timeEl?.closest('a[href*="/status/"]') ??
    article.querySelector('a[href*="/status/"]');

  const href = statusLink?.getAttribute('href') ?? '';
  const match = href.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);
  if (!match) return null;

  const username = match[1];
  const tweetId = match[2];

  // Text
  const textEl = article.querySelector('[data-testid="tweetText"]');
  const text = textEl?.textContent?.trim() ?? '';

  // Author display name & avatar
  const userNameBlock = article.querySelector('[data-testid="User-Name"]');
  const displayName =
    userNameBlock?.querySelector('span')?.textContent?.trim() || username;
  const avatarImg = article.querySelector(
    'div[data-testid="Tweet-User-Avatar"] img'
  ) as HTMLImageElement | null;

  // Created at
  const createdAt = timeEl?.getAttribute('datetime') ?? undefined;

  // Media
  const media: MediaItem[] = [];
  article.querySelectorAll('[data-testid="tweetPhoto"] img').forEach((img) => {
    const src = (img as HTMLImageElement).src;
    if (src) media.push({ type: 'photo', url: src });
  });
  if (article.querySelector('[data-testid="videoPlayer"]')) {
    media.push({ type: 'video' });
  }

  // External URLs
  const urls: string[] = [];
  article.querySelectorAll('a[href^="http"]').forEach((a) => {
    const u = a.getAttribute('href');
    if (u && !u.includes('x.com') && !u.includes('twitter.com')) {
      urls.push(u);
    }
  });

  return {
    id: tweetId,
    text: text || `[Tweet ${tweetId}]`,
    author: {
      id: `user_${username.toLowerCase()}`,
      username,
      name: displayName,
      avatarUrl: avatarImg?.src,
    },
    createdAt,
    media,
    urls: Array.from(new Set(urls)),
    contentHash: computeContentHash(`${tweetId}:${text}`),
    isBookmarked: false,
  };
}
