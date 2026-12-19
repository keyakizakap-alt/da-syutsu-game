// 開発サーバー用：Vercel の /api/* を手元で動かす（本番ビルドには影響しない）。
// 秘密の値は .env.local（Git 管理外）から読む。VITE_ 接頭辞は付けないので画面には渡らない。
import { defineConfig, loadEnv } from 'vite';

function devApi(env) {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      Object.assign(process.env, env);
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/(chat|hint|result|route)(\?|$)/.exec(req.url ?? '');
        if (!m) return next();
        try {
          const chunks = [];
          for await (const c of req) chunks.push(c);
          const request = new Request('http://localhost' + req.url, {
            method: req.method,
            headers: req.headers,
            body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
          });
          let r;
          if (m[1] === 'chat') {
            // チャットは永続カウンタ必須。手元では Upstash が無いので、メモリのカウンタを永続扱いにする
            const { handleChat } = await server.ssrLoadModule('/server/chat.ts');
            const { createMemoryCounter } = await server.ssrLoadModule('/server/counter.ts');
            globalThis.__devCounter ??= { ...createMemoryCounter(), durable: true };
            r = await handleChat(request, { env: process.env, counter: globalThis.__devCounter });
          } else {
            r = await (await server.ssrLoadModule(`/api/${m[1]}.ts`)).default.fetch(request);
          }
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await r.arrayBuffer()));
        } catch (e) {
          console.error('[dev-api]', e);
          res.statusCode = 500;
          res.end('{"error":"dev-api"}');
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [devApi(loadEnv(mode, process.cwd(), ''))],
}));
