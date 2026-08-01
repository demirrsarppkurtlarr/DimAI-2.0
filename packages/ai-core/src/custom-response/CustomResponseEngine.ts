import { readFile } from 'node:fs/promises';
import { normalizeMatchKey } from '@dimai/shared';
import type {
  CustomResponseResult,
  CustomResponseRuleView,
  ICustomResponseEngine,
} from '../interfaces/llm.js';

export type MatchType = 'exact' | 'alias' | 'regex' | 'fuzzy';

export interface CustomResponseRuleConfig {
  id: string;
  enabled: boolean;
  priority: number;
  match: {
    type: MatchType;
    patterns: string[];
  };
  response: string;
}

export interface CustomResponsesFile {
  version: number;
  enabled: boolean;
  normalize: {
    ignoreCase: boolean;
    collapseWhitespace: boolean;
    trim: boolean;
    stripPunctuation: boolean;
  };
  fuzzy: {
    enabled: boolean;
    threshold: number;
    algorithm: 'dice';
  };
  rules: CustomResponseRuleConfig[];
}

export interface CustomResponseEngineOptions {
  filePath: string;
  enabled?: boolean;
  fuzzyThreshold?: number;
  reloadIntervalMs?: number;
}

interface CompiledRegexRule {
  rule: CustomResponseRuleConfig;
  regexes: RegExp[];
}

/**
 * Custom Response Engine
 *
 * Evaluates user input BEFORE any LLM call.
 * Supports alias/exact, regex, and fuzzy (Dice coefficient) matching.
 * Configuration is JSON-backed and hot-reloadable for future admin UI edits.
 */
export class CustomResponseEngine implements ICustomResponseEngine {
  private config: CustomResponsesFile | null = null;
  private aliasIndex = new Map<string, CustomResponseRuleConfig>();
  private regexRules: CompiledRegexRule[] = [];
  private fuzzyRules: CustomResponseRuleConfig[] = [];
  private reloadTimer: NodeJS.Timeout | null = null;
  private readonly filePath: string;
  private readonly forcedEnabled: boolean | undefined;
  private readonly forcedFuzzyThreshold: number | undefined;

  constructor(private readonly options: CustomResponseEngineOptions) {
    this.filePath = options.filePath;
    this.forcedEnabled = options.enabled;
    this.forcedFuzzyThreshold = options.fuzzyThreshold;
  }

  async start(): Promise<void> {
    await this.reload();
    const interval = this.options.reloadIntervalMs ?? 0;
    if (interval > 0) {
      this.reloadTimer = setInterval(() => {
        void this.reload().catch(() => undefined);
      }, interval);
      this.reloadTimer.unref?.();
    }
  }

  stop(): void {
    if (this.reloadTimer) {
      clearInterval(this.reloadTimer);
      this.reloadTimer = null;
    }
  }

  async reload(): Promise<void> {
    const raw = await readFile(this.filePath, 'utf8');
    const parsed = JSON.parse(raw) as CustomResponsesFile;
    this.validateConfig(parsed);
    this.config = parsed;
    this.rebuildIndexes();
  }

  listRules(): CustomResponseRuleView[] {
    if (!this.config) return [];
    return [...this.config.rules]
      .sort((a, b) => b.priority - a.priority)
      .map((rule) => ({
        id: rule.id,
        enabled: rule.enabled,
        priority: rule.priority,
        matchType: rule.match.type,
        patterns: [...rule.match.patterns],
        response: rule.response,
      }));
  }

  match(input: string): CustomResponseResult {
    if (!this.config) {
      return { matched: false };
    }
    const enabled = this.forcedEnabled ?? this.config.enabled;
    if (!enabled) {
      return { matched: false };
    }

    const normalized = this.normalize(input);
    if (!normalized) {
      return { matched: false };
    }

    const aliasHit = this.aliasIndex.get(normalized);
    if (aliasHit && aliasHit.enabled) {
      return {
        matched: true,
        ruleId: aliasHit.id,
        response: aliasHit.response,
        strategy: aliasHit.match.type === 'exact' ? 'exact' : 'alias',
        score: 1,
      };
    }

    for (const compiled of this.regexRules) {
      if (!compiled.rule.enabled) continue;
      for (const regex of compiled.regexes) {
        if (regex.test(input) || regex.test(normalized)) {
          return {
            matched: true,
            ruleId: compiled.rule.id,
            response: compiled.rule.response,
            strategy: 'regex',
            score: 1,
          };
        }
      }
    }

    const fuzzyEnabled = this.config.fuzzy.enabled;
    const threshold = this.forcedFuzzyThreshold ?? this.config.fuzzy.threshold;
    if (fuzzyEnabled) {
      let best: { rule: CustomResponseRuleConfig; score: number } | null = null;
      for (const rule of this.fuzzyRules) {
        if (!rule.enabled) continue;
        for (const pattern of rule.match.patterns) {
          const score = diceCoefficient(normalized, this.normalize(pattern));
          if (score >= threshold && (!best || score > best.score)) {
            best = { rule, score };
          }
        }
      }
      // Also fuzzy-match alias rules that did not exact-hit
      for (const rule of this.config.rules) {
        if (!rule.enabled) continue;
        if (rule.match.type === 'regex') continue;
        for (const pattern of rule.match.patterns) {
          const score = diceCoefficient(normalized, this.normalize(pattern));
          if (score >= threshold && (!best || score > best.score)) {
            best = { rule, score };
          }
        }
      }
      if (best) {
        return {
          matched: true,
          ruleId: best.rule.id,
          response: best.rule.response,
          strategy: 'fuzzy',
          score: Number(best.score.toFixed(4)),
        };
      }
    }

    return { matched: false };
  }

  private normalize(input: string): string {
    const n = this.config?.normalize;
    let value = input;
    if (!n || n.trim) value = value.trim();
    if (!n || n.collapseWhitespace) value = value.replace(/\s+/g, ' ');
    if (!n || n.ignoreCase) value = value.toLowerCase();
    if (n?.stripPunctuation) value = value.replace(/[^\p{L}\p{N}\s]/gu, '');
    return normalizeMatchKey(value);
  }

  private rebuildIndexes(): void {
    this.aliasIndex.clear();
    this.regexRules = [];
    this.fuzzyRules = [];
    if (!this.config) return;

    const sorted = [...this.config.rules].sort((a, b) => b.priority - a.priority);
    for (const rule of sorted) {
      if (rule.match.type === 'regex') {
        const regexes = rule.match.patterns.map((pattern) => compileRegexPattern(pattern));
        this.regexRules.push({ rule, regexes });
        continue;
      }

      if (rule.match.type === 'fuzzy') {
        this.fuzzyRules.push(rule);
      }

      for (const pattern of rule.match.patterns) {
        const key = this.normalize(pattern);
        if (!key) continue;
        if (!this.aliasIndex.has(key)) {
          this.aliasIndex.set(key, rule);
        }
      }
    }
  }

  private validateConfig(config: CustomResponsesFile): void {
    if (!config || typeof config !== 'object') {
      throw new Error('Custom responses config must be an object');
    }
    if (!Array.isArray(config.rules)) {
      throw new Error('Custom responses config.rules must be an array');
    }
    for (const rule of config.rules) {
      if (!rule.id || !rule.response || !rule.match?.type || !Array.isArray(rule.match.patterns)) {
        throw new Error(`Invalid custom response rule: ${JSON.stringify(rule)}`);
      }
    }
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Supports `/pattern/flags`, `(?i)pattern`, or plain patterns (defaults to iu). */
function compileRegexPattern(pattern: string): RegExp {
  const wrapped = pattern.match(/^\/([\s\S]+)\/([a-z]*)$/i);
  if (wrapped) {
    const mergedFlags = Array.from(new Set([...(wrapped[2] ?? ''), 'u', 'i'])).join('');
    return new RegExp(wrapped[1]!, mergedFlags);
  }

  let body = pattern;
  if (/^\(\?[ims]+\)/i.test(body)) {
    body = body.replace(/^\(\?[ims]+\)/i, '');
  }

  try {
    return new RegExp(body, 'iu');
  } catch {
    return new RegExp(escapeRegex(pattern), 'iu');
  }
}

/** Sørensen–Dice coefficient on bigrams — fast, solid fuzzy for short triggers */
export function diceCoefficient(a: string, b: string): number {
  if (!a.length || !b.length) return 0;
  if (a === b) return 1;
  if (a.length === 1 && b.length === 1) return a === b ? 1 : 0;

  const bigrams = (s: string): Map<string, number> => {
    const map = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i += 1) {
      const gram = s.slice(i, i + 2);
      map.set(gram, (map.get(gram) ?? 0) + 1);
    }
    return map;
  };

  const aGrams = bigrams(a);
  const bGrams = bigrams(b);
  let overlap = 0;
  for (const [gram, count] of aGrams) {
    const other = bGrams.get(gram);
    if (other) overlap += Math.min(count, other);
  }
  return (2 * overlap) / (Math.max(a.length - 1, 1) + Math.max(b.length - 1, 1));
}
