/**
 * 回数の数え上げと集計の置き場所。
 * Upstash Redis（REST）の環境変数があればそれを使い、無ければ関数インスタンスのメモリで数える。
 * メモリの場合はインスタンスごとの目安にしかならない（集計は保存しない）。
 * REST の形式: https://upstash.com/docs/redis/features/restapi
 */

export interface Counter {
  /** 永続的な置き場所があるか */
  readonly durable: boolean;
  /** key を1増やして新しい値を返す。ttlSec で期限をつける。失敗したら null */
  incr(key: string, ttlSec: number): Promise<number | null>;
  /** ハッシュの複数の項目を1ずつ増やす。成功したら true */
  hincr(key: string, fields: string[]): Promise<boolean>;
}

export function createMemoryCounter(now: () => number = Date.now): Counter {
  const map = new Map<string, { value: number; until: number }>();
  return {
    durable: false,
    async incr(key, ttlSec) {
      const t = now();
      const cur = map.get(key);
      const entry = cur && cur.until > t ? cur : { value: 0, until: t + ttlSec * 1000 };
      entry.value += 1;
      map.set(key, entry);
      if (map.size > 5000) {
        for (const [k, v] of map) if (v.until <= t) map.delete(k);
      }
      return entry.value;
    },
    async hincr() {
      return false;
    },
  };
}

export function createUpstashCounter(url: string, token: string, fetchImpl: typeof fetch = fetch): Counter {
  const pipeline = async (commands: (string | number)[][]): Promise<unknown[] | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetchImpl(`${url.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(commands),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { result?: unknown; error?: string }[];
      if (!Array.isArray(body) || body.some((r) => r && r.error)) return null;
      return body.map((r) => r.result);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  return {
    durable: true,
    async incr(key, ttlSec) {
      // 初回だけ期限つきで 0 を置き、INCR は期限を保ったまま増やす
      const r = await pipeline([
        ['SET', key, 0, 'EX', ttlSec, 'NX'],
        ['INCR', key],
      ]);
      return r && typeof r[1] === 'number' ? r[1] : null;
    },
    async hincr(key, fields) {
      if (!fields.length) return true;
      const r = await pipeline(fields.map((f) => ['HINCRBY', key, f, 1]));
      return r !== null;
    },
  };
}

/** 環境変数から置き場所を選ぶ（Vercel Marketplace の Upstash は KV_REST_API_* の名前のこともある） */
export function counterFromEnv(env: Record<string, string | undefined>): Counter {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (url && token && /^https:\/\//.test(url)) return createUpstashCounter(url, token);
  // 同じインスタンスの中では同じメモリを使い続ける
  memory ??= createMemoryCounter();
  return memory;
}

let memory: Counter | null = null;
