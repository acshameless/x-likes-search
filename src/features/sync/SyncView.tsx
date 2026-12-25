import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  FileArchive,
  Globe,
  Link2,
  RefreshCw,
  Sparkles,
  Unlink,
  XCircle,
} from 'lucide-react';
import { syncService } from '@/core/sync/syncService';
import { useAppStore } from '@/stores/useAppStore';
import type { Post } from '@/types/models';

export const SyncView: React.FC = () => {
  const { syncStatus, syncJobs, stats, refreshAll, showToast, setActiveTab } =
    useAppStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [xUrl, setXUrl] = useState('');
  const [needsHydration, setNeedsHydration] = useState(0);
  const [hydrateProgress, setHydrateProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void syncService.countPostsNeedingHydration().then(setNeedsHydration);
  }, [stats]);

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!xUrl.trim()) return;
    setBusy('fxtwitter');
    try {
      const res = await syncService.importFromUrl(xUrl.trim());
      setXUrl('');
      await refreshAll();
      showToast(
        res.isArticle
          ? 'X Article 长文抓取入库成功！'
          : `帖子抓取完成（新增 ${res.added}，更新 ${res.updated}）`
      );
    } catch (err) {
      showToast(`抓取失败: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const handleHydrateMetadata = async () => {
    setBusy('hydrate');
    setHydrateProgress('准备补全...');
    try {
      const res = await syncService.hydrateMissingMetadata({
        limit: 30,
        delayMs: 250,
        onProgress: (done, total) => setHydrateProgress(`补全中 ${done}/${total}...`),
      });
      await refreshAll();
      showToast(
        `元数据补全完成：成功 ${res.hydrated}，跳过/失败 ${res.failed}${res.remaining > 0 ? `，剩余 ${res.remaining}` : ''}`
      );
    } catch (err) {
      showToast(`补全失败: ${(err as Error).message}`);
    } finally {
      setBusy(null);
      setHydrateProgress(null);
    }
  };

  const handleArchiveUpload = async (file?: File) => {
    if (!file) return;
    setBusy('archive');
    try {
      const res = await syncService.importArchive(file);
      await refreshAll();
      showToast(
        `Archive 导入完成：新增 ${res.added} 条，更新 ${res.updated} 条（跳过 ${res.skipped} 条）`
      );
    } catch (err) {
      showToast(`导入失败: ${(err as Error).message}`);
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConnectX = async () => {
    setBusy('connect');
    try {
      const user = await syncService.connect();
      await refreshAll();
      showToast(`已连接 X 账号 @${user.username}`);
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnectX = async () => {
    await syncService.disconnect();
    await refreshAll();
    showToast('已断开 X API 授权');
  };

  const handleApiSync = async (mode: 'incremental' | 'full') => {
    setBusy(mode);
    try {
      const res =
        mode === 'incremental'
          ? await syncService.syncLatest()
          : await syncService.syncAll();
      await refreshAll();
      showToast(
        `同步完成：新增 ${res.added}，更新 ${res.updated}${res.inactive > 0 ? `，标记取消点赞 ${res.inactive}` : ''}`
      );
    } catch (err) {
      showToast(`同步失败: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const handleWebCapture = async () => {
    setBusy('web');
    try {
      if (typeof chrome === 'undefined' || !chrome.tabs) {
        throw new Error('请在 Chrome 扩展环境中使用网页采集。');
      }
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id || !tab.url?.match(/^https:\/\/(x|twitter)\.com\//)) {
        throw new Error('请先打开 x.com 的 Likes 页面再点击采集。');
      }

      const response = (await chrome.tabs.sendMessage(tab.id, {
        type: 'EXTRACT_CURRENT_PAGE',
      })) as { posts?: Post[] } | undefined;

      const posts = response?.posts ?? [];
      if (posts.length === 0) {
        showToast('当前页面未检测到已加载的帖子，请先滚动页面加载点赞列表。');
        return;
      }

      const res = await syncService.ingestWebCapturedPosts(posts);
      await refreshAll();
      showToast(`网页采集完成：新增 ${res.added} 条，更新 ${res.updated} 条`);
    } catch (err) {
      showToast(`网页采集失败: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 0. FxTwitter Instant URL / X Article Capture & Hydration */}
      <section className="rounded-xl border border-indigo-200/80 bg-white p-3.5 dark:border-indigo-900/50 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-indigo-500" />
          FxTwitter 快速抓取与元数据补全（免费免 Key）
        </div>
        <p className="mt-1 text-xs text-slate-500">
          粘贴任意公开 X 帖子或 <strong>X Article 长文</strong> 链接即可直接抓取完整正文、作者与媒体；也可用于免费补全 Archive 导入后缺失的作者与时间。
        </p>

        <form onSubmit={handleImportUrl} className="mt-2.5 flex gap-1.5">
          <input
            type="url"
            data-testid="fxtwitter-url-input"
            value={xUrl}
            onChange={(e) => setXUrl(e.target.value)}
            placeholder="https://x.com/username/status/..."
            className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            data-testid="fxtwitter-import-btn"
            disabled={busy !== null || !xUrl.trim()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy === 'fxtwitter' ? '抓取中...' : '抓取入库'}
          </button>
        </form>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <span className="text-[11px] text-slate-500">
            待补全作者/时间的历史记录：<strong>{needsHydration}</strong> 条
          </span>
          <button
            type="button"
            data-testid="fxtwitter-hydrate-btn"
            onClick={handleHydrateMetadata}
            disabled={busy !== null || needsHydration === 0}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-300"
          >
            {hydrateProgress ?? '补全元数据 (每次最多 30 条)'}
          </button>
        </div>
      </section>

      {/* 1. X Archive Import */}
      <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <FileArchive className="h-4 w-4 text-emerald-500" />
          1. X Archive 历史档案导入（推荐首版导入）
        </div>
        <p className="mt-1 text-xs text-slate-500">
          支持直接上传 X 官方下载的 <code>.zip</code> 档案、<code>data/like.js</code> 或 JSON 文件，自动按 Tweet ID 去重。
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,.js,.json"
          onChange={(e) => void handleArchiveUpload(e.target.files?.[0])}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy !== null}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 py-4 text-xs font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:text-slate-300"
        >
          <CloudDownload className="h-4 w-4" />
          {busy === 'archive' ? '正在解析并写入 IndexedDB...' : '点击选择 X Archive ZIP / like.js'}
        </button>
      </section>

      {/* 2. X API Sync */}
      <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Link2 className="h-4 w-4 text-blue-500" />
            2. X API 正式同步（OAuth 2.0 PKCE）
          </div>
          {syncStatus.connected && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              @{syncStatus.username ?? '已连接'}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          使用只读权限 <code>tweet.read users.read like.read offline.access</code>，支持增量同步与安全全量校验。
        </p>

        {!syncStatus.connected ? (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={handleConnectX}
              disabled={busy !== null}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy === 'connect' ? '授权中...' : '连接 X 账号'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              配置 Client ID
            </button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleApiSync('incremental')}
              disabled={busy !== null}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {busy === 'incremental' ? '增量同步中...' : '增量同步最新点赞'}
            </button>
            <button
              type="button"
              onClick={() => void handleApiSync('full')}
              disabled={busy !== null}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              {busy === 'full' ? '全量校验中...' : '全量校验'}
            </button>
            <button
              type="button"
              onClick={handleDisconnectX}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <Unlink className="h-3.5 w-3.5" />
              断开
            </button>
          </div>
        )}
      </section>

      {/* 3. Web Capture */}
      <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Globe className="h-4 w-4 text-cyan-500" />
          3. Web Capture 网页采集补充
        </div>
        <p className="mt-1 text-xs text-slate-500">
          在 X 的 Likes 页面滚动加载后，一键提取当前可见帖子并写入本地数据库（不读取或上传任何 Cookie）。
        </p>
        <button
          type="button"
          onClick={handleWebCapture}
          disabled={busy !== null}
          className="mt-3 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-700"
        >
          {busy === 'web' ? '正在采集当前页面...' : '采集当前 X 页面已加载帖子'}
        </button>
      </section>

      {/* Sync Jobs History */}
      <section className="space-y-2">
        <div className="text-xs font-medium text-slate-500">最近同步记录</div>
        {syncJobs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400 dark:border-slate-800">
            暂无同步记录
          </div>
        ) : (
          <div className="space-y-1.5">
            {syncJobs.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  {job.status === 'completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-red-500" />
                  )}
                  <div>
                    <span className="font-medium uppercase">{job.source}</span>
                    <span className="ml-1.5 text-slate-400">({job.mode})</span>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  +{job.addedCount} / ~{job.updatedCount}
                  {job.error && (
                    <div className="max-w-[160px] truncate text-red-500">
                      {job.error}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
