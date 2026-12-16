import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * 開発サーバー（npm run dev）でも /api/* を動かす。公開時は Vercel が api/*.ts を動かすので、ここは使わない。
 * キーは .env.local に置く（ブラウザには渡らない）。
 */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      Object.assign(process.env, loadEnv(server.config.mode, server.config.root, ''));
      server.middlewares.use(async (req, res, next) => {
        const name = /^\/api\/(hint|ask|route|result)$/.exec(req.url ?? '')?.[1];
        if (!name) return next();
        try {
          const chunks: Uint8Array[] = [];
          for await (const c of req) chunks.push(c);
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const request = new Request(`http://${req.headers.host}${req.url}`, {
            method: req.method,
            headers,
            body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
          });
          const mod = await server.ssrLoadModule(`/api/${name}.ts`);
          const out: Response = await mod.default.fetch(request);
          res.writeHead(out.status, Object.fromEntries(out.headers));
          res.end(await out.text());
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

export default defineConfig({ plugins: [devApi()] });
