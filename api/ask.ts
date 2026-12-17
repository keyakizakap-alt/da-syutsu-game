// POST /api/ask — 小鳥の車掌への自由な質問（Adaption Labs）。使えないときは固定の一言を返す。
import { handleAsk } from '../server/handlers.js';
import { counterFromEnv } from '../server/counter.js';

export default {
  async fetch(request: Request): Promise<Response> {
    return handleAsk(request, { env: process.env, counter: counterFromEnv(process.env) });
  },
};
