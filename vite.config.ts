import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/mwb-timer-app/' : '/',
  plugins: [vue(), tailwindcss()],
  test: {
    environment: 'jsdom',
  },
})
