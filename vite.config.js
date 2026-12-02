import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    open: false,
    watch: { ignored: ['**/public/**'] },
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), 'index.html'),
        eclipse: resolve(process.cwd(), 'eclipse.html'),
      },
    },
  },
})
