import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// '/EvalChess/' for GitHub Pages (user org/repo), '/' for local/production
const base = process.env.VITE_BASE || '/';

export default defineConfig({
  base,
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    proxy: {
      // Same-origin WebSocket so the preview / dev server can reach our WS server
      '/ws': { target: 'ws://127.0.0.1:3001', ws: true, changeOrigin: true },
      '/health': { target: 'http://127.0.0.1:3001', changeOrigin: true },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:3001', ws: true, changeOrigin: true },
      '/health': { target: 'http://127.0.0.1:3001', changeOrigin: true },
    },
  },
})
