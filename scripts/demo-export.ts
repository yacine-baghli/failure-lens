/** Verify the browser downloads before reproducing the terminal shot. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { regression, runChallenge, type StressSet } from '../shared/challenge'
import { python } from '../shared/checks'
import type { Batch } from '../shared/types'
import { savedChecks } from '../src/device/saved'
import { program } from '../src/device/tasks'

const output = '.work/demo'
const read = (name: string) => readFileSync(name, 'utf8')
const shots = output + '/screen/'
const batch: Batch = JSON.parse(read('public/examples/place/batch.json'))
const stress: StressSet = JSON.parse(read('public/examples/place/challenges.json'))
const live = JSON.parse(read(shots + 'live.json'))
assert.deepEqual(program(live.raw), savedChecks, 'Inspect changed limits before cutting a new film.')
const test = regression(savedChecks, [
  ...batch.episodes.map((ep) => ({ samples: ep.samples, success: ep.success! })),
  ...runChallenge(stress, 120, savedChecks, 0.8),
])
assert.ok(read(shots + 'reward.py') === python(savedChecks), 'Unexpected reward download')
assert.ok(read(shots + 'test_reward.py') === test, 'Unexpected regression download')
// The checked bytes come from our local, typed exporter. No generated source from a model.
const result = execFileSync('python3', ['-I', '-'], { input: test, encoding: 'utf8', timeout: 10_000 })
assert.equal(result.trimEnd().split('\n').at(-1), '14/14 matched')
writeFileSync(output + '/regression.log', result)
console.log(result.trimEnd())
