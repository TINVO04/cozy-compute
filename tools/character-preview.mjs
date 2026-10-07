// Dependency-free local art preview. Run: node tools/character-preview.mjs
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { createHash } from 'node:crypto';

const files = {
  '/': new URL('../apps/web/public/lpc/index.html', import.meta.url),
  '/original': new URL('../apps/web/character-preview.html', import.meta.url),
  '/pixel.js': new URL('../apps/web/src/art/pixel.ts', import.meta.url),
  '/base-character.js': new URL('../apps/web/src/art/base-character.ts', import.meta.url),
};
const lpcRoot = new URL('../apps/web/public/lpc/', import.meta.url);
for (const name of await readdir(lpcRoot)) files[`/lpc/${name}`] = new URL(name, lpcRoot);
// Full LPC pack (gitignored scratch art) served for the character creator.
const packRoot = new URL('../output/lpc-full/spritesheets/', import.meta.url);
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    res.setHeader('Cache-Control', 'no-store');
    if (path === '/revision') {
      const contents = await Promise.all(Object.values(files).map((file) => readFile(file)));
      res.end(createHash('sha256').update(Buffer.concat(contents)).digest('hex'));
      return;
    }
    if (path.startsWith('/lpc-pack/')) {
      const file = new URL(path.slice('/lpc-pack/'.length), packRoot);
      if (!file.href.startsWith(packRoot.href)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const extension = path.split('.').at(-1);
      res.setHeader('Content-Type', extension === 'png' ? 'image/png' : 'application/octet-stream');
      res.end(await readFile(file));
      return;
    }
    if (!Object.hasOwn(files, path)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    if (path.startsWith('/lpc/')) {
      const extension = path.split('.').at(-1);
      const types = {
        png: 'image/png',
        html: 'text/html; charset=utf-8',
        mjs: 'text/javascript; charset=utf-8',
        json: 'application/json; charset=utf-8',
        txt: 'text/plain; charset=utf-8',
      };
      res.setHeader('Content-Type', types[extension] ?? 'application/octet-stream');
      res.end(await readFile(files[path]));
      return;
    }
    let content = await readFile(files[path], 'utf8');
    if (path.endsWith('.js')) {
      content = stripTypeScriptTypes(content, { mode: 'transform' }).replace(
        "from './pixel'",
        "from '/pixel.js'",
      );
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    } else res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(content);
  } catch (error) {
    console.error(error);
    res.writeHead(500);
    res.end('Preview unavailable. Check terminal output.');
  }
});
server.listen(5174, '127.0.0.1', () => console.log('Character preview: http://127.0.0.1:5174'));
