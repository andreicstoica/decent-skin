/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  // A gateway override baked into a release would point every tablet at one
  // developer's machine.
  if (command === 'build' && loadEnv(mode, process.cwd(), 'VITE_').VITE_GATEWAY_URL) {
    throw new Error('Unset VITE_GATEWAY_URL (.env.local or shell) before building a release.')
  }
  const manifest = JSON.parse(readFileSync(new URL('./public/manifest.json', import.meta.url), 'utf8')) as { version: string }
  return {
    plugins: [react()],
    // The running bundle's own version: Decaid can install a newer one while
    // the webview still runs the old code.
    define: { __CUBBY_VERSION__: JSON.stringify(manifest.version) },
    // Decaid serves the skin from a port it assigns; absolute asset URLs 404.
    base: './',
    build: {
      // Pinned to the tablet's Android System WebView. Raise once that version is
      // confirmed; see browserslist in package.json.
      target: ['es2020', 'chrome90', 'safari14'],
    },
    server: { host: true },
    test: {
      include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      // A developer .env.local must not point tests at a real machine.
      env: { VITE_GATEWAY_URL: 'http://gateway.test' },
      restoreMocks: true,
    },
  }
})
