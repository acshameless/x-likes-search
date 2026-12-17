import React, { useState } from 'react';
import { ExternalLink, FileText, Send, Sparkles } from 'lucide-react';
import { aiService } from '@/core/ai/aiService';
import { useAppStore } from '@/stores/useAppStore';
import type { AIAnswer } from '@/types/models';

interface ChatTurn {
  question: string;
  answer: AIAnswer;
}

const PRESET_PROMPTS = [
  '我最近点赞过哪些关于 GLP-1 或生物医药的临床进展？',
  '总结我收藏的 AI Agent 与 MCP 架构相关观点',
  '我最近关注的核心技术趋势是什么？',
];

export const AIChatView: React.FC = () => {
  const showToast = useAppStore((s) => s.showToast);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [reportMd, setReportMd] = useState<string | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setInput('');
    try {
      const answer = await aiService.chat(trimmed);
      setHistory((prev) => [...prev, { question: trimmed, answer }]);
    } catch (err) {
      showToast(`AI 问答失败: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateReport = async (postIds: string[]) => {
    if (postIds.length === 0) return;
    setLoading(true);
    try {
      const md = await aiService.summarize(postIds);
      setReportMd(md);
    } catch (err) {
      showToast(`生成报告失败: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/50 p-3 text-xs text-indigo-900 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200">
        <div className="flex items-center gap-1.5 font-semibold">
          <Sparkles className="h-3.5 w-3.5" />
          AI 知识库问答（RAG + 逐条溯源）
        </div>
        <p className="mt-1 text-[11px] opacity-80">
          支持本地混合检索摘要（免费）与 OpenAI-compatible 远程 LLM 深度问答。回答始终附带原帖链接与 Tweet ID。
        </p>
      </div>

      {/* Preset prompts */}
      {history.length === 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500">试试这样问：</div>
          {PRESET_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => void ask(p)}
              className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {/* Conversation turns */}
      <div className="space-y-3">
        {history.map((turn, idx) => (
          <div key={idx} className="space-y-2">
            <div className="ml-6 rounded-xl bg-blue-600 px-3 py-2 text-xs text-white">
              {turn.question}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-slate-200">
                {turn.answer.answer}
              </div>

              {turn.answer.citations.length > 0 && (
                <div className="mt-3 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">
                      溯源原帖 ({turn.answer.citations.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleGenerateReport(
                          turn.answer.citations.map((c) => c.postId)
                        )
                      }
                      className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <FileText className="h-3 w-3" />
                      整理为 Markdown 报告
                    </button>
                  </div>
                  <div className="space-y-1">
                    {turn.answer.citations.map((c) => (
                      <a
                        key={c.postId}
                        href={c.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-600 hover:bg-blue-50 hover:text-blue-600 dark:bg-slate-800/70 dark:text-slate-300"
                      >
                        <span className="truncate">
                          <strong>@{c.username}</strong>: {c.snippet}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Generated Markdown Report */}
      {reportMd && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <span>Markdown 研究报告</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(reportMd);
                showToast('Markdown 报告已复制到剪贴板');
              }}
              className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] text-white"
            >
              复制 Markdown
            </button>
          </div>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
            {reportMd}
          </pre>
        </div>
      )}

      {/* Input form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
        className="flex gap-1.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="向你的 X 点赞知识库提问..."
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {loading ? '...' : '提问'}
        </button>
      </form>
    </div>
  );
};
