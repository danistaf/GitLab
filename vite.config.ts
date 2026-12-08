/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  // en GitHub Pages la web vive en https://danistaf.github.io/GitLab/; en desarrollo, en la raíz
  base: command === 'build' ? '/GitLab/' : '/',
  plugins: [react()],
  // puerto propio para no chocar con otros proyectos (ViteLab usa el 5173)
  server: { port: 5180, strictPort: true, open: true },
  preview: { port: 4180, strictPort: true },
  // el motor de Git y las 53 lecciones van juntos (~200 kB comprimido): aviso solo por encima de 800 kB sin comprimir
  build: { chunkSizeWarningLimit: 800 },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
}))
