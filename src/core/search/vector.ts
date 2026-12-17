import { tokenizeBilingual } from '@/core/search/tokenizer';

const LOCAL_VECTOR_DIM = 256;

function hashToken(token: string): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Lightweight, deterministic 256-dim L2-normalized local feature hashing embedding.
 * Runs 100% offline in browser Service Workers & Node with zero model download.
 * Used as the default local mode or fallback when remote embeddings are not enabled.
 */
export function computeLocalEmbedding(text: string): number[] {
  const vec = new Float32Array(LOCAL_VECTOR_DIM);
  const tokens = tokenizeBilingual(text);

  for (const tok of tokens) {
    const h = hashToken(tok);
    const idx = h % LOCAL_VECTOR_DIM;
    const sign = (h & 1) === 0 ? 1 : -1;
    // Weight bigrams and longer English terms higher than single CJK chars
    const weight = tok.length >= 2 ? 1.5 : 0.7;
    vec[idx] += sign * weight;
  }

  return normalizeVector(Array.from(vec));
}

export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) return vec;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
