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
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 5173, allowedHosts: true },
})
