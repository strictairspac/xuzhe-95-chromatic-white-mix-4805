import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  configFile: false,
  build: {
    lib: { entry: '.trust-test/driver.ts', formats: ['es'], fileName: () => 'driver.mjs' },
    outDir: '.trust-test/out',
    emptyOutDir: true,
    minify: false,
  },
})
