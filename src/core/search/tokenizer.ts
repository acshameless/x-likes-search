/**
 * Bilingual CJK + Latin tokenizer for MiniSearch & local vectorization.
 * - Latin / alphanumeric tokens (preserving hyphens like "GLP-1" and splitting sub-tokens)
 * - CJK characters tokenized into unigrams and overlapping bigrams so queries like
 *   "临床研发" or "替尔泊肽" match accurately without requiring a heavy dictionary.
 */

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/;
const TOKEN_SEGMENT_REGEX =
  /[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/g;

export function tokenizeBilingual(text: string): string[] {
  if (!text) return [];
  const tokens: string[] = [];
  const matches = text.match(TOKEN_SEGMENT_REGEX);
  if (!matches) return tokens;

  for (const segment of matches) {
    if (CJK_REGEX.test(segment)) {
      // Emit individual chars + bigrams for CJK runs
      for (let i = 0; i < segment.length; i++) {
        tokens.push(segment[i]);
        if (i < segment.length - 1) {
          tokens.push(segment.slice(i, i + 2));
        }
      }
    } else {
      const lower = segment.toLowerCase();
      tokens.push(lower);
      if (lower.includes('-') || lower.includes('_')) {
        for (const part of lower.split(/[-_]+/)) {
          if (part.length > 0 && part !== lower) {
            tokens.push(part);
          }
        }
      }
    }
  }

  return tokens;
}
