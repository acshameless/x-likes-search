import React, { useRef, useState } from 'react';
import {
  Cpu,
  Download,
  KeyRound,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { aiService } from '@/core/ai/aiService';
import { getDefaultRedirectUri } from '@/core/auth/oauth';
import { dataService } from '@/core/data/dataService';
import { useAppStore } from '@/stores/useAppStore';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, refreshAll, showToast } = useAppStore();
  const [clientId, setClientId] = useState(settings.xApi.clientId);
  const [aiMode, setAiMode] = useState(settings.ai.mode);
  const [baseUrl, setBaseUrl] = useState(settings.ai.baseUrl);
  const [apiKey, setApiKey] = useState(settings.ai.apiKey);
  const [chatModel, setChatModel] = useState(settings.ai.chatModel);
  const [embeddingModel, setEmbeddingModel] = useState(
    settings.ai.embeddingModel
  );
  const [useRemoteEmbeddings, setUseRemoteEmbeddings] = useState(
    settings.ai.useRemoteEmbeddings
  );
  const [cloudUrl, setCloudUrl] = useState(
    settings.integrations?.cloudSyncUrl ?? 'https://xlikes.shameless.top'
  );
  const [cloudToken, setCloudToken] = useState(
    settings.integrations?.cloudSyncToken ?? ''
  );
  const [clipRepo, setClipRepo] = useState(
    settings.integrations?.clipGithubRepo ?? 'acshameless/ai-blog-pipeline'
  );
  const [clipToken, setClipToken] = useState(
    settings.integrations?.clipGithubToken ?? ''
  );
  const [indexing, setIndexing] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const defaultRedirect = getDefaultRedirectUri();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      xApi: {
        ...settings.xApi,
        clientId: clientId.trim(),
      },
      ai: {
        mode: aiMode,
        baseUrl: baseUrl.trim() || 'https://api.openai.com/v1',
        apiKey: apiKey.trim(),
        chatModel: chatModel.trim() || 'gpt-4o-mini',
        embeddingModel: embeddingModel.trim() || 'text-embedding-3-small',
        useRemoteEmbeddings,
      },
      integrations: {
        cloudSyncUrl: cloudUrl.trim() || 'https://xlikes.shameless.top',
        cloudSyncToken: cloudToken.trim(),
        clipGithubRepo: clipRepo.trim() || 'acshameless/ai-blog-pipeline',
        clipGithubToken: clipToken.trim(),
        nowledgeMemUrl:
          settings.integrations?.nowledgeMemUrl ?? 'http://127.0.0.1:14242',
        nowledgeMemToken: settings.integrations?.nowledgeMemToken ?? '',
      },
    });
  };

  const handleRebuildVectors = async () => {
    setIndexing(true);
    try {
      const res = await aiService.indexAllEmbeddings();
      await refreshAll();
      showToast(`已重建 ${res.indexed} 条向量索引 (${res.model})`);
    } catch (err) {
      showToast(`重建向量失败: ${(err as Error).message}`);
    } finally {
      setIndexing(false);
    }
  };

  const handleRestore = async (file?: File) => {
    if (!file) return;
    try {
      const res = await dataService.restore(file);
      await refreshAll();
      showToast(`恢复成功：${res.posts} 篇帖子，${res.tags} 个标签`);
    } catch (err) {
      showToast(`恢复失败: ${(err as Error).message}`);
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSave} className="space-y-4">
        {/* X API Settings */}
        <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <KeyRound className="h-4 w-4 text-blue-500" />
            X API OAuth 2.0 (PKCE)
          </div>
          <div>
            <label className="block text-[11px] text-slate-500">
              OAuth 2.0 Client ID (Public Client, 无需 App Secret)
            </label>
            <input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="在 X Developer Portal 获取 Client ID"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="rounded bg-slate-50 p-2 text-[10px] text-slate-500 dark:bg-slate-950">
            Callback URL: <code className="break-all">{defaultRedirect}</code>
          </div>
        </section>

        {/* AI Settings */}
        <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Cpu className="h-4 w-4 text-indigo-500" />
            AI 混合模式配置
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-xs">
            {(['hybrid', 'local', 'remote'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAiMode(m)}
                className={`rounded-lg border py-1.5 font-medium ${
                  aiMode === m
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-500 dark:border-slate-700'
                }`}
              >
                {m === 'hybrid' ? '混合模式' : m === 'local' ? '纯本地' : '远程 API'}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[11px] text-slate-500">
              OpenAI-Compatible Base URL
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-500">API Key</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-... (仅保存在本地浏览器私有存储)"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500">Chat 模型</label>
              <input
                type="text"
                value={chatModel}
                onChange={(e) => setChatModel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500">Embedding 模型</label>
              <input
                type="text"
                value={embeddingModel}
                onChange={(e) => setEmbeddingModel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={useRemoteEmbeddings}
              onChange={(e) => setUseRemoteEmbeddings(e.target.checked)}
            />
            使用远程 Embedding API（默认使用零成本本地向量）
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              保存配置
            </button>
            <button
              type="button"
              onClick={handleRebuildVectors}
              disabled={indexing}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              {indexing ? '重建中...' : '重建本地向量索引'}
            </button>
          </div>
        </section>

        {/* Cloud Sync & clip.shameless.top Integration */}
        <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-sm font-semibold">
            云端工作台与 Remote MCP 同步 (Cloudflare D1)
          </div>
          <p className="text-[11px] text-slate-500">
            配置后，点击顶部云朵图标即可把本地点赞、书签、长文与笔记同步到 <code>xlikes.shameless.top/app</code> 大屏工作台和实时 <code>/mcp</code> 端点。
          </p>
          <div>
            <label className="block text-[11px] text-slate-500">Cloud Worker 地址</label>
            <input
              type="text"
              value={cloudUrl}
              onChange={(e) => setCloudUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500">Cloud Sync Token</label>
            <input
              type="password"
              value={cloudToken}
              onChange={(e) => setCloudToken(e.target.value)}
              placeholder="填入你的 XLIKES_API_TOKEN"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="border-t border-slate-100 pt-2.5 text-sm font-semibold dark:border-slate-800">
            clip.shameless.top 知识库直推（可选）
          </div>
          <p className="text-[11px] text-slate-500">
            填写 GitHub Fine-grained PAT 后，可在阅读器中一键将 X Article / Thread 推送到你的 R2 归档流水线；不填也可免费导出 <code>.clip.html</code>。
          </p>
          <div>
            <label className="block text-[11px] text-slate-500">GitHub 仓库</label>
            <input
              type="text"
              value={clipRepo}
              onChange={(e) => setClipRepo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500">GitHub Token (仅本地保存)</label>
            <input
              type="password"
              value={clipToken}
              onChange={(e) => setClipToken(e.target.value)}
              placeholder="github_pat_..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
          >
            保存知识库配置
          </button>
        </section>
      </form>

      {/* Data Export & MCP Snapshot */}
      <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <Terminal className="h-4 w-4 text-emerald-500" />
          数据导出、备份与 MCP 快照
        </div>
        <p className="text-[11px] text-slate-500">
          导出 JSON 快照至 <code>~/.x-likes-search/snapshot.json</code>，即可通过本地只读 MCP Server 供 Cline / AgentDesk / Claude Desktop 检索。
        </p>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={async () =>
              triggerDownload(
                await dataService.exportJSON(),
                'x-likes-snapshot.json'
              )
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            导出 JSON / MCP 快照
          </button>
          <button
            type="button"
            onClick={async () =>
              triggerDownload(
                await dataService.exportMarkdown(),
                'x-likes-export.md'
              )
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            导出 Markdown
          </button>
          <button
            type="button"
            onClick={async () =>
              triggerDownload(await dataService.exportCSV(), 'x-likes-export.csv')
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            导出 CSV
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            恢复 JSON 备份
          </button>
        </div>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".json"
          onChange={(e) => void handleRestore(e.target.files?.[0])}
          className="hidden"
        />

        <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <button
            type="button"
            onClick={async () => {
              if (!confirm('确定要清空所有本地点赞、标签和笔记吗？建议先导出 JSON 备份。')) {
                return;
              }
              await dataService.clearAll();
              await refreshAll();
              showToast('本地数据已清空');
            }}
            className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline"
          >
            <Trash2 className="h-3.5 w-3.5" />
            清空全部本地数据
          </button>
        </div>
      </section>
    </div>
  );
};
