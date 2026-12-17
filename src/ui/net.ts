/**
 * サーバーの受け口（/api/hint・/api/result）を呼ぶ。
 * 失敗・時間切れ・サーバーが無い（静的配信のみ）ときは null を返し、ゲームは固定ヒントで続ける。
 */
import type { HintRequest } from '../core/hint-policy.ts';
import type { AskRequest } from '../core/ask-policy.ts';
import type { ResultPayload } from '../core/telemetry.ts';

export interface HintAnswer {
  text: string;
  source: 'ai' | 'fixed';
  /** サーバーに AI の設定が無い */
  notConfigured: boolean;
}

export interface Api {
  hint(req: HintRequest): Promise<HintAnswer | null>;
  ask(req: AskRequest): Promise<HintAnswer | null>;
  result(payload: ResultPayload): Promise<boolean>;
}

export async function postJson(path: string, body: unknown, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      // 保護された Preview では Vercel のログイン Cookie が無いと 401 になる（送り先は同じサイトだけ）
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (path==='/api/route' && !res.ok) {
      const details=await res.json().catch(()=>null);
      return {source:'local',reason:details?.reason??(res.status===404?'unavailable':res.status===400?'invalid':'server')};
    }
    if (!res.ok) return null;
    return await res.json();
  } catch {
    if(path==='/api/route')return {source:'local',reason:controller.signal.aborted?'timeout':'network'};
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

const answerFrom = (body: unknown): HintAnswer | null => {
  const r = body as Record<string, unknown> | null;
  if (!r || typeof r.text !== 'string' || (r.source !== 'ai' && r.source !== 'fixed')) return null;
  return { text: r.text, source: r.source, notConfigured: r.reason === 'not_configured' };
};

export function createApi(): Api {
  return {
    async hint(req) {
      return answerFrom(await postJson('/api/hint', req, 6000));
    },
    async ask(req) {
      return answerFrom(await postJson('/api/ask', req, 8000));
    },
    async result(payload) {
      return (await postJson('/api/result', payload, 6000)) !== null;
    },
  };
}
