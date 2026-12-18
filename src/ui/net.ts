/**
 * サーバーの受け口（/api/hint・/api/result）を呼ぶ。
 * 失敗・時間切れ・サーバーが無い（静的配信のみ）ときは null を返し、ゲームは固定ヒントで続ける。
 */
import type { HintRequest } from '../core/hint-policy.ts';
import type { ResultPayload } from '../core/telemetry.ts';

export interface HintAnswer {
  text: string;
  source: 'ai' | 'fixed';
  /** サーバーに AI の設定が無い */
  notConfigured: boolean;
}

export interface JudgeAnswer {
  verdict: 'correct' | 'close' | 'wrong' | 'unknown';
  notConfigured: boolean;
}

export interface AskAnswer {
  text: string;
  source: 'ai' | 'fixed';
  notConfigured: boolean;
}

export interface Api {
  hint(req: HintRequest): Promise<HintAnswer | null>;
  judge(req: { station: number; text: string }): Promise<JudgeAnswer | null>;
  ask(req: { station: number; question: string; hintLevel: number }): Promise<AskAnswer | null>;
  epilogue(req: { hints: number[]; misses: number; clearMs: number | null; title: string }): Promise<string | null>;
  result(payload: ResultPayload): Promise<boolean>;
}

async function postJson(path: string, body: unknown, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function createApi(): Api {
  return {
    async hint(req) {
      const r = (await postJson('/api/hint', req, 6000)) as Record<string, unknown> | null;
      if (!r || typeof r.text !== 'string' || (r.source !== 'ai' && r.source !== 'fixed')) return null;
      return { text: r.text, source: r.source, notConfigured: r.reason === 'not_configured' };
    },
    async judge(req) {
      const r = (await postJson('/api/judge', req, 7000)) as Record<string, unknown> | null;
      if (!r || !['correct', 'close', 'wrong', 'unknown'].includes(r.verdict as string)) return null;
      return { verdict: r.verdict as JudgeAnswer['verdict'], notConfigured: r.reason === 'not_configured' };
    },
    async ask(req) {
      const r = (await postJson('/api/ask', req, 7000)) as Record<string, unknown> | null;
      if (!r || typeof r.text !== 'string' || (r.source !== 'ai' && r.source !== 'fixed')) return null;
      return { text: r.text, source: r.source, notConfigured: r.reason === 'not_configured' };
    },
    async epilogue(req) {
      const r = (await postJson('/api/epilogue', req, 8000)) as Record<string, unknown> | null;
      return r && typeof r.text === 'string' ? r.text : null;
    },
    async result(payload) {
      return (await postJson('/api/result', payload, 6000)) !== null;
    },
  };
}
