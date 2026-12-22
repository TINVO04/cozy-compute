import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize, resolve, sep } from 'node:path';

/**
 * Serves the full Universal LPC spritesheet pack (kept out of the repo in `output/lpc-full/`)
 * at `/lpc-pack/<relative path>` during dev. The pack is gitignored scratch art; production
 * builds ship only the curated subset under `public/lpc/`.
 */
function lpcPack(): Plugin {
  const packRoot = resolve(
    fileURLToPath(new URL('.', import.meta.url)),
    '../../output/lpc-full/spritesheets',
  );
  const types: Record<string, string> = {
    '.png': 'image/png',
    '.json': 'application/json; charset=utf-8',
  };
  const handler = async (
    req: { url?: string },
    res: {
      setHeader: (k: string, v: string) => void;
      writeHead: (code: number) => void;
      end: (body?: string) => void;
    },
    next: () => void,
  ) => {
    const url = req.url ?? '';
    if (!url.startsWith('/lpc-pack/')) return next();
    const rel = normalize(decodeURIComponent(url.slice('/lpc-pack/'.length))).replace(/^([/\\])+/, '');
    const file = join(packRoot, rel);
    if (!file.startsWith(packRoot + sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    try {
      const info = await stat(file);
      if (!info.isFile()) throw new Error('not a file');
      res.setHeader('Content-Type', types[extname(file).toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      createReadStream(file).pipe(res as never);
    } catch {
      // Fall through so the production build's copied assets under dist/ can serve it.
      next();
    }
  };
  return {
    name: 'cozy-lpc-pack',
    configureServer(server) {
      server.middlewares.use(handler as never);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler as never);
    },
  };
}

const DEV_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export default defineConfig({
  plugins: [react(), lpcPack()],
  envDir: '../..',
  server: { host: true, port: 5173, strictPort: true, headers: DEV_SECURITY_HEADERS },
  preview: { port: 4173, headers: DEV_SECURITY_HEADERS },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
          three: ['three'],
          react: ['react', 'react-dom', 'react-router'],
        },
      },
    },
  },
});
