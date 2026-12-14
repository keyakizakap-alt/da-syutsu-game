/**
 * Adaption Labs の推論 API（Responses API）を呼ぶ。
 * 仕様の出典: https://docs.adaptionlabs.ai/api/resources/responses/methods/create（2026-12-15 確認）
 * API キーはサーバーの環境変数 ADAPTION_API_KEY だけに置き、画面には渡さない。
 */

export const ADAPTION_ENDPOINT = 'https://api.prod.adaptionlabs.ai/api/v1/responses';
export const DEFAULT_MODEL = 'gemma-4-31b-it';

export interface AdaptionOptions {
  apiKey: string;
  model: string;
  instructions: string;
  input: string;
  maxOutputTokens: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

/** 応答から本文を取り出す。output_text が無ければ output[].content[] を探す */
export function extractText(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b.error) return null;
  if (typeof b.output_text === 'string') return b.output_text;
  if (Array.isArray(b.output)) {
    const parts: string[] = [];
    for (const item of b.output) {
      const content = (item as Record<string, unknown> | null)?.content;
      if (!Array.isArray(content)) continue;
      for (const c of content) {
        const cc = c as Record<string, unknown> | null;
        if (cc && cc.type === 'output_text' && typeof cc.text === 'string') parts.push(cc.text);
      }
    }
    if (parts.length) return parts.join('');
  }
  return null;
}

export async function generateText(opts: AdaptionOptions): Promise<string | null> {
  const f = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  try {
    const res = await f(ADAPTION_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: opts.model,
        instructions: opts.instructions,
        input: opts.input,
        max_output_tokens: opts.maxOutputTokens,
        temperature: 0.4,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return extractText(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
