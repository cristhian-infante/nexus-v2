import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/** El backend (Spring Boot en :8080) se alcanza por el mismo origen: así valen la cookie de sesión y la del CSRF. */
const backend = { target: 'http://localhost:8080', changeOrigin: false }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // El lector de PDF trabaja en segundo plano como módulo
  worker: { format: 'es' },
  server: {
    port: 4300,
    strictPort: true,
    proxy: { '/api': backend, '/oauth2': backend, '/auth': backend },
  },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/pruebas.setup.ts'] },
})
