// POST /api/hint — 小鳥のAIヒント（Adaption Labs）。使えないときは固定ヒントを返す。
import { handleHint } from '../server/handlers.js';
import { counterFromEnv } from '../server/counter.js';

export default {
  async fetch(request: Request): Promise<Response> {
    return handleHint(request, { env: process.env, counter: counterFromEnv(process.env) });
  },
};
