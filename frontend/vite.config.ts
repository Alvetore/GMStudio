/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // jsdom for the combat tracker component tests (Testing Library).
    // The two sound-engine tests that need to switch window.location across
    // origins override this with a `// @vitest-environment happy-dom`
    // docblock (happy-dom allows that, jsdom does not).
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    testTimeout: 20000,
  },
  server: {
    port: 5173,
    host: '0.0.0.0', // Allow access from Android phones/tablets on local Wi-Fi
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        headers: {
          // The backend requires a token even for localhost. start_dev.bat
          // generates one shared token for the backend and this proxy.
          'X-RPG-Token': process.env.RPG_API_TOKEN || '',
        },
      },
      '/ws': {
        target: 'ws://localhost:8000',
        ws: true,
        changeOrigin: true,
        headers: {
          'X-RPG-Token': process.env.RPG_API_TOKEN || '',
        },
      }
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  }
})
