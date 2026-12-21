/**
 * Adaption Labs の推論 API（Responses API）を呼ぶ。
 * 仕様の出典: https://docs.adaptionlabs.ai/api/resources/responses/methods/create（2026-12-15 確認）
 * API キーはサーバーの環境変数 ADAPTION_API_KEY だけに置き、画面には渡さない。
 */

export const ADAPTION_ENDPOINT = 'https://api.prod.adaptionlabs.ai/api/v1/responses';
export const DEFAULT_MODEL = 'gemma-4-31b-it';

export function conversationModel(env: Record<string, string | undefined>): string {
  return env.ADAPTION_CHAT_MODEL?.trim() || 'stack/qwen4-35b-a3b';
}

export interface AdaptionOptions {
  apiKey: string;
  model: string;
  instructions: string;
  input: string;
  maxOutputTokens: number;
  timeoutMs: number;
  onFailure?: (reason: "timeout"|"upstream"|"auth"|"model"|"request"|"busy"|"empty", status?: number, detail?: string)=>void;
  chat?: boolean;
  fileSearch?: { datasetId?: string; searchMode?: 'lexical'; onResponse: (body: unknown, status: number) => void };
  fetchImpl?: typeof fetch;
}

/** 応答から本文を取り出す。output_text が無ければ output[].content[] を探す */
export function extractText(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b.error) return null;
  if (typeof b.output_text === 'string' && b.output_text.trim()) return b.output_text;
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
        ...(opts.chat ? {tools:[],tool_choice:"none",store:false,agentic_memory:false,self_improvement:false} : {}),
        ...(opts.fileSearch && {
          tools: [{
            type: 'file_search',
            ...(opts.fileSearch.datasetId && { dataset_ids: [opts.fileSearch.datasetId] }),
            ...(opts.fileSearch.searchMode && { search_mode: opts.fileSearch.searchMode }),
          }],
          tool_choice: { type: 'function', name: 'file_search' },
          max_tool_calls: 3,
          store: false,
          agentic_memory: false,
          self_improvement: false,
        }),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const status=res.status;
      // 原因調査用に上流のエラー文の先頭だけを渡す（キーや入力は含まれない想定。200字で切る）
      const detail=(await res.text().catch(()=>'')).replace(/\s+/g,' ').slice(0,200);
      opts.onFailure?.(status===401||status===403?'auth':status===404?'model':
        status===429?'busy':status===400||status===422?'request':'upstream',status,detail);
      return null;
    }
    const body=await res.json();
    if (opts.fileSearch) {
      opts.fileSearch.onResponse(body, res.status);
      if (body?.status !== 'completed') {
        opts.onFailure?.('upstream', res.status);
        return null;
      }
    }
    const result=extractText(body);
    if (!result?.trim()) opts.onFailure?.(body?.error?'upstream':'empty',res.status);
    return result;
  } catch {
    opts.onFailure?.(controller.signal.aborted?'timeout':'upstream');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
