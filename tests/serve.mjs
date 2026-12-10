// Local server for the code redraw tests: serves the project and lets the test page save the
// correct answers (tests/expected/*.txt). Only this computer can reach it.
//   node tests/serve.mjs      then open http://127.0.0.1:8765/tests/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expected = path.join(root, 'tests', 'expected');
const PORT = +(process.env.PORT || 8765);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8' };

http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.normalize(path.join(root, u));
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (req.method === 'PUT') {
    /* only text files straight inside tests/expected */
    if (path.dirname(f) !== expected || !/^[\w.-]+\.txt$/.test(path.basename(f))) { res.writeHead(403); return res.end(); }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => { fs.mkdirSync(expected, { recursive: true }); fs.writeFileSync(f, body); res.writeHead(204); res.end(); console.log('saved', path.relative(root, f)); });
    return;
  }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Code redraw tests: http://127.0.0.1:${PORT}/tests/`));
