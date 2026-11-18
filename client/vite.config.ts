import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const project = fileURLToPath(new URL('../', import.meta.url))
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, project, '')
  const target = 'http://127.0.0.1:' + (process.env.PORT || env.PORT || '3001')
  return {
    root: fileURLToPath(new URL('./', import.meta.url)),
    envDir: project,
    plugins: [react()],
    server: {
      host: '127.0.0.1', port: 5173, strictPort: true,
      fs: { allow: [project] },
      proxy: { '/socket.io': { target, ws: true }, '/health': { target }, '/api': { target } },
    },
    build: { target: 'es2022' },
  }
})
