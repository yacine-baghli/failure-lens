import type { Batch } from '../../shared/types'
import { captured, provenance, savedChecks } from '../device/saved'
import { python } from '../../shared/checks'
import {
  DURATION,
  DWELL,
  ENGINE,
  HZ,
  SAMPLES,
  TEST,
  TRAIN,
  type Experiment,
  type Reward,
  type Trial,
} from './model'
import { payout, summarize } from './simulator'

export const signals = {
  height_m: 'Lowest point of the cube above the table. The tray floor is at 0.009 m.',
  held: '1 while the gripper holds the cube, 0 after release.',
  speed_mps: 'Cube center speed in m/s. At rest means at most 0.02.',
  gap_m: 'Gripper opening in meters.',
  offset_m: 'Maximum of absolute horizontal center offsets from the tray, in meters. Target <= 0.062.',
  xy_distance_to_tray_m: 'Horizontal Euclidean distance between cube and tray centers in meters.',
}

export const rewardName = (r: Reward) =>
  r.kind === 'placement' ? 'Release + settle' : r.kind === 'release' ? 'Distance + open' : r.source
export const commandTime = (t: number | null) => (t === null ? 'Never' : t + ' ms')
export const reason = (t: Trial) => {
  switch (t.result) {
    case 'held':
      return 'Still held'
    case 'placed':
      return 'Placed'
    case 'outside':
      return 'Outside tray'
    case 'unsettled':
      return t.touchedAt === null ? 'In flight' : 'Still moving'
    case 'late':
      return 'Too late'
  }
}

export function batchFor(trials: Trial[]): Batch {
  return {
    task: 'Place the orange cube inside the blue tray. Release it and let it rest for 0.5 s.',
    criterion:
      'For the final half second, the cube must be free, centered within 62 mm per horizontal axis, on the floor (9 ± 2 mm above the bench) and moving at most 20 mm/s. Reference labels use the full footprint and actual physical contact at 240 Hz.',
    rewardFn: 'reward = exp(-((xy_distance_to_tray_m / 0.24) ** 2))',
    signals,
    threshold: 0.8,
    episodes: trials.map((t, i) => ({
      name: 'Controller ' + String.fromCharCode(65 + i),
      duration: DURATION,
      success: t.result === 'placed',
      samples: t.samples,
    })),
  }
}

export function exportLab(e: Experiment, index: number) {
  const { training, delay, testSeed, tests } = e
  return {
    engine: ENGINE,
    hz: HZ,
    logHz: SAMPLES,
    trainSeedsPerAction: TRAIN,
    testPairs: TEST,
    durationSeconds: DURATION,
    requiredRestSeconds: DWELL,
    assumptions:
      'Kinematic grasp. MuJoCo integrates the free cube from release. Only the open command time is optimized.',
    commandUnits: 'ms. null keeps the gripper closed.',
    training,
    delay,
    testSeed,
    selectedPair: index + 1,
    rewardSource:
      training.reward.kind === 'placement'
        ? { ...provenance, receipt: captured[0] }
        : training.reward.kind === 'program' && training.reward.inference
          ? training.reward.inference
          : 'Manual',
    rewards: {
      A: 'exp(-((xy_distance_to_tray_m/0.24)**2))',
      B:
        training.reward.kind === 'release'
          ? '(1-held)*exp(-((xy_distance_to_tray_m/0.24)**2))'
          : python(training.reward.kind === 'program' ? training.reward.check : savedChecks),
    },
    scoreboard: [summarize(e, 0), summarize(e, 1)],
    heldOut: tests.map((pair) =>
      pair.map((t, i) => ({
        seed: t.seed,
        command: t.command,
        openedAt: t.openedAt,
        touchedAt: t.touchedAt,
        restedFor: t.restedFor,
        result: t.result,
        reward: payout(t, i ? training.reward : undefined),
      })),
    ),
    originalDistanceLog: batchFor(tests[index]),
  }
}
