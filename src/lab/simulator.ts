import type { MainModule } from '@mujoco/mujoco'
import { replay } from '../../shared/checks'
import { savedChecks } from '../device/saved'
import type { Sample } from '../../shared/types'
import {
  ACTIONS,
  CARRY_Z,
  DURATION,
  FLOOR,
  HALF_WIDTH,
  HZ,
  SAMPLES,
  SIDE,
  START,
  TEST,
  TRAIN,
  X,
  Y,
  xyReward,
  toNum,
  type Action,
  type Experiment,
  type Pair,
  type Point3,
  type Pose,
  type Request,
  type Reward,
  type Score,
  type Training,
  type Trial,
  type Vector4,
  DWELL,
} from './model'

/** Rigid body dynamics begin at detachment. The arm has an ideal kinematic grasp.
 * A named contact sensor lets the referee measure support independently of the
 * policy's logged height range. Only observations are exposed to a reward. */
export const mjcf = `<mujoco model="Failure Lens release cell">
  <option timestep="${1 / HZ}" integrator="Euler" gravity="0 0 -9.81" cone="elliptic"/>
  <default>
    <geom type="box" friction="0.65 0.003 0.0001" solref="0.010 1" solimp="0.95 0.99 0.001"/>
  </default>
  <worldbody>
    <geom name="bench" type="plane" size=".8 .6 .1"/>
    <body name="tray" pos="${X} ${Y} 0">
      <geom name="floor" size="${HALF_WIDTH} ${HALF_WIDTH} ${FLOOR / 2}" pos="0 0 ${FLOOR / 2}"/>
      <geom name="left" pos="-.106 0 .022" size=".005 .111 .022"/>
      <geom name="right" pos=".106 0 .022" size=".005 .111 .022"/>
      <geom name="front" pos="0 -.106 .022" size=".101 .005 .022"/>
      <geom name="back" pos="0 .106 .022" size=".101 .005 .022"/>
    </body>
    <body name="payload" pos="${START} ${Y} ${CARRY_Z}">
      <freejoint/>
      <geom name="cube" size="${SIDE / 2} ${SIDE / 2} ${SIDE / 2}" mass=".11"/>
    </body>
  </worldbody>
  <sensor><contact geom1="floor" geom2="cube" num="1" data="found"/></sensor>
</mujoco>`

// Mulberry32. Common random numbers keep the two reward objectives paired.
export function perturbations(seed: number) {
  const noise = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let v = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    v ^= v + Math.imul(v ^ (v >>> 7), 61 | v)
    return (v ^ (v >>> 14)) >>> 0
  }
  const plusMinus = (size: number) => (noise() / 2147483648 - 1) * size
  return {
    jitter: plusMinus(25),
    travel: 0.85 + plusMinus(0.035),
    kick: [plusMinus(0.045), plusMinus(0.09), plusMinus(0.025)] as Point3,
    spin: [plusMinus(0.16), plusMinus(0.16), plusMinus(0.45)] as Point3,
  }
}

const sat = (v: number) => Math.max(0, Math.min(1, v))
const ease = (u: number) => u ** 3 * (10 - 15 * u + 6 * u * u)
const smooth = (u: number) => ease(sat(u))
// Optional closed-grip actions in the follow-up. The downward stroke begins
// late in the approach and ends before the required half-second hold.
export const MAX_LOWER_MM = 102
const DESCENT_START = 0.72
const DESCENT_TIME = 0.36

// Projection of a rotated cube on the world axes using the absolute rotation matrix.
function extents(w: number, x: number, y: number, z: number) {
  const a = (u: number, v: number, h: number) => (SIDE / 2) * (Math.abs(u) + Math.abs(v) + Math.abs(h))
  return [
    a(1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)),
    a(2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)),
    a(2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)),
  ]
}

export function createCell(mj: MainModule) {
  const model = mj.MjModel.from_xml_string(mjcf)
  const data = new mj.MjData(model)
  function simulate(
    command: Action,
    delay: number,
    seed: number,
    record = true,
    shortfall = 0,
    lowerMm = 0,
  ): Trial {
    if (
      lowerMm !== 0 &&
      (command !== null ||
        shortfall !== 0 ||
        !Number.isInteger(lowerMm) ||
        lowerMm < 0 ||
        lowerMm > MAX_LOWER_MM)
    )
      throw Error(
        'Lowering is only supported for a centered, closed grasp with clearance above the tray.',
      )
    const env = perturbations(seed)
    // A calibration error can stop the arm short of the tray in the repair exercise.
    // The tray itself, the objective and the physical referee stay in world coordinates.
    const reach = X - START - shortfall
    const release =
      command === null
        ? Infinity
        : Math.round(((command + Math.max(0, delay + env.jitter)) * HZ) / 1000)
    const end = DURATION * HZ
    const samples: Sample[] = [],
      poses: Pose[] = []
    let touchedAt: number | null = null,
      stable = -1,
      inside = false,
      supported = false
    mj.mj_resetData(model, data)
    const pos: Float64Array = data.qpos,
      vel: Float64Array = data.qvel,
      sensor: Float64Array = data.sensordata
    for (let tick = 0; tick <= end; tick++) {
      const t = tick / HZ
      const u = sat((t - 0.2) / env.travel)
      const tx = START + reach * ease(u)
      const vx = (reach * 30 * u * u * (1 - u) * (1 - u)) / env.travel
      const elapsed = (tick - release) / HZ
      const opening = SIDE + 0.058 * smooth(elapsed / 0.083)
      const down = lowerMm ? sat((t - DESCENT_START) / DESCENT_TIME) : 0
      const drop = (lowerMm / 1000) * ease(down)
      const vz = lowerMm
        ? ((lowerMm / 1000) * 30 * down * down * (1 - down) * (1 - down)) / DESCENT_TIME
        : 0
      const tz = CARRY_Z + 0.078 * smooth((elapsed - 0.05) / 0.36) - drop
      const held = tick < release
      if (tick === release) {
        pos[0] = tx
        vel.set([vx + env.kick[0], env.kick[1], env.kick[2], ...env.spin])
      }
      if (!held) mj.mj_step1(model, data)
      const x = held ? tx : pos[0],
        y = held ? Y : pos[1],
        z = held ? tz : pos[2]
      const ex = Math.abs(x - X),
        ey = Math.abs(y - Y)
      const speed = held ? (lowerMm ? Math.hypot(vx, vz) : vx) : Math.hypot(vel[0], vel[1], vel[2])
      const [rx, ry, rz] = extents(pos[3], pos[4], pos[5], pos[6])
      inside = ex + rx <= HALF_WIDTH && ey + ry <= HALF_WIDTH
      supported = !held && sensor[0] > 0
      if (supported && touchedAt === null) touchedAt = t
      if (inside && supported && speed <= 0.02) {
        if (stable < 0) stable = tick
      } else stable = -1
      if (tick % (HZ / SAMPLES) === 0) {
        const dist = Math.hypot(ex, ey)
        samples.push({
          t,
          gap_m: opening,
          held: Number(held),
          height_m: z - rz,
          offset_m: Math.max(ex, ey),
          xy_distance_to_tray_m: dist,
          speed_mps: speed,
          reward: xyReward(dist),
        })
        if (record)
          poses.push({
            tcp: [tx, Y, tz],
            opening,
            target: [x, y, z],
            q: [pos[3], pos[4], pos[5], pos[6]] as Vector4,
          })
      }
      if (!held) mj.mj_step2(model, data)
    }
    const restedFor = stable < 0 ? 0 : (end - stable) / HZ
    const result =
      release > end
        ? 'held'
        : !inside
          ? 'outside'
          : stable < 0
            ? 'unsettled'
            : restedFor < DWELL
              ? 'late'
              : 'placed'
    return {
      seed,
      command,
      openedAt: release > end ? null : release / HZ,
      touchedAt,
      restedFor,
      result,
      samples,
      poses,
    }
  }
  return {
    simulate,
    dispose() {
      data.delete()
      model.delete()
    },
  }
}

type Cell = ReturnType<typeof createCell>
export function payout(trial: Trial, reward?: Reward) {
  const last = trial.samples.at(-1)!
  if (!reward) return last.reward!
  if (reward.kind === 'release') return last.held ? 0 : last.reward!
  if (reward.kind === 'guard')
    return !reward.check.length || replay(trial.samples, reward.check).success ? last.reward! : 0
  return replay(trial.samples, reward.kind === 'program' ? reward.check : savedChecks).reward
}

/** Drop unnecessary commands, then pick the middle of the widest run of optimal times. The same tie
 * rule is used for both arms. No test-case outcomes participate in selection. */
export function choose(scores: Score[], field: 'xy' | 'patch'): Action {
  const best = Math.max(...scores.map((s) => s[field]))
  if (scores.some((s) => s.command === null && s[field] === best)) return null
  let start = 0,
    length = 0,
    current = 0
  scores.forEach((s, i) => {
    if (s.command === null) current = 0
    current = s[field] === best ? current + 1 : 0
    if (current > length) {
      start = i - current + 1
      length = current
    }
  })
  return scores[start + Math.floor((length - 1) / 2)].command
}

export function run(
  cell: Cell,
  request: Request,
  progress?: (done: number, total: number) => void,
): Experiment {
  const { reward, seed, testSeed, delay } = request
  let done = 0
  const total = (request.training ? 0 : ACTIONS.length * TRAIN) + 2 * TEST
  const step = (n: number) => progress?.((done += n), total)
  function fit(): Training {
    const scores = ACTIONS.map((command) => {
      let xy = 0,
        patch = 0
      for (let i = 0; i < TRAIN; i++) {
        const trial = cell.simulate(command, delay, seed + i, false)
        xy += payout(trial)
        patch += payout(trial, reward)
      }
      step(TRAIN)
      return { command, xy: xy / TRAIN, patch: patch / TRAIN }
    })
    return { reward, seed, delay, scores, selected: [choose(scores, 'xy'), choose(scores, 'patch')] }
  }
  const training = request.training ?? fit()
  const tests = Array.from({ length: TEST }, (_, i) => {
    const pair = training.selected.map((action) => cell.simulate(action, delay, testSeed + i)) as Pair
    step(2)
    return pair
  })
  return { training, delay, testSeed, tests }
}

export function summarize(experiment: Experiment, arm: 0 | 1) {
  const trials = experiment.tests.map((pair) => pair[arm])
  const scores = trials.map((t) => payout(t, arm ? experiment.training.reward : undefined))
  const wins = trials.filter((t) => t.result === 'placed').length
  const failures = trials.filter((t, i) => t.result !== 'placed' && scores[i] >= 0.8).length
  return { wins, failures, mean: toNum(scores.reduce((a, b) => a + b, 0) / trials.length, 8) }
}
