// Static server for tests: serves a build folder with the headers from vercel.json (so CSP etc. are exercised).
// Usage: node tests/serve.js <dir> <port>
const http = require('http'), fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || '.'), port = +process.argv[3] || 8790;
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const rx = src => new RegExp('^' + src.replace(/\(\.\*\)/g, '.*') + '$');
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(dir, p);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  const hd = { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' };
  for (const rule of cfg.headers) if (rx(rule.source).test(p)) for (const x of rule.headers) hd[x.key] = x.value;
  res.writeHead(200, hd); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log('serving', dir, 'on', port));
