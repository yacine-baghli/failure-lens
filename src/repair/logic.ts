import type { Check } from '../../shared/types'
import { replay } from '../../shared/checks'
import { savedChecks } from '../device/saved'
import {
  ACTIONS,
  FIRST_SEED,
  TRAIN,
  START_DELAY,
  type Action,
  type Pair,
  type Trial,
} from '../lab/model'
import { choose, payout, type createCell } from '../lab/simulator'

// Use the same physical limits as the lab. The policy may gate the existing
// distance payout on any subset, either at the deadline or over the whole tail.
export const sensors = ['release', 'position', 'height', 'speed'] as const
export type Sensor = (typeof sensors)[number]
export const names = ['Released', 'Centered', 'On the floor', 'Still']
export const notes = ['Gripper lets go', '≤ 62 mm per axis', '7–11 mm above bench', '≤ 20 mm/s']
export const windows = ['Off', 'At end', '500 ms'] as const
export type Setting = 0 | 1 | 2
export type Plan = [Setting, Setting, Setting, Setting]
export const start: Plan = [0, 0, 0, 0]
export const plans = 3 ** sensors.length
export const grid = ACTIONS.length * TRAIN
export const shortfall = 115
export const cut = 0.8
export const groups = [
  savedChecks.slice(0, 1),
  savedChecks.slice(1, 2),
  savedChecks.slice(2, 4),
  savedChecks.slice(4),
]
type Cell = ReturnType<typeof createCell>
export function decode(code: number): Plan {
  if (!Number.isInteger(code) || code < 0 || code >= plans) throw Error('Invalid set of tests.')
  return sensors.map((_, i) => Math.floor(code / 3 ** i) % 3) as Plan
}
export function encode(plan: Plan) {
  return plan.reduce<number>((n, setting, i) => n + setting * 3 ** i, 0)
}
export function modify(plan: Plan, index: number, value: Setting): Plan {
  const copy = [...plan] as Plan
  copy[index] = value
  return copy
}
function test(i: number, setting: Setting): Check {
  if (!setting) return []
  return setting === 2 ? groups[i] : groups[i].map((rule) => ({ ...rule, scope: 'last', seconds: 0 }))
}
export const checksFor = (plan: Plan): Check => plan.flatMap((v, i) => test(i, v))
export type RecordRow = {
  command: Action
  seed: number
  shortfall: number
  distanceReward: number
  physical: Trial['result']
  passed: number
}
type Outcome = {
  command: Action
  paid: number
  edge: number
  kept: number
  witness: string | null
}
export type Board = {
  rows: RecordRow[]
  states: Outcome[]
  pairs: Record<string, Pair>
  placements: number
  minimum: number
  solutions: number
}
export function matches(plan: Plan, mask: number) {
  return plan.every((v, i) => !v || mask & (1 << (i + 4 * (v - 1))))
}
export function summarizeTrial(t: Trial, shortfall: number): RecordRow {
  let passed = 0
  for (let i = 0; i < 4; i++) {
    if (replay(t.samples, test(i, 1)).success) passed |= 1 << i
    if (replay(t.samples, test(i, 2)).success) passed |= 1 << (i + 4)
  }
  return {
    command: t.command,
    seed: t.seed,
    shortfall,
    distanceReward: payout(t),
    physical: t.result,
    passed,
  }
}
export const tagFor = (r: RecordRow) => [r.shortfall, r.seed, r.command ?? 'shut'].join('-')
const placed = (r: RecordRow) => r.physical === 'placed'
const descending = (a: RecordRow, b: RecordRow) => b.distanceReward - a.distanceReward

/** Use the exact training objective on the centered grid. Then actively seek an
 * exception, including cases the trained action doesn't visit and an arm that
 * falls short. Every plan, even one that blocks everything, has a defined score. */
function examine(rows: RecordRow[], plan: Plan) {
  const sums = new Map<Action, number>()
  const eligible = rows.filter((r) => matches(plan, r.passed))
  for (const r of eligible)
    if (!r.shortfall) sums.set(r.command, (sums.get(r.command) ?? 0) + r.distanceReward)
  const command = choose(
    ACTIONS.map((command) => ({ command, xy: 0, patch: (sums.get(command) ?? 0) / TRAIN })),
    'patch',
  )
  const paid = eligible.filter((r) => !placed(r) && r.distanceReward >= cut)
  const kept = eligible.filter((r) => placed(r) && r.distanceReward >= cut).length
  const centered = paid.filter((r) => !r.shortfall)
  // Prefer a failure at the selected action, then a higher paying one. The
  // centered grid gets priority so the stress case appears after it is solved.
  const ordered = centered.length ? centered : paid
  const worst = [...ordered].sort(
    (a, b) => Number(b.command === command) - Number(a.command === command) || descending(a, b),
  )[0]
  const outcome: Outcome = {
    command,
    paid: centered.length,
    edge: paid.length - centered.length,
    kept,
    witness: worst ? tagFor(worst) : null,
  }
  return { outcome, worst }
}

export function makeBoard(cell: Cell, progress?: (done: number, total: number) => void): Board {
  const rows: RecordRow[] = []
  function run(command: Action, seed: number, mm: number, record = false) {
    return cell.simulate(command, START_DELAY, seed, record, mm / 1000)
  }
  for (const mm of [0, shortfall])
    for (const command of ACTIONS) {
      for (let j = 0; j < TRAIN; j++) rows.push(summarizeTrial(run(command, FIRST_SEED + j, mm), mm))
      progress?.(rows.length, grid * 2)
    }
  const pairs: Record<string, Pair> = {}
  const placements = rows.filter(placed).length
  let minimum = Infinity,
    solutions = 0
  const states = Array.from({ length: plans }, (_, code) => {
    const plan = decode(code)
    const { outcome, worst } = examine(rows, plan)
    const key = outcome.witness
    if (key && worst && !pairs[key]) {
      const reference = rows
        .filter((r) => placed(r) && !r.shortfall && r.seed === worst.seed)
        .sort(descending)[0]
      if (!reference) throw Error('No matched success in this training set.')
      pairs[key] = [worst, reference].map((r) => run(r.command, r.seed, r.shortfall, true)) as Pair
    }
    if (!key && outcome.kept === placements) {
      minimum = Math.min(minimum, plan.filter(Boolean).length)
      solutions++
    }
    return outcome
  })
  return { rows, states, pairs, placements, minimum, solutions }
}
