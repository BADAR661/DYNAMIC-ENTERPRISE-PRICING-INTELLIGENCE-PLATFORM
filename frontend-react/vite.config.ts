import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, '.', 'PRICING_API_').PRICING_API_TARGET || 'http://127.0.0.1:8000'
  const api = new URL(target)
  const localProxy = ['127.0.0.1', 'localhost'].includes(api.hostname) && api.protocol === 'http:'

  return {
    plugins: [react()],
    define: {
      'import.meta.env.LOCAL_API_PORT': JSON.stringify(localProxy ? api.port || '80' : ''),
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  }
})
