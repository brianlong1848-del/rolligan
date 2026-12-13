import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/* global process */
// One id per deploy. The page carries it (__BUILD_ID__) and /version.json
// publishes it, so an open page can tell when a newer build is live (src/fresh.js).
const build = process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now())

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'rolligan-version-json',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) })
      },
    },
  ],
  define: { __BUILD_ID__: JSON.stringify(build) },
})
