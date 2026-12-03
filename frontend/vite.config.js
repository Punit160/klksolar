import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
const publicHosts = ['klksolar.com', 'www.klksolar.com']

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    allowedHosts: publicHosts,
    proxy: {
      '/api': 'http://127.0.0.1:4002',
    },
  },
  preview: {
    host: true,
    allowedHosts: publicHosts,
  },
  css: {
    devSourcemap: true,
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  build: {
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    chunkSizeWarningLimit: 4000,
  },
})
