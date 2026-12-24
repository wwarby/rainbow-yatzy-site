// A static server that behaves like GitHub Pages for the built site (_site/):
// directory indexes, a redirect from /dir to /dir/, 404.html for anything missing,
// the right content types, and no listing of source-only folders.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export const SITE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '_site');

export function startServer({ root = SITE_DIR, port = 0 } = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(url.pathname);
    let file = path.join(root, rel);
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    let stat = fs.existsSync(file) ? fs.statSync(file) : null;
    if (stat?.isDirectory()) {
      if (!rel.endsWith('/')) { res.writeHead(301, { Location: rel + '/' + url.search }).end(); return; }
      file = path.join(file, 'index.html');
      stat = fs.existsSync(file) ? fs.statSync(file) : null;
    }
    let status = 200;
    if (!stat) { file = path.join(root, '404.html'); status = 404; }
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    const immutable = /\.(woff2|png|jpg|webp|svg)$/.test(file);
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': immutable ? 'max-age=600' : 'max-age=600' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => {
    resolve({ server, port: server.address().port, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) });
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServer({ port: Number(process.env.PORT) || 4000 });
  console.log(`Serving ${SITE_DIR} at ${s.url}`);
}
