import React, { useEffect, useState } from 'react';
import { ListPlus, Play, Trash2, Users } from 'lucide-react';
import { repo } from '@/database/repositories';
import { useAppStore } from '@/stores/useAppStore';
import type { WatchlistSource } from '@/types/models';

export const WatchlistView: React.FC = () => {
  const showToast = useAppStore((s) => s.showToast);
  const [items, setItems] = useState<WatchlistSource[]>([]);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [tagName, setTagName] = useState('');
  const [kind, setKind] = useState<'profile' | 'list'>('profile');

  const load = async () => {
    setItems(await repo.listWatchlists());
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;
    const cleanTarget = target.trim();
    const detectedKind: 'profile' | 'list' = cleanTarget.includes('/lists/')
      ? 'list'
      : kind;
    const cleanName =
      name.trim() ||
      (detectedKind === 'profile'
        ? `@${cleanTarget.replace(/^@/, '')}`
        : 'X List 专题');
    await repo.saveWatchlist({
      name: cleanName,
      kind: detectedKind,
      target: cleanTarget,
      tagName: tagName.trim() || cleanName.replace(/^@/, ''),
    });
    setName('');
    setTarget('');
    setTagName('');
    await load();
    showToast(`已添加专题追踪：${cleanName}`);
  };

  const handleSyncSource = async (item: WatchlistSource) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      showToast('请在 Chrome 扩展中启动专题追踪');
      return;
    }
    const url =
      item.kind === 'list'
        ? item.target.startsWith('http')
          ? item.target
          : `https://x.com/i/lists/${item.target}`
        : item.target.startsWith('http')
          ? item.target
          : `https://x.com/${item.target.replace(/^@/, '')}`;

    const res = (await chrome.runtime.sendMessage({
      type: 'START_AUTO_BROWSE_LIKES',
      target: 'url',
      url,
      mode: 'incremental',
      autoTag: item.tagName,
      label: item.name,
    })) as { ok?: boolean; error?: string } | undefined;

    if (!res?.ok) {
      showToast(res?.error || '启动专题同步失败');
    } else {
      await repo.markWatchlistSynced(item.id);
      await load();
      showToast(`已开始自动同步「${item.name}」（自动打标签 #${item.tagName}）`);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <Users className="h-4 w-4 text-blue-500" />
          大 V / X List 专题库追踪
        </div>
        <p className="mt-1 text-xs text-slate-500">
          添加重点关注的行业博主或 X List，点击同步会自动滚屏抓取并打上专属专题标签。
        </p>

        <form onSubmit={handleAdd} className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setKind('profile')}
              className={`rounded-lg border py-1.5 font-medium ${
                kind === 'profile'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 text-slate-500 dark:border-slate-700'
              }`}
            >
              追踪大 V 主页
            </button>
            <button
              type="button"
              onClick={() => setKind('list')}
              className={`rounded-lg border py-1.5 font-medium ${
                kind === 'list'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 text-slate-500 dark:border-slate-700'
              }`}
            >
              追踪 X List
            </button>
          </div>

          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={
              kind === 'profile'
                ? '输入用户名，例如 karpathy 或 @biotech'
                : '粘贴 X List 链接，例如 https://x.com/i/lists/123456'
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="专题名称（可选）"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={tagName}
              onChange={(e) => setTagName(e.target.value)}
              placeholder="自动标签（如 生物医药）"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <button
            type="submit"
            disabled={!target.trim()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
          >
            <ListPlus className="h-3.5 w-3.5" />
            添加到专题追踪
          </button>
        </form>
      </div>

      {/* Saved Watchlists */}
      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <span className="truncate">{item.name}</span>
                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-600 dark:bg-blue-950/60 dark:text-blue-300">
                  #{item.tagName}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-400">
                {item.kind === 'profile' ? `@${item.target}` : item.target}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleSyncSource(item)}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700"
              >
                <Play className="h-3 w-3 fill-current" />
                同步
              </button>
              <button
                type="button"
                onClick={async () => {
                  await repo.deleteWatchlist(item.id);
                  await load();
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}

        {items.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-800">
            还没有添加任何追踪源。添加一个你常看的行业大 V 或 X List 试试吧！
          </div>
        )}
      </div>
    </div>
  );
};
