import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const DEV_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export default defineConfig({
  plugins: [react()],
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
