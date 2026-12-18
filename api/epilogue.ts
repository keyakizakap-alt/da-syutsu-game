// POST /api/epilogue — 旅の振り返りの一言（Adaption Labs）。使えないときは text: null
import { handleEpilogue } from '../server/handlers.js';
import { counterFromEnv } from '../server/counter.js';

export default {
  async fetch(request: Request): Promise<Response> {
    return handleEpilogue(request, { env: process.env, counter: counterFromEnv(process.env) });
  },
};
