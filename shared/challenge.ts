import { python, replay } from './checks.js'
import type { Check, Sample } from './types.js'

/** Compact public telemetry. Each row is aligned with the named columns. */
export interface StressSet {
  columns: string[]
  hz: number
  cases: { name: string; note: string; success: boolean; values: number[][] }[]
}

export type TestCase = { samples: Sample[]; success: boolean }

export function runChallenge(stress: StressSet, hz: number, check: Check, threshold: number) {
  const step = stress.hz / hz
  if (!Number.isSafeInteger(step) || step < 1) throw Error('Select a supported sampling rate.')
  return stress.cases.map((c) => {
    const samples = c.values
      .filter((_, i) => i % step === 0)
      .map((values) => Object.fromEntries(stress.columns.map((col, i) => [col, values[i]])) as Sample)
    const original = samples.at(-1)!.reward!
    const fixed = replay(samples, check)
    return {
      name: c.name,
      note: c.note,
      samples,
      success: c.success,
      original,
      fixed,
      before: original >= threshold !== c.success,
      after: fixed.success !== c.success,
    }
  })
}

/** Self-contained regression files contain only measured numeric data and booleans.
 * No task, filename, reward source or generated narrative is interpolated. */
export function regression(check: Check, cases: TestCase[]) {
  if (!cases.length) throw Error('At least one labeled example is needed.')
  const names = ['t', ...new Set(check.map((c) => c.signal))]
  const tests = cases.map((c) => [c.success, c.samples.map((s) => names.map((k) => s[k] ?? null))])
  const encoded = JSON.stringify(JSON.stringify(tests))
  return (
    python(check) +
    `
# Frozen outcomes. Run with python3. Mismatches return a nonzero exit status.
# Logged and consensus labels require review before use as ground truth.
def test_reward():
    import json
    names = ${JSON.stringify(names)}
    cases = json.loads(${encoded})
    failures = []
    for i, (expected, values) in enumerate(cases, 1):
        rows = [dict(zip(names, row)) for row in values]
        passed, score = success(rows), reward(rows)
        correct = passed == expected and (score == 1.0 if expected else 0.0 <= score <= 0.15)
        if not correct:
            failures.append(i)
        print(f"Case {i:02d}   expected={expected}   success={passed}   reward={score:.3f}")
    print(f"{len(cases)-len(failures)}/{len(cases)} matched")
    if failures:
        raise AssertionError(f"Review cases {failures}")


if __name__ == "__main__":
    test_reward()
`
  )
}
