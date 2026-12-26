import React, { useState } from 'react';
import {
  BookOpen,
  Brain,
  Copy,
  Download,
  ExternalLink,
  Send,
  X,
} from 'lucide-react';
import {
  formatForNowledgeMem,
  formatPostAsClipHtml,
  formatPostAsMarkdown,
  pushToClipArchive,
} from '@/core/integrations/exporters';
import { useAppStore } from '@/stores/useAppStore';
import type { EnrichedPost } from '@/types/models';
import { formatShortDate, getTweetUrl } from '@/utils/cn';

interface ReaderModalProps {
  item: EnrichedPost;
  onClose: () => void;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const ReaderModal: React.FC<ReaderModalProps> = ({ item, onClose }) => {
  const { settings, showToast } = useAppStore();
  const [pushing, setPushing] = useState(false);

  const { post, tags, note } = item;
  const tweetUrl = getTweetUrl(post.id, post.author.username);
  const title =
    post.articleTitle ||
    (post.threadPosts && post.threadPosts.length > 1
      ? `Thread · @${post.author.username} (${post.threadPosts.length} 条)`
      : `@${post.author.username}`);

  const handleCopyMd = async () => {
    await navigator.clipboard.writeText(formatPostAsMarkdown(item));
    showToast('已复制纯净 Markdown');
  };

  const handleDownloadMd = () => {
    downloadBlob(
      formatPostAsMarkdown(item),
      `x-${post.author.username}-${post.id}.md`,
      'text/markdown;charset=utf-8'
    );
    showToast('已导出 Markdown 文件');
  };

  const handlePushClip = async () => {
    const token = settings.integrations?.clipGithubToken?.trim();
    const repoSlug =
      settings.integrations?.clipGithubRepo?.trim() ||
      'acshameless/ai-blog-pipeline';

    if (!token) {
      downloadBlob(
        formatPostAsClipHtml(item),
        `x-${post.id}.clip.html`,
        'text/html;charset=utf-8'
      );
      showToast('未配置 GitHub Token，已导出 SingleFile 格式 .clip.html');
      return;
    }

    setPushing(true);
    try {
      const res = await pushToClipArchive(item, repoSlug, token);
      showToast(`已推送到 clip.shameless.top (${res.path})`);
    } catch (err) {
      showToast(`推送失败: ${(err as Error).message}`);
    } finally {
      setPushing(false);
    }
  };

  const handleCopyNowledge = async () => {
    await navigator.clipboard.writeText(formatForNowledgeMem(item));
    showToast('已复制为 Nowledge Mem 原子记忆格式');
  };

  return (
    <div
      data-testid="reader-modal"
      className="fixed inset-0 z-50 flex flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-1.5">
          <BookOpen className="h-4 w-4 shrink-0 text-blue-500" />
          <span className="truncate text-xs font-semibold">纯净阅读器</span>
        </div>
        <div className="flex items-center gap-1">
          <a
            href={tweetUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            原帖 <ExternalLink className="h-3 w-3" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Action Strip */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 bg-slate-50 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/60">
        <button
          type="button"
          onClick={handleCopyMd}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
        >
          <Copy className="h-3 w-3" /> 复制 MD
        </button>
        <button
          type="button"
          onClick={handleDownloadMd}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
        >
          <Download className="h-3 w-3" /> 导出 .md
        </button>
        <button
          type="button"
          onClick={handlePushClip}
          disabled={pushing}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Send className="h-3 w-3" />
          {pushing ? '推送中...' : '推至 clip.shameless.top'}
        </button>
        <button
          type="button"
          onClick={handleCopyNowledge}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 font-medium text-white hover:bg-indigo-700"
        >
          <Brain className="h-3 w-3" /> Nowledge Mem
        </button>
      </div>

      {/* Article / Thread Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <h1 className="text-base font-bold leading-snug">{title}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>
            {post.author.name} (@{post.author.username})
          </span>
          <span>·</span>
          <span>{formatShortDate(post.createdAt)}</span>
          {tags.map((t) => (
            <span
              key={t.id}
              className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-slate-800"
            >
              #{t.name}
            </span>
          ))}
        </div>

        <div className="mt-4 space-y-4 text-sm leading-7 text-slate-800 dark:text-slate-200">
          {post.threadPosts && post.threadPosts.length > 1 ? (
            post.threadPosts.map((part, idx) => (
              <div
                key={part.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div className="mb-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  {idx + 1} / {post.threadPosts!.length}
                </div>
                <p className="whitespace-pre-wrap">{part.text}</p>
              </div>
            ))
          ) : (
            <p className="whitespace-pre-wrap">{post.text}</p>
          )}

          {post.media
            .filter((m) => m.type === 'photo' && m.url)
            .map((m) => (
              <img
                key={m.url}
                src={m.url}
                alt=""
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800"
              />
            ))}

          {post.quote && (
            <blockquote className="rounded-xl border-l-4 border-blue-500 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                引用 {post.quote.authorName} (@{post.quote.authorUsername})
              </div>
              <p className="mt-1 whitespace-pre-wrap">{post.quote.text}</p>
            </blockquote>
          )}

          {note?.content && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-200">
              <div className="font-semibold">个人笔记</div>
              <p className="mt-1 whitespace-pre-wrap">{note.content}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
