import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  publicDir: 'static',
  plugins: [react(), ...(process.env.CLOUDFLARE_BUILD ? [cloudflare()] : [])],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: process.env.DEV_API || 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    cssMinify: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-firebase': ['firebase/app', 'firebase/auth'],
          'vendor-pdf': ['jspdf'],
        },
      },
    },
  },
})
