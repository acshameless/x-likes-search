import type { EnrichedPost } from '@/types/models';
import { formatShortDate, getTweetUrl } from '@/utils/cn';

/**
 * Formats a single post (including X Article, Thread parts, Quote context, and personal note)
 * into clean Markdown for export or reading.
 */
export function formatPostAsMarkdown(item: EnrichedPost): string {
  const { post, tags, note } = item;
  const url = getTweetUrl(post.id, post.author.username);
  const title =
    post.articleTitle ||
    (post.threadPosts && post.threadPosts.length > 1
      ? `Thread by @${post.author.username} (${post.threadPosts.length} posts)`
      : `Post by @${post.author.username}`);

  const lines: string[] = [
    `# ${title}`,
    '',
    `- **Author**: ${post.author.name} (@${post.author.username})`,
    `- **Date**: ${formatShortDate(post.createdAt)}`,
    `- **Source**: ${url}`,
    `- **Tweet ID**: \`${post.id}\``,
  ];

  if (tags.length > 0) {
    lines.push(`- **Tags**: ${tags.map((t) => `#${t.name}`).join(' ')}`);
  }

  lines.push('', '---', '');

  if (post.threadPosts && post.threadPosts.length > 1) {
    post.threadPosts.forEach((part, idx) => {
      lines.push(`### ${idx + 1}/${post.threadPosts!.length}`, '', part.text, '');
      for (const m of part.media) {
        if (m.url && m.type === 'photo') lines.push(`![](${m.url})`, '');
      }
    });
  } else {
    lines.push(post.text, '');
    for (const m of post.media) {
      if (m.url && m.type === 'photo') lines.push(`![](${m.url})`, '');
    }
  }

  if (post.quote) {
    lines.push(
      '## Quoted Post',
      '',
      `> **${post.quote.authorName} (@${post.quote.authorUsername})**${post.quote.url ? ` — ${post.quote.url}` : ''}`,
      '>',
      ...post.quote.text.split('\n').map((l) => `> ${l}`),
      ''
    );
  }

  if (note?.content) {
    lines.push('## Personal Note', '', note.content, '');
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Packages selected search results into a structured Markdown prompt bundle
 * ready to paste directly into Antigravity, Claude, ChatGPT, or Cline.
 */
export function formatBundleForAI(
  items: EnrichedPost[],
  query?: string
): string {
  const header = [
    '# X Knowledge Context Bundle',
    '',
    `- **Exported**: ${new Date().toISOString()}`,
    `- **Items**: ${items.length}`,
    ...(query?.trim() ? [`- **Search Query**: \`${query.trim()}\``] : []),
    '',
    '> Please analyze the following curated X posts/threads/articles. Cite original `@username` and Tweet ID / URL for every claim.',
    '',
    '---',
    '',
  ];

  const sections = items.map((item, idx) => {
    const { post, tags, note } = item;
    const url = getTweetUrl(post.id, post.author.username);
    const parts = [
      `## [${idx + 1}] ${post.articleTitle ? `${post.articleTitle} — ` : ''}@${post.author.username} (${formatShortDate(post.createdAt)})`,
      `- URL: ${url}`,
      ...(tags.length ? [`- Tags: ${tags.map((t) => `#${t.name}`).join(' ')}`] : []),
      '',
      post.text,
    ];

    if (post.quote) {
      parts.push(
        '',
        `> **Quoted @${post.quote.authorUsername}**: ${post.quote.text}`
      );
    }
    if (note?.content) {
      parts.push('', `**My Note**: ${note.content}`);
    }
    return parts.join('\n');
  });

  return [...header, sections.join('\n\n---\n\n')].join('\n');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a SingleFile-compatible semantic HTML document that can be uploaded directly
 * to `clip.shameless.top` (`acshameless/ai-blog-pipeline` -> `posts/<timestamp>.html`).
 */
export function formatPostAsClipHtml(item: EnrichedPost): string {
  const { post, tags, note } = item;
  const url = getTweetUrl(post.id, post.author.username);
  const savedDate = new Date().toUTCString();
  const title =
    post.articleTitle ||
    (post.threadPosts && post.threadPosts.length > 1
      ? `Thread by @${post.author.username}`
      : `Post by @${post.author.username}`);

  const paragraphs = post.text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('\n');

  const imagesHtml = post.media
    .filter((m) => m.type === 'photo' && m.url)
    .map((m) => `<figure><img src="${escapeHtml(m.url!)}" alt="" /></figure>`)
    .join('\n');

  const quoteHtml = post.quote
    ? `<blockquote><p><strong>${escapeHtml(post.quote.authorName)} (@${escapeHtml(post.quote.authorUsername)})</strong></p><p>${escapeHtml(post.quote.text).replace(/\n/g, '<br/>')}</p></blockquote>`
    : '';

  const noteHtml = note?.content
    ? `<section><h2>Personal Note</h2><p>${escapeHtml(note.content).replace(/\n/g, '<br/>')}</p></section>`
    : '';

  return `<!doctype html>
<!--
 Page saved with SingleFile
 url: ${url}
 saved date: ${savedDate}
-->
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <meta name="author" content="${escapeHtml(post.author.name)} (@${escapeHtml(post.author.username)})" />
  <style>body{max-width:740px;margin:40px auto;padding:0 20px;font-family:-apple-system,sans-serif;line-height:1.7;color:#1e293b}blockquote{border-left:3px solid #3b82f6;padding-left:14px;color:#475569}img{max-width:100%;border-radius:8px}</style>
</head>
<body>
  <article>
    <h1>${escapeHtml(title)}</h1>
    <p><small>Author: ${escapeHtml(post.author.name)} (@${escapeHtml(post.author.username)}) · Date: ${escapeHtml(formatShortDate(post.createdAt))} · <a href="${escapeHtml(url)}">Original on X</a>${tags.length ? ` · ${tags.map((t) => `#${escapeHtml(t.name)}`).join(' ')}` : ''}</small></p>
    ${paragraphs}
    ${imagesHtml}
    ${quoteHtml}
    ${noteHtml}
  </article>
</body>
</html>`;
}

/**
 * Pushes a clean SingleFile-header HTML snapshot directly to `clip.shameless.top`
 * via the GitHub Contents API (`acshameless/ai-blog-pipeline` -> `posts/<ts>.html`).
 */
export async function pushToClipArchive(
  item: EnrichedPost,
  repoSlug: string,
  githubToken: string
): Promise<{ path: string; htmlUrl: string }> {
  if (!githubToken.trim()) {
    throw new Error('请先在「更多 → 设置/导出」中填写 GitHub Token，或使用下方「下载 .clip.html」。');
  }
  const cleanRepo = repoSlug.trim() || 'acshameless/ai-blog-pipeline';
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}-${pad(now.getUTCHours())}-${pad(now.getUTCMinutes())}-${pad(now.getUTCSeconds())}`;
  const filePath = `posts/${stamp}-x-${item.post.id}.html`;
  const html = formatPostAsClipHtml(item);

  const bytes = new TextEncoder().encode(html);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const contentBase64 = btoa(binary);

  const res = await fetch(
    `https://api.github.com/repos/${cleanRepo}/contents/${filePath}`,
    {
      method: 'PUT',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${githubToken.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `clip: archive X post ${item.post.id} (@${item.post.author.username})`,
        content: contentBase64,
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`推送到 ${cleanRepo} 失败 (HTTP ${res.status})`);
  }

  return {
    path: filePath,
    htmlUrl: `https://clip.shameless.top/${filePath}`,
  };
}

/**
 * Formats an EnrichedPost as a concise atomic memory note ready for Nowledge Mem.
 */
export function formatForNowledgeMem(item: EnrichedPost): string {
  const { post, tags, note } = item;
  const url = getTweetUrl(post.id, post.author.username);
  return [
    `**${post.articleTitle || `X Post by @${post.author.username}`}** (${formatShortDate(post.createdAt)})`,
    '',
    post.text,
    ...(post.quote
      ? ['', `> Quoted @${post.quote.authorUsername}: ${post.quote.text}`]
      : []),
    ...(note?.content ? ['', `**Note**: ${note.content}`] : []),
    '',
    `Source: ${url}${tags.length ? ` | Tags: ${tags.map((t) => `#${t.name}`).join(' ')}` : ''}`,
  ].join('\n');
}
