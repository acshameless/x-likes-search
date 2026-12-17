import JSZip from 'jszip';
import type { Post } from '@/types/models';
import { computeContentHash } from '@/utils/hash';

interface RawArchiveLikeEntry {
  like?: {
    tweetId?: string;
    fullText?: string;
    expandedUrl?: string;
  };
  tweetId?: string;
  fullText?: string;
  expandedUrl?: string;
}

export interface ParsedArchiveResult {
  posts: Post[];
  skipped: number;
  sourceFile: string;
}

/**
 * Extracts a username from an X/Twitter status URL if present.
 * Note: Archive URLs are often https://twitter.com/i/web/status/<id>, which has no username.
 */
function extractUsernameFromUrl(url?: string): string | null {
  if (!url) return null;
  const match = url.match(/(?:twitter\.com|x\.com)\/([A-Za-z0-9_]{1,30})\/status\/\d+/i);
  if (!match) return null;
  const candidate = match[1];
  if (candidate.toLowerCase() === 'i' || candidate.toLowerCase() === 'web') {
    return null;
  }
  return candidate;
}

function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)]+/g) ?? [];
  return Array.from(new Set(matches));
}

/**
 * Parses raw text of X archive `like.js` (e.g. `window.YTD.like.part0 = [...]`)
 * or plain JSON array of like objects.
 */
export function parseXArchiveLikesText(
  rawText: string,
  sourceFile = 'like.js'
): ParsedArchiveResult {
  const trimmed = rawText.trim();
  const assignmentIndex = trimmed.indexOf('=');
  let jsonStr = trimmed;

  // Handle `window.YTD.like.part0 = [...]`
  if (trimmed.startsWith('window.YTD') && assignmentIndex !== -1) {
    jsonStr = trimmed.slice(assignmentIndex + 1).trim();
    if (jsonStr.endsWith(';')) {
      jsonStr = jsonStr.slice(0, -1).trim();
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(
      `Failed to parse ${sourceFile}: ${(err as Error).message}`
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`Expected an array of likes in ${sourceFile}.`);
  }

  const posts: Post[] = [];
  const seenIds = new Set<string>();
  let skipped = 0;

  for (const raw of parsed as RawArchiveLikeEntry[]) {
    const entry = raw.like ?? raw;
    const tweetId = entry?.tweetId?.trim();
    if (!tweetId || seenIds.has(tweetId)) {
      skipped++;
      continue;
    }
    seenIds.add(tweetId);

    const text = (entry.fullText ?? '').trim();
    const username = extractUsernameFromUrl(entry.expandedUrl) ?? 'unknown';
    const urls = extractUrlsFromText(text);
    if (entry.expandedUrl && !urls.includes(entry.expandedUrl)) {
      urls.push(entry.expandedUrl);
    }

    posts.push({
      id: tweetId,
      text: text || `[Tweet ${tweetId}]`,
      author: {
        id: username !== 'unknown' ? `user_${username.toLowerCase()}` : 'unknown',
        username,
        name: username !== 'unknown' ? username : 'Unknown Author',
      },
      media: [],
      urls,
      contentHash: computeContentHash(`${tweetId}:${text}`),
      rawData: entry,
      isBookmarked: false,
    });
  }

  return { posts, skipped, sourceFile };
}

/**
 * Parses an uploaded X Archive `.zip` file, `like.js`, or `.json` file.
 */
export async function parseXArchiveFile(
  file: File | Blob,
  fileName = 'archive.zip'
): Promise<ParsedArchiveResult> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.js') || lower.endsWith('.json') || lower.endsWith('.txt')) {
    const text = await file.text();
    return parseXArchiveLikesText(text, fileName);
  }

  // Treat as ZIP
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  // Locate like.js or likes.js inside archive (commonly data/like.js)
  const candidates = Object.keys(zip.files).filter((path) =>
    /(^|\/)likes?\.js$/i.test(path) || /(^|\/)likes?\.json$/i.test(path)
  );

  if (candidates.length === 0) {
    throw new Error(
      'Could not find data/like.js or like.json inside the uploaded ZIP archive.'
    );
  }

  // Merge if multiple part files exist
  const allPosts: Post[] = [];
  const seen = new Set<string>();
  let totalSkipped = 0;

  for (const path of candidates) {
    const content = await zip.files[path].async('string');
    const result = parseXArchiveLikesText(content, path);
    totalSkipped += result.skipped;
    for (const post of result.posts) {
      if (!seen.has(post.id)) {
        seen.add(post.id);
        allPosts.push(post);
      }
    }
  }

  return {
    posts: allPosts,
    skipped: totalSkipped,
    sourceFile: candidates.join(', '),
  };
}
