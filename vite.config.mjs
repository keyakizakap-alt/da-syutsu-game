// Vercel と同じ API を開発サーバーから呼ぶ。環境変数はサーバー側にだけ読み込む。
import { Readable } from 'node:stream';
import { defineConfig, loadEnv } from 'vite';

const apiPaths = new Set([
  'chat', 'hint', 'result', 'route',
  'challenge/generate', 'challenge/list', 'challenge/play', 'challenge/publish',
]);

export default defineConfig({
  plugins: [{
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.envDir, [
        'ADAPTION_', 'CHALLENGE_', 'UPSTASH_REDIS_REST_', 'KV_REST_API_',
        'RATE_LIMIT_SALT', 'AI_HINTS', 'ROUTE_DAILY_LIMIT', 'HINT_DAILY_LIMIT', 'CHAT_DAILY_LIMIT',
      ]);
      Object.assign(process.env, env);
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        const endpoint = req.url.split('?', 1)[0].slice('/api/'.length);
        if (!apiPaths.has(endpoint)) return next();
        try {
          const method = req.method ?? 'GET';
          const headers = new Headers();
          for (const [name, values] of Object.entries(req.headersDistinct)) {
            for (const value of values ?? []) headers.append(name, value);
          }
          const init = { method, headers };
          if (method !== 'GET' && method !== 'HEAD') {
            init.body = Readable.toWeb(req);
            init.duplex = 'half';
          }
          const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, init);
          let response;
          if (endpoint === 'chat') {
            // ローカルの会話は、共有されないメモリカウンターで検証する。
            const { handleChat } = await server.ssrLoadModule('/server/chat.ts');
            const { createMemoryCounter } = await server.ssrLoadModule('/server/counter.ts');
            globalThis.__devCounter ??= { ...createMemoryCounter(), durable: true };
            response = await handleChat(request, { env, counter: globalThis.__devCounter });
          } else {
            const module = await server.ssrLoadModule(`/api/${endpoint}.ts`);
            response = await module.default.fetch(request);
          }
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch {
          console.error('[dev-api]', { endpoint });
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end('{"error":"dev-api"}');
        }
      });
    },
  }],
});
