import * as esbuild from 'esbuild';
import { cpSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const app = args.app ? path.resolve(args.app) : path.resolve(here, '../examples/whitewood');
const out = args.out ? path.resolve(args.out) : path.join(app, 'media-controller');
const port = Number(args.port ?? 8000);
const bcpPort = Number(args.bcp ?? 5050);
const record = args.record ? createWriteStream(args.record === true ? `bcp-${Date.now()}.bcp` : args.record) : null;
const started = Date.now();

mkdirSync(out, { recursive: true });
if (existsSync(path.join(app, 'media'))) cpSync(path.join(app, 'media'), path.join(out, 'media'), { recursive: true });
cpSync(path.join(app, 'dev.html'), path.join(out, 'index.html'));

const replay = args.replay ? readFileSync(args.replay, 'utf8').split('\n').map((l) => /^(\d+) in (.*)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), m[2]]) : null;
const options = {
   entryPoints: [path.join(app, 'src/main.js')],
   bundle: true,
   format: 'iife',
   target: 'es2022',
   outfile: path.join(out, 'app.js'),
   nodePaths: [path.join(here, 'node_modules')],
   logLevel: 'warning',
};
if (args.build) {
   await esbuild.build(options);
   console.log(`Built ${path.relative(process.cwd(), out)}`);
   process.exit(0);
}

const pages = new Set();
const startReplay = () => {
   const t0 = replay[0]?.[0] ?? 0;
   console.log(`Replaying ${replay.length} lines from ${args.replay}`);
   for (const [t, line] of replay) setTimeout(() => broadcast('bcp', line), t - t0);
};
const broadcast = (event, data) => {
   for (const res of pages) res.write(`event: ${event}\ndata: ${data}\n\n`);
};
const note = (direction, line) => record?.write(`${Date.now() - started} ${direction} ${line}\n`);

let mpf = null;
createTcpServer((socket) => {
   mpf?.destroy();
   mpf = socket;
   console.log(`MPF connected from ${socket.remoteAddress}`);
   broadcast('status', 'connected');
   let pending = '';
   socket.setEncoding('utf8');
   socket.on('data', (chunk) => {
      pending += chunk;
      let i;
      while ((i = pending.indexOf('\n')) >= 0) {
         const line = pending.slice(0, i).trim();
         pending = pending.slice(i + 1);
         if (!line) continue;
         note('in', line);
         broadcast('bcp', line);
      }
   });
   socket.on('close', () => {
      if (mpf !== socket) return;
      mpf = null;
      console.log('MPF disconnected');
      broadcast('status', 'disconnected');
   });
   socket.on('error', () => {});
}).listen(bcpPort, () => console.log(`Waiting for MPF (BCP) on port ${bcpPort}`));

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mp4': 'video/mp4', '.webm': 'video/webm', '.png': 'image/png', '.jpg': 'image/jpeg', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };

createHttpServer((req, res) => {
   const url = new URL(req.url, 'http://localhost');
   if (url.pathname === '/bcp' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`event: status\ndata: ${mpf ? 'connected' : 'disconnected'}\n\n`);
      pages.add(res);
      req.on('close', () => pages.delete(res));
      if (replay && pages.size === 1) setTimeout(startReplay, 1000);
      return;
   }
   if (url.pathname === '/bcp' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
         note('out', body);
         mpf?.write(body + '\n');
         res.writeHead(204).end();
      });
      return;
   }
   const file = path.join(out, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
   if (!file.startsWith(out) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end();
   const size = statSync(file).size;
   const type = types[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
   const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
   if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Number(range[2]) : size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' });
      createReadStream(file, { start, end }).pipe(res);
   } else {
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' });
      createReadStream(file).pipe(res);
   }
}).listen(port, () => console.log(`Open http://localhost:${port}/`));

const ctx = await esbuild.context({
   ...options,
   plugins: [{ name: 'reload', setup: (build) => build.onEnd((result) => { if (!result.errors.length) broadcast('reload', Date.now()); }) }],
});
await ctx.watch();
