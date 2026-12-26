import type { MediaItem, Post, QuotedPost } from '@/types/models';
import { computeContentHash } from '@/utils/hash';
import { getTweetUrl } from '@/utils/cn';

/**
 * Isolated DOM adapter for extracting currently loaded tweets (including embedded Quote Tweets)
 * on x.com / twitter.com. Progressive enhancement: never touches private GraphQL endpoints or cookies.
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

function extractEmbeddedQuote(article: Element): QuotedPost | undefined {
  const tweetTexts = Array.from(
    article.querySelectorAll('[data-testid="tweetText"]')
  );
  if (tweetTexts.length < 2) return undefined;

  // In X's DOM, the second [data-testid="tweetText"] inside an article belongs to the quoted tweet
  const quoteTextEl = tweetTexts[1];
  const quoteText = quoteTextEl.textContent?.trim() ?? '';
  if (!quoteText) return undefined;

  const quoteContainer = quoteTextEl.closest('div[role="link"], div[tabindex="0"]');
  const userNameBlock = quoteContainer?.querySelector('[data-testid="User-Name"]');
  const spans = userNameBlock ? Array.from(userNameBlock.querySelectorAll('span')) : [];
  const authorName = spans[0]?.textContent?.trim() || 'Unknown';
  const handleSpan = spans.find((s) => s.textContent?.trim().startsWith('@'));
  const authorUsername = handleSpan?.textContent?.trim().replace(/^@/, '') || 'unknown';

  const quoteLink = quoteContainer?.querySelector('a[href*="/status/"]');
  const href = quoteLink?.getAttribute('href') ?? '';
  const match = href.match(/\/([A-Za-z0-9_]+)\/status\/(\d+)/);

  return {
    id: match?.[2],
    text: quoteText,
    authorName,
    authorUsername: match?.[1] ?? authorUsername,
    media: [],
    url: match?.[2] ? getTweetUrl(match[2], match[1]) : undefined,
  };
}

export function extractTweetFromArticle(article: Element): Post | null {
  const timeEl = article.querySelector('time[datetime]');
  const statusLink =
    timeEl?.closest('a[href*="/status/"]') ??
    article.querySelector('a[href*="/status/"]');

  const href = statusLink?.getAttribute('href') ?? '';
  const match = href.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);
  if (!match) return null;

  const username = match[1];
  const tweetId = match[2];

  const textEl = article.querySelector('[data-testid="tweetText"]');
  const text = textEl?.textContent?.trim() ?? '';

  const userNameBlock = article.querySelector('[data-testid="User-Name"]');
  const displayName =
    userNameBlock?.querySelector('span')?.textContent?.trim() || username;
  const avatarImg = article.querySelector(
    'div[data-testid="Tweet-User-Avatar"] img'
  ) as HTMLImageElement | null;

  const createdAt = timeEl?.getAttribute('datetime') ?? undefined;

  const media: MediaItem[] = [];
  article.querySelectorAll('[data-testid="tweetPhoto"] img').forEach((img) => {
    const src = (img as HTMLImageElement).src;
    if (src) media.push({ type: 'photo', url: src });
  });
  if (article.querySelector('[data-testid="videoPlayer"]')) {
    media.push({ type: 'video' });
  }

  const urls: string[] = [];
  article.querySelectorAll('a[href^="http"]').forEach((a) => {
    const u = a.getAttribute('href');
    if (u && !u.includes('x.com') && !u.includes('twitter.com')) {
      urls.push(u);
    }
  });

  const quote = extractEmbeddedQuote(article);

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
    quote,
  };
}
