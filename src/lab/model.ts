import type { Receipt } from '../device/tasks'
import type { Check, Sample } from '../../shared/types'

export const HZ = 240
export const SAMPLES = 120
export const DURATION = 1.6
export const DWELL = 0.5
export const SIDE = 0.078
export const FLOOR = 0.009
export const HALF_WIDTH = 0.101
export const X = 0.167
export const Y = -0.045
export const START = -0.14
export const CARRY_Z = 0.112 + SIDE / 2
export const TRAIN = 12
export const TEST = 48
export const START_DELAY = 40
export const STRESS_DELAY = 220
export const FIRST_SEED = 2027
export const FIRST_TEST = 100000 + FIRST_SEED
export const ENGINE = 'MuJoCo 4.2.0'

/** Milliseconds of command time relative to the first observation. null means never open. */
export type Action = number | null
export const ACTIONS: Action[] = [...Array.from({ length: 27 }, (_, i) => 150 + 50 * i), null]
export type Reward =
  | { kind: 'placement' }
  | { kind: 'release' }
  | { kind: 'guard'; check: Check; source: string; plan?: number }
  | {
      kind: 'program'
      check: Check
      source: string
      inference?: { receipt: Receipt; origin: 'saved' | 'live'; created: string; model: string }
    }
export type Point3 = [number, number, number]
export type Vector4 = [number, number, number, number]
export type Pose = { tcp: Point3; opening: number; target: Point3; q: Vector4 }
export type Failure = 'held' | 'outside' | 'unsettled' | 'late' | 'placed'
export type Trial = {
  seed: number
  command: Action
  openedAt: number | null
  touchedAt: number | null
  restedFor: number
  result: Failure
  samples: Sample[]
  poses: Pose[]
}
export type Score = { command: Action; xy: number; patch: number }
export type Training = {
  reward: Reward
  seed: number
  delay: number
  scores: Score[]
  selected: [Action, Action]
}
export type Pair = [Trial, Trial]
export type Experiment = {
  training: Training
  delay: number
  testSeed: number
  tests: Pair[]
}
export type Request = {
  reward: Reward
  delay: number
  seed: number
  testSeed: number
  training?: Training
}
export type Update =
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'complete'; experiment: Experiment }
  | { kind: 'error'; message: string }

export const initialRequest: Request = {
  seed: FIRST_SEED,
  testSeed: FIRST_TEST,
  reward: { kind: 'placement' },
  delay: START_DELAY,
}

export const toNum = (x: number, digits = 7) => +x.toFixed(digits)
export function xyReward(distance: number) {
  return Math.exp(-((distance / 0.24) ** 2))
}

export function samplePose(trial: Trial, seconds: number): Pose {
  const at = Math.min(trial.poses.length - 1, Math.max(0, seconds * SAMPLES))
  const a = trial.poses[Math.floor(at)],
    b = trial.poses[Math.ceil(at)]
  if (a === b) return a
  const frac = at - Math.floor(at)
  const mix = (x: number, y: number) => x + (y - x) * frac
  const blend = (a: Point3, b: Point3) => a.map((x, i) => mix(x, b[i])) as Point3
  const q = a.q.map((x, i) => mix(x, b.q[i])) as Vector4
  const norm = Math.hypot(...q)
  return {
    tcp: blend(a.tcp, b.tcp),
    opening: mix(a.opening, b.opening),
    target: blend(a.target, b.target),
    q: q.map((x) => x / norm) as Vector4,
  }
}
