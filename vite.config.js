import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forward /api/* calls to the Node + SQLite server
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true }
    }
  },
  preview: {
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true }
    }
  }
})
