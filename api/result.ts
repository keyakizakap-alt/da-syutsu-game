// POST /api/result — 同意した人の、クリアした周回の匿名集計。
import { handleResult } from '../server/handlers.js';
import { counterFromEnv } from '../server/counter.js';

export default {
  async fetch(request: Request): Promise<Response> {
    return handleResult(request, { env: process.env, counter: counterFromEnv(process.env) });
  },
};
