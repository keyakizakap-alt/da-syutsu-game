// POST /api/judge — 自由入力の答えの判定（表記ゆれ表 → Adaption Labs）
import { handleJudge } from '../server/handlers.js';
import { counterFromEnv } from '../server/counter.js';

export default {
  async fetch(request: Request): Promise<Response> {
    return handleJudge(request, { env: process.env, counter: counterFromEnv(process.env) });
  },
};
