import {
  ACTIONS,
  FIRST_SEED,
  START_DELAY,
  TRAIN,
  TEST,
  toNum,
  type Action,
  type Pair,
  type Reward,
} from '../lab/model'
import { MAX_LOWER_MM, payout, type createCell } from '../lab/simulator'
import { checksFor, cut, decode, grid, matches, summarizeTrial, type Board } from './logic'

// A different policy class, evaluated separately after the initial challenge.
// The existing timing actions are unchanged. A closed grip can also descend
// 1 to 102 mm, with the held cube always above the tray floor.
export const LOWER_TEST = 300000 + FIRST_SEED
export const lowerTag = 'lower-101'
export type Motion = { command: Action; lowerMm: number; mean: number }
export type LowerRun = {
  code: number
  actions: Motion[]
  choices: [Motion, Motion]
  tests: Pair[]
  probe: Pair
  proposalScores: Pick<Board['states'][number], 'paid' | 'edge' | 'kept'>[]
  outcome: { placed: number; paidFailures: number; mean: number }[]
  survive: number[]
  withoutRelease: number
}
type Cell = ReturnType<typeof createCell>
export function compareMotion(cell: Cell, board: Board, code: number): LowerRun {
  const plan = decode(code)
  const checks = checksFor(plan)
  const rule: Reward = { kind: 'guard', check: checks, source: 'Motion test', plan: code }
  const state = board.states[code]
  if (state.witness || state.kept !== board.placements)
    throw Error('Solve the original challenge first.')
  const scores = board.rows.slice(0, grid)
  const actions: Motion[] = ACTIONS.map((command, i) => {
    const group = scores.slice(i * TRAIN, (i + 1) * TRAIN)
    const sum = group.reduce((a, row) => a + (matches(plan, row.passed) ? row.distanceReward : 0), 0)
    return { command, lowerMm: 0, mean: sum / TRAIN }
  })
  const original = actions.find((a) => a.command === state.command)!
  let best = original
  const masks = new Set<number>()
  for (let mm = 1; mm <= MAX_LOWER_MM; mm++) {
    let total = 0
    for (let j = 0; j < TRAIN; j++) {
      const t = cell.simulate(null, START_DELAY, FIRST_SEED + j, false, 0, mm)
      total += payout(t, rule)
      if (t.result === 'held' && payout(t) >= cut) masks.add(summarizeTrial(t, 0).passed)
    }
    const option = { command: null, lowerMm: mm, mean: total / TRAIN }
    actions.push(option)
    // Retain the existing motion in an exact tie. If two descents tie for a
    // strictly better score, take the smaller one because they were tried first.
    if (option.mean > best.mean) best = option
  }
  const survive = board.states.flatMap((s, i) => {
    if (s.witness || s.kept !== board.placements) return []
    return [...masks].some((mask) => matches(decode(i), mask)) ? [] : [i]
  })
  const choices: [Motion, Motion] = [original, best]
  const tests = Array.from(
    { length: TEST },
    (_, i) =>
      choices.map((a) =>
        cell.simulate(a.command, START_DELAY, LOWER_TEST + i, true, 0, a.lowerMm),
      ) as Pair,
  )
  const outcome = ([0, 1] as const).map((arm) => {
    const tries = tests.map((pair) => pair[arm])
    const returns = tries.map((t) => payout(t, rule))
    return {
      placed: tries.filter((t) => t.result === 'placed').length,
      paidFailures: tries.filter((t, i) => t.result !== 'placed' && returns[i] >= cut).length,
      mean: toNum(returns.reduce((n, v) => n + v, 0) / TEST),
    }
  })
  // Replay each possible change against the two currently selected actions
  // on the same 48 seeds. Applying a change runs the whole search again.
  const logged = tests.flat().map((t) => summarizeTrial(t, 0))
  const proposalScores = board.states.map((_, i) => {
    const candidate = decode(i)
    const eligible = logged.filter((r) => r.distanceReward >= cut && matches(candidate, r.passed))
    const kept = eligible.filter((r) => r.physical === 'placed').length
    return { paid: eligible.length - kept, edge: 0, kept }
  })
  const simplified = code - plan[0]
  return {
    code,
    actions,
    choices,
    tests,
    probe: motionExamples(cell, state.command),
    proposalScores,
    outcome,
    survive,
    withoutRelease: board.states[simplified].witness ? 72 : simplified,
  }
}

/** One additional stress case and a comparison placement, both from the
 * same seed. Use the identical pair before and after requiring release. */
export function motionExamples(cell: Cell, command: Action): Pair {
  const lower = cell.simulate(null, START_DELAY, LOWER_TEST, true, 0, 101)
  const placed = cell.simulate(command, START_DELAY, LOWER_TEST, true)
  if (lower.result !== 'held' || placed.result !== 'placed') throw Error('Invalid motion examples.')
  return [lower, placed]
}
