import { createServer } from 'node:http';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, ROOT } from './generate-manifest.mjs';

const TYPES = { '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif' };
export function contentServer(root = ROOT, origin = 'http://127.0.0.1:5173') {
  const output = resolve(root, 'dist');
  return createServer(async (req, res) => {
    res.setHeader('Vary', 'Origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (req.headers.origin === origin) res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.writeHead(204); res.end(); return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD, OPTIONS' }); res.end(); return; }
    try {
      const path = decodeURIComponent((req.url || '/').split('?')[0]);
      const segments = path.split('/');
      if (segments.some(part => part === '..' || part === '.') || /[\\\0:]/.test(path)) {
        res.writeHead(400); res.end(); return;
      }
      if (!(path === '/manifest.json' || path === '/config/app.json' ||
          /^\/stories\/[a-z]{2}\/\d{4}-\d{2}-\d{2}\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(path))) {
        res.writeHead(404); res.end(); return;
      }
      const filename = resolve(output, '.' + path);
      const resolved = await realpath(filename);
      if (!resolved.startsWith(output + sep) || !(await lstat(filename)).isFile()) {
        res.writeHead(404); res.end(); return;
      }
      const body = await readFile(filename);
      const type = TYPES[extname(filename).toLowerCase()];
      if (!type) { res.writeHead(404); res.end(); return; }
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', extname(filename) === '.json' ? 'no-store' : 'public, max-age=3600');
      res.setHeader('Content-Length', body.length);
      res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      const status = error instanceof URIError ? 400 : ['ENOENT', 'ENOTDIR'].includes(error.code) ? 404 : 500;
      res.writeHead(status); res.end();
      if (status === 500) console.error(error.message);
    }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080);
  const origin = process.env.FRONTEND_ORIGIN || 'http://127.0.0.1:5173';
  try {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be 1..65535');
    const parsedOrigin = new URL(origin);
    if (!['http:', 'https:'].includes(parsedOrigin.protocol) || parsedOrigin.origin !== origin) throw new Error('FRONTEND_ORIGIN must be an HTTP(S) origin');
    await build();
    const server = contentServer(ROOT, origin);
    server.on('error', error => { console.error(error.message); process.exitCode = 1; });
    server.listen(port, '127.0.0.1', () => console.log('Content: http://127.0.0.1:' + port + '; CORS: ' + origin));
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
