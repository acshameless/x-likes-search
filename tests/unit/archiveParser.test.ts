import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  parseXArchiveFile,
  parseXArchiveLikesText,
} from '@/adapters/x-archive/parser';

describe('X Archive parser', () => {
  it('parses window.YTD.like.part0 JS format and deduplicates tweet IDs', () => {
    const raw = `window.YTD.like.part0 = [
      {
        "like": {
          "tweetId": "111",
          "fullText": "Hello GLP-1 https://example.com/a",
          "expandedUrl": "https://twitter.com/biotech/status/111"
        }
      },
      {
        "like": {
          "tweetId": "111",
          "fullText": "Duplicate tweet",
          "expandedUrl": "https://twitter.com/biotech/status/111"
        }
      },
      {
        "like": {
          "tweetId": "222",
          "fullText": "Anonymous archive entry",
          "expandedUrl": "https://twitter.com/i/web/status/222"
        }
      }
    ];`;

    const res = parseXArchiveLikesText(raw, 'data/like.js');
    expect(res.posts).toHaveLength(2);
    expect(res.skipped).toBe(1);
    expect(res.posts[0].author.username).toBe('biotech');
    expect(res.posts[0].urls).toContain('https://example.com/a');
    expect(res.posts[1].author.username).toBe('unknown');
  });

  it('unpacks data/like.js from an uploaded ZIP archive', async () => {
    const zip = new JSZip();
    zip.file(
      'data/like.js',
      `window.YTD.like.part0 = [{"like":{"tweetId":"999","fullText":"ZIP archive tweet","expandedUrl":"https://x.com/technology/status/999"}}]`
    );
    const blob = await zip.generateAsync({ type: 'blob' });
    const parsed = await parseXArchiveFile(blob, 'twitter-archive.zip');

    expect(parsed.posts).toHaveLength(1);
    expect(parsed.posts[0].id).toBe('999');
    expect(parsed.posts[0].author.username).toBe('technology');
  });
});
