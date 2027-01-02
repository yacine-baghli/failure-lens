import { existsSync, readFileSync } from 'node:fs'
import { browserBindings } from './src/lab/bindings.ts'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { example } from './server/input.ts'
import { digest, validateSaved } from './server/cache.ts'
import { EXAMPLES } from './shared/input.ts'

const bundled = EXAMPLES.filter((id) => {
  const path = 'public/examples/' + id
  const batch = JSON.parse(readFileSync(path + '/batch.json', 'utf8'))
  return batch.episodes.every(
    (_: unknown, i: number) =>
      existsSync(path + '/' + (i + 1) + '.mp4') && existsSync(path + '/' + (i + 1) + '.webp'),
  )
})
export default defineConfig(async () => {
  const saved: Record<string, { batch: string; report: string }> = {}
  for (const id of bundled) {
    const root = 'public/examples/' + id
    const path = root + '/report.json'
    if (!existsSync(path)) continue
    try {
      const file = readFileSync(path, 'utf8')
      validateSaved(await example(id, 'public'), JSON.parse(file))
      saved[id] = { batch: digest(readFileSync(root + '/batch.json', 'utf8')), report: digest(file) }
    } catch (error) {
      throw new Error(
        'Invalid ' +
          path +
          '. Regenerate it with npm run cache -- ' +
          id +
          ' or remove the stale cache before building.',
        { cause: error },
      )
    }
  }
  return {
    base: './',
    plugins: [react()],
    server: { watch: { ignored: ['**/.work/**', '**/.venv/**'] } },
    worker: { format: 'es' as const, plugins: () => [browserBindings()] },
    build: { outDir: 'dist/web', target: 'es2022' },
    define: {
      'import.meta.env.VITE_CASES': JSON.stringify(bundled.join(',')),
      'import.meta.env.VITE_SAVED': JSON.stringify(saved),
    },
  }
})
