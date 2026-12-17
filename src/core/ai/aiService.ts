import { getSettings } from '@/core/settings/settingsService';
import { computeLocalEmbedding } from '@/core/search/vector';
import { SearchService, searchService } from '@/core/search/searchService';
import { KnowledgeRepository, repo } from '@/database/repositories';
import type { AIAnswer, AIExtraction, SearchResult } from '@/types/models';
import { getTweetUrl } from '@/utils/cn';

const LOCAL_TOPIC_RULES: Array<{ topic: string; keywords: RegExp }> = [
  { topic: 'AI', keywords: /\b(ai|llm|agent|rag|mcp|gpt|claude|gemini|embedding|transformer)\b|大模型|智能体/i },
  { topic: '生物医药', keywords: /\b(glp-1|adc|biotech|fda|clinical|orr|pfs)\b|临床|医药|靶点|替尔泊肽|新药|减重/i },
  { topic: '投资', keywords: /\b(stock|ipo|bd|valuation|macro|etf|earnings)\b|投资|股票|估值|宏观|财报/i },
  { topic: '云计算', keywords: /\b(aws|azure|gcp|kubernetes|k8s|docker|cloudflare|serverless)\b|云计算/i },
  { topic: '开发', keywords: /\b(typescript|python|react|rust|devops|chrome|indexeddb|api|wxt)\b|开发|架构|编程/i },
];

export class AIService {
  constructor(
    private readonly repository: KnowledgeRepository = repo,
    private readonly search: SearchService = searchService
  ) {}

  async embed(text: string): Promise<{ vector: number[]; model: string }> {
    const settings = await getSettings();

    if (
      settings.ai.mode !== 'local' &&
      settings.ai.useRemoteEmbeddings &&
      settings.ai.apiKey.trim()
    ) {
      const baseUrl = settings.ai.baseUrl.replace(/\/+$/, '');
      const res = await fetch(`${baseUrl}/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.ai.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: settings.ai.embeddingModel || 'text-embedding-3-small',
          input: text.slice(0, 8000),
        }),
      });

      if (!res.ok) {
        throw new Error(`Embedding API failed (${res.status}).`);
      }

      const data = (await res.json()) as {
        data?: Array<{ embedding: number[] }>;
      };
      const vector = data.data?.[0]?.embedding;
      if (vector && vector.length > 0) {
        return {
          vector,
          model: settings.ai.embeddingModel || 'text-embedding-3-small',
        };
      }
    }

    return {
      vector: computeLocalEmbedding(text),
      model: 'local-hash-256',
    };
  }

  async indexAllEmbeddings(): Promise<{ indexed: number; model: string }> {
    const items = await this.repository.getAllEnrichedPosts();
    let indexed = 0;
    let modelName = 'local-hash-256';

    for (const item of items) {
      const text = [
        item.post.text,
        item.post.author.username,
        item.tags.map((t) => t.name).join(' '),
        item.note?.content ?? '',
      ]
        .filter(Boolean)
        .join('\n');

      const { vector, model } = await this.embed(text);
      modelName = model;
      await this.repository.saveEmbedding({
        postId: item.post.id,
        vector,
        model,
        updatedAt: new Date().toISOString(),
      });
      indexed++;
    }

    return { indexed, model: modelName };
  }

  async semanticSearch(query: string, limit = 20): Promise<SearchResult[]> {
    const { vector } = await this.embed(query);
    return this.search.search(query, { mode: 'hybrid', limit }, vector);
  }

  async classify(postId: string): Promise<AIExtraction> {
    const item = await this.repository.getEnrichedPost(postId);
    if (!item) {
      throw new Error(`Post ${postId} not found.`);
    }

    const settings = await getSettings();
    let extraction: AIExtraction;

    if (settings.ai.mode !== 'local' && settings.ai.apiKey.trim()) {
      extraction = await this.classifyWithRemoteLLM(
        item.post.text,
        settings.ai.baseUrl,
        settings.ai.apiKey,
        settings.ai.chatModel
      );
    } else {
      extraction = this.classifyLocally(item.post.text);
    }

    await this.repository.saveAIExtraction(postId, extraction);
    return extraction;
  }

  async chat(query: string, topK = 8): Promise<AIAnswer> {
    const results = await this.semanticSearch(query, topK);
    const citations = results.map((r) => ({
      postId: r.post.id,
      username: r.post.author.username,
      authorName: r.post.author.name,
      snippet: r.post.text.slice(0, 140),
      url: getTweetUrl(r.post.id, r.post.author.username),
    }));

    const settings = await getSettings();
    if (
      settings.ai.mode !== 'local' &&
      settings.ai.apiKey.trim() &&
      results.length > 0
    ) {
      const contextBlock = results
        .map(
          (r, i) =>
            `[${i + 1}] TweetID: ${r.post.id} | Author: @${r.post.author.username} | Date: ${r.post.createdAt ?? 'Unknown'}\nContent: ${r.post.text}${r.note ? `\nUser Note: ${r.note.content}` : ''}`
        )
        .join('\n\n');

      const answer = await this.callChatCompletion(
        settings.ai.baseUrl,
        settings.ai.apiKey,
        settings.ai.chatModel,
        [
          {
            role: 'system',
            content:
              'You are X Likes Search AI Assistant. Answer the user question strictly based on the provided liked tweets. Always cite Tweet IDs like [1] (TweetID: ...) so the user can trace every claim back to the original post. Reply in the same language as the user query.',
          },
          {
            role: 'user',
            content: `Question: ${query}\n\nLiked Tweets Context:\n${contextBlock}`,
          },
        ]
      );

      return {
        answer,
        citations,
        model: settings.ai.chatModel,
        createdAt: new Date().toISOString(),
      };
    }

    // Local extractive summary fallback (zero external API cost)
    if (results.length === 0) {
      return {
        answer:
          '未在本地点赞知识库中找到与该问题高度相关的帖子。你可以先导入 X Archive 或使用网页采集添加更多点赞记录。',
        citations: [],
        model: 'local-extractive',
        createdAt: new Date().toISOString(),
      };
    }

    const bulletPoints = results
      .slice(0, 5)
      .map(
        (r, i) =>
          `${i + 1}. **@${r.post.author.username}** (${r.post.createdAt?.slice(0, 10) ?? '日期未知'}): ${r.post.text.slice(0, 160)}${r.post.text.length > 160 ? '…' : ''} [Tweet ${r.post.id}]`
      )
      .join('\n');

    return {
      answer: `已基于本地混合检索（未配置远程 LLM API Key，当前使用本地摘要模式）为你找到 **${results.length}** 条相关点赞：\n\n${bulletPoints}\n\n> 提示：在 Settings 中配置 OpenAI-compatible API Key 后，即可启用深度 RAG 问答与研究报告生成。`,
      citations,
      model: 'local-extractive',
      createdAt: new Date().toISOString(),
    };
  }

  async summarize(postIds: string[]): Promise<string> {
    const enriched = (
      await Promise.all(postIds.map((id) => this.repository.getEnrichedPost(id)))
    ).filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (enriched.length === 0) {
      return '# 研究报告\n\n未选择任何帖子。';
    }

    const settings = await getSettings();
    if (settings.ai.mode !== 'local' && settings.ai.apiKey.trim()) {
      const context = enriched
        .map(
          (item, idx) =>
            `[${idx + 1}] @${item.post.author.username} (${item.post.createdAt ?? 'Unknown'}) ${getTweetUrl(item.post.id, item.post.author.username)}\n${item.post.text}`
        )
        .join('\n\n');

      return this.callChatCompletion(
        settings.ai.baseUrl,
        settings.ai.apiKey,
        settings.ai.chatModel,
        [
          {
            role: 'system',
            content:
              'Synthesize the selected X liked posts into a clean, structured Markdown research report with Key Takeaways, Themes, Different Perspectives, and clickable source links with Tweet IDs.',
          },
          { role: 'user', content: context },
        ]
      );
    }

    // Local Markdown report generator
    const lines = [
      '# X Likes 研究报告',
      '',
      `生成时间: ${new Date().toISOString()} | 帖子数量: ${enriched.length}`,
      '',
      '## 核心摘录与溯源',
      '',
      ...enriched.map(
        (item, idx) =>
          `### ${idx + 1}. @${item.post.author.username} (${item.post.createdAt?.slice(0, 10) ?? 'Unknown'})\n\n${item.post.text}\n\n- 原帖链接: ${getTweetUrl(item.post.id, item.post.author.username)}\n- Tweet ID: \`${item.post.id}\`${item.note ? `\n- 个人笔记: ${item.note.content}` : ''}\n`
      ),
    ];
    return lines.join('\n');
  }

  private classifyLocally(text: string): AIExtraction {
    const topics: string[] = [];
    for (const rule of LOCAL_TOPIC_RULES) {
      if (rule.keywords.test(text)) {
        topics.push(rule.topic);
      }
    }
    if (topics.length === 0) topics.push('其他');

    const hashtags = Array.from(
      new Set((text.match(/#([\w\u4e00-\u9fff-]+)/g) ?? []).map((h) => h.slice(1)))
    );

    return {
      summary: text.slice(0, 120) + (text.length > 120 ? '…' : ''),
      topics,
      entities: hashtags.slice(0, 6),
      key_points: [text.slice(0, 100)],
      importance: topics.length >= 2 ? 4 : 3,
      extractedAt: new Date().toISOString(),
    };
  }

  private async classifyWithRemoteLLM(
    text: string,
    baseUrl: string,
    apiKey: string,
    model: string
  ): Promise<AIExtraction> {
    const raw = await this.callChatCompletion(baseUrl, apiKey, model, [
      {
        role: 'system',
        content:
          'Extract structured knowledge from the tweet as pure JSON with keys: summary (string), topics (string[]), entities (string[]), key_points (string[]), importance (integer 1-5). Return ONLY valid JSON.',
      },
      { role: 'user', content: text },
    ]);

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return this.classifyLocally(text);
    }

    try {
      const parsed = JSON.parse(jsonMatch[0]) as Partial<AIExtraction>;
      return {
        summary: parsed.summary || text.slice(0, 120),
        topics: Array.isArray(parsed.topics) && parsed.topics.length ? parsed.topics : ['其他'],
        entities: Array.isArray(parsed.entities) ? parsed.entities : [],
        key_points: Array.isArray(parsed.key_points) ? parsed.key_points : [],
        importance:
          typeof parsed.importance === 'number'
            ? Math.min(5, Math.max(1, Math.round(parsed.importance)))
            : 3,
        extractedAt: new Date().toISOString(),
      };
    } catch {
      return this.classifyLocally(text);
    }
  }

  private async callChatCompletion(
    baseUrl: string,
    apiKey: string,
    model: string,
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  ): Promise<string> {
    const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages,
        temperature: 0.2,
      }),
    });

    if (!res.ok) {
      throw new Error(`AI Chat API failed (${res.status}).`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content?.trim() ?? '';
  }
}

export const aiService = new AIService();
