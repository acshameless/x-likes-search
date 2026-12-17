import type { EnrichedPost, LikeStatus } from '@/types/models';

export interface ParsedFilters {
  author?: string;
  after?: string;       // post createdAt >= date
  before?: string;      // post createdAt <= date
  likedAfter?: string;  // like likedAt >= date
  likedBefore?: string; // like likedAt <= date
  tags: string[];
  hasImages?: boolean;
  hasVideo?: boolean;
  hasLinks?: boolean;
  hasNotes?: boolean;
  status?: LikeStatus;
}

export type BooleanExpr =
  | { type: 'term'; value: string; exact: boolean }
  | { type: 'not'; expr: BooleanExpr }
  | { type: 'and'; left: BooleanExpr; right: BooleanExpr }
  | { type: 'or'; left: BooleanExpr; right: BooleanExpr };

export interface ParsedQuery {
  raw: string;
  filters: ParsedFilters;
  expr: BooleanExpr | null;
  positiveTerms: string[];
}

type Token =
  | { type: 'LPAREN' }
  | { type: 'RPAREN' }
  | { type: 'AND' }
  | { type: 'OR' }
  | { type: 'NOT' }
  | { type: 'PHRASE'; value: string }
  | { type: 'WORD'; value: string };

const FILTER_REGEX =
  /^(author|after|before|liked_after|liked_before|has|tag|status):(.+)$/i;

function lexQuery(input: string): { tokens: Token[]; filters: ParsedFilters } {
  const filters: ParsedFilters = { tags: [] };
  const tokens: Token[] = [];

  let i = 0;
  const len = input.length;

  while (i < len) {
    // Skip whitespace
    if (/\s/.test(input[i])) {
      i++;
      continue;
    }

    if (input[i] === '(') {
      tokens.push({ type: 'LPAREN' });
      i++;
      continue;
    }

    if (input[i] === ')') {
      tokens.push({ type: 'RPAREN' });
      i++;
      continue;
    }

    if (input[i] === '"') {
      i++;
      let phrase = '';
      while (i < len && input[i] !== '"') {
        phrase += input[i++];
      }
      if (i < len && input[i] === '"') i++;
      if (phrase.trim()) {
        tokens.push({ type: 'PHRASE', value: phrase.trim() });
      }
      continue;
    }

    // Read contiguous non-space, non-paren token
    let start = i;
    while (i < len && !/\s/.test(input[i]) && input[i] !== '(' && input[i] !== ')') {
      i++;
    }
    const word = input.slice(start, i);

    if (word === 'AND') {
      tokens.push({ type: 'AND' });
      continue;
    }
    if (word === 'OR') {
      tokens.push({ type: 'OR' });
      continue;
    }
    if (word === 'NOT') {
      tokens.push({ type: 'NOT' });
      continue;
    }

    // Check structured filter syntax (e.g., author:biotech, tag:投资)
    const filterMatch = word.match(FILTER_REGEX);
    if (filterMatch) {
      const key = filterMatch[1].toLowerCase();
      const val = filterMatch[2].replace(/^["']|["']$/g, '').trim();
      switch (key) {
        case 'author':
          filters.author = val.replace(/^@/, '').toLowerCase();
          break;
        case 'after':
          filters.after = val;
          break;
        case 'before':
          filters.before = val;
          break;
        case 'liked_after':
          filters.likedAfter = val;
          break;
        case 'liked_before':
          filters.likedBefore = val;
          break;
        case 'tag':
          if (val) filters.tags.push(val.toLowerCase());
          break;
        case 'status':
          if (val === 'active' || val === 'inactive' || val === 'unknown') {
            filters.status = val;
          }
          break;
        case 'has': {
          const lowerVal = val.toLowerCase();
          if (lowerVal === 'images' || lowerVal === 'image' || lowerVal === 'photo') {
            filters.hasImages = true;
          } else if (lowerVal === 'video' || lowerVal === 'videos') {
            filters.hasVideo = true;
          } else if (lowerVal === 'links' || lowerVal === 'link' || lowerVal === 'url') {
            filters.hasLinks = true;
          } else if (lowerVal === 'notes' || lowerVal === 'note') {
            filters.hasNotes = true;
          }
          break;
        }
      }
      continue;
    }

    // Leading `-term` negation
    if (word.startsWith('-') && word.length > 1) {
      tokens.push({ type: 'NOT' });
      tokens.push({ type: 'WORD', value: word.slice(1) });
      continue;
    }

    tokens.push({ type: 'WORD', value: word });
  }

  return { tokens, filters };
}

class ExprParser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): BooleanExpr | null {
    if (this.tokens.length === 0) return null;
    return this.parseOr();
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private parseOr(): BooleanExpr | null {
    let left = this.parseAnd();
    while (left && this.peek()?.type === 'OR') {
      this.consume();
      const right = this.parseAnd();
      if (right) {
        left = { type: 'or', left, right };
      }
    }
    return left;
  }

  private parseAnd(): BooleanExpr | null {
    let left = this.parseNot();
    while (left) {
      const next = this.peek();
      if (!next || next.type === 'OR' || next.type === 'RPAREN') break;
      if (next.type === 'AND') {
        this.consume();
      }
      const right = this.parseNot();
      if (!right) break;
      left = { type: 'and', left, right };
    }
    return left;
  }

  private parseNot(): BooleanExpr | null {
    if (this.peek()?.type === 'NOT') {
      this.consume();
      const inner = this.parseNot();
      return inner ? { type: 'not', expr: inner } : null;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): BooleanExpr | null {
    const tok = this.peek();
    if (!tok) return null;

    if (tok.type === 'LPAREN') {
      this.consume();
      const inner = this.parseOr();
      if (this.peek()?.type === 'RPAREN') {
        this.consume();
      }
      return inner;
    }

    if (tok.type === 'PHRASE') {
      this.consume();
      return { type: 'term', value: tok.value, exact: true };
    }

    if (tok.type === 'WORD') {
      this.consume();
      return { type: 'term', value: tok.value, exact: false };
    }

    // Skip unexpected operator tokens gracefully
    this.consume();
    return this.parsePrimary();
  }
}

function collectPositiveTerms(expr: BooleanExpr | null, out: string[]): void {
  if (!expr) return;
  switch (expr.type) {
    case 'term':
      out.push(expr.value);
      break;
    case 'not':
      // Do not include negated terms in BM25 positive query
      break;
    case 'and':
    case 'or':
      collectPositiveTerms(expr.left, out);
      collectPositiveTerms(expr.right, out);
      break;
  }
}

export function parseSearchQuery(rawQuery: string): ParsedQuery {
  const { tokens, filters } = lexQuery(rawQuery.trim());
  const expr = new ExprParser(tokens).parse();
  const positiveTerms: string[] = [];
  collectPositiveTerms(expr, positiveTerms);
  return { raw: rawQuery, filters, expr, positiveTerms };
}

export function evaluateBooleanExpr(
  expr: BooleanExpr | null,
  haystackLower: string
): boolean {
  if (!expr) return true;
  switch (expr.type) {
    case 'term':
      return haystackLower.includes(expr.value.toLowerCase());
    case 'not':
      return !evaluateBooleanExpr(expr.expr, haystackLower);
    case 'and':
      return (
        evaluateBooleanExpr(expr.left, haystackLower) &&
        evaluateBooleanExpr(expr.right, haystackLower)
      );
    case 'or':
      return (
        evaluateBooleanExpr(expr.left, haystackLower) ||
        evaluateBooleanExpr(expr.right, haystackLower)
      );
  }
}

function compareDateString(isoDate: string | null | undefined, target: string): number | null {
  if (!isoDate) return null;
  const d = isoDate.slice(0, 10);
  const t = target.slice(0, 10);
  if (d < t) return -1;
  if (d > t) return 1;
  return 0;
}

export function matchesFilters(
  item: EnrichedPost,
  filters: ParsedFilters
): boolean {
  if (filters.author) {
    const uname = item.post.author.username.toLowerCase();
    const dname = item.post.author.name.toLowerCase();
    if (!uname.includes(filters.author) && !dname.includes(filters.author)) {
      return false;
    }
  }

  if (filters.after) {
    const cmp = compareDateString(item.post.createdAt, filters.after);
    if (cmp === null || cmp < 0) return false;
  }

  if (filters.before) {
    const cmp = compareDateString(item.post.createdAt, filters.before);
    if (cmp === null || cmp > 0) return false;
  }

  if (filters.likedAfter) {
    const cmp = compareDateString(item.like?.likedAt, filters.likedAfter);
    if (cmp === null || cmp < 0) return false;
  }

  if (filters.likedBefore) {
    const cmp = compareDateString(item.like?.likedAt, filters.likedBefore);
    if (cmp === null || cmp > 0) return false;
  }

  if (filters.tags.length > 0) {
    const itemTagNames = new Set(item.tags.map((t) => t.name.toLowerCase()));
    for (const reqTag of filters.tags) {
      if (!itemTagNames.has(reqTag)) return false;
    }
  }

  if (filters.hasImages) {
    if (!item.post.media.some((m) => m.type === 'photo' || m.type === 'gif')) {
      return false;
    }
  }

  if (filters.hasVideo) {
    if (!item.post.media.some((m) => m.type === 'video')) {
      return false;
    }
  }

  if (filters.hasLinks) {
    if (item.post.urls.length === 0) return false;
  }

  if (filters.hasNotes) {
    if (!item.note?.content.trim()) return false;
  }

  if (filters.status) {
    if ((item.like?.status ?? 'unknown') !== filters.status) return false;
  }

  return true;
}
