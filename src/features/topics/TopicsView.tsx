import React, { useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { aiService } from '@/core/ai/aiService';
import { repo } from '@/database/repositories';
import { useAppStore } from '@/stores/useAppStore';

export const TopicsView: React.FC = () => {
  const { tags, refreshAll, jumpToTagSearch, showToast } = useAppStore();
  const [newTag, setNewTag] = useState('');
  const [classifying, setClassifying] = useState(false);

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTag.trim();
    if (!trimmed) return;
    await repo.ensureTag(trimmed, false);
    setNewTag('');
    await refreshAll();
    showToast(`标签 #${trimmed} 已创建`);
  };

  const handleBatchAutoClassify = async () => {
    setClassifying(true);
    try {
      const posts = await repo.getAllEnrichedPosts();
      let count = 0;
      for (const item of posts) {
        if (!item.post.aiExtraction) {
          await aiService.classify(item.post.id);
          count++;
        }
      }
      await refreshAll();
      showToast(`已为 ${count} 条帖子完成主题自动分类`);
    } catch (err) {
      showToast(`自动分类失败: ${(err as Error).message}`);
    } finally {
      setClassifying(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold">主题分类与标签</h2>
          <p className="text-[11px] text-slate-500">
            点击任意标签即可跳转到对应筛选结果
          </p>
        </div>
        <button
          type="button"
          onClick={handleBatchAutoClassify}
          disabled={classifying}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {classifying ? '分类中...' : '一键自动分类'}
        </button>
      </div>

      {/* Add new tag */}
      <form onSubmit={handleCreateTag} className="flex gap-1.5">
        <input
          type="text"
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          placeholder="新建个人标签，例如：GLP-1、宏观、Agent"
          className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700"
        >
          <Plus className="h-3.5 w-3.5" />
          添加
        </button>
      </form>

      {/* Tags list */}
      <div className="space-y-1.5">
        {tags.map((tag) => (
          <div
            key={tag.id}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => jumpToTagSearch(tag.name)}
              className="flex flex-1 items-center gap-2 text-left"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: tag.color }}
              />
              <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                #{tag.name}
              </span>
              {tag.isAuto && (
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                  自动
                </span>
              )}
              <span className="ml-auto text-xs text-slate-400">
                {tag.count} 篇
              </span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await repo.deleteTag(tag.id);
                await refreshAll();
              }}
              className="ml-2 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
              title="删除标签"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        {tags.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-800">
            还没有任何标签。你可以手动创建，或点击「一键自动分类」。
          </div>
        )}
      </div>
    </div>
  );
};
