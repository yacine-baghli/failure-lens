import { mkdir, rename, writeFile } from 'node:fs/promises'
import { inputDigest, validateSaved } from '../server/cache.js'
import { EXAMPLES } from '../shared/input.js'
import { results } from '../shared/checks.js'
import { example } from '../server/input.js'
import { analyze } from '../server/pipeline.js'
import { safeError } from '../server/gemini.js'

const ids = process.argv.slice(2)
for (const id of ids.length ? ids : EXAMPLES) {
  try {
    const input = await example(id, 'public')
    const report = await analyze(input, (m) => {
      if (m.type === 'progress') console.log(id, m.detail)
    })
    const rows = results(input.batch, report)
    console.log(
      id,
      report.model,
      report.usage,
      rows.map((r) => [r.success, r.predicted, r.fixed.success]),
    )
    const record = { inputs: inputDigest(input), report }
    const json = JSON.stringify(record, null, 2) + '\n'
    validateSaved(input, JSON.parse(json))
    await mkdir('.work', { recursive: true })
    const temp = `.work/${id}-${process.pid}-report.tmp`
    await writeFile(temp, json)
    await rename(temp, `public/examples/${id}/report.json`)
  } catch (e) {
    const error = safeError(e)
    console.error(id, error.code, error.message)
    if (process.env.DIAGNOSE)
      console.error(
        (e as Error).message
          .replaceAll(process.env.GEMINI_API_KEY || '********', '[redacted]')
          .slice(0, 750),
      )
    process.exitCode = 1
    break
  }
}
