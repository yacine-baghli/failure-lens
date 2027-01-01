import { existsSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { EXAMPLES } from './shared/input.ts'

const bundled = EXAMPLES.filter((id) => {
  const path = 'public/examples/' + id
  const batch = JSON.parse(readFileSync(path + '/batch.json', 'utf8'))
  return batch.episodes.every(
    (_: unknown, i: number) =>
      existsSync(path + '/' + (i + 1) + '.mp4') && existsSync(path + '/' + (i + 1) + '.webp'),
  )
})
const saved = bundled.filter((id) => existsSync('public/examples/' + id + '/report.json'))
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist/web', target: 'es2022' },
  define: {
    'import.meta.env.VITE_CASES': JSON.stringify(bundled.join(',')),
    'import.meta.env.VITE_SAVED': JSON.stringify(saved.join(',')),
  },
})
