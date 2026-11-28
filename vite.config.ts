import { defineConfig } from 'vite'

// Relative base so the same build works inside the APK and under /<repo>/app/ on GitHub Pages.
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0 },
})
