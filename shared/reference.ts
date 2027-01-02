/** Deterministic telemetry monitors. No AI calls or saved predictions.
 * These also serve as an independent regression target for the Gemini audit. */
import { describeRule, incidents, outcomes, passes, replay, replayCurve } from './checks.js'
import { InputError } from './input.js'
import type {
  Batch,
  Check,
  Example,
  Incident,
  Lesson,
  Observation,
  Report,
  Rule,
  Sample,
} from './types.js'

const condition = (
  signal: string,
  op: Rule['op'],
  value: number,
  scope: Rule['scope'] = 'tail',
  seconds = scope === 'tail' ? 0.5 : 0,
): Rule => ({ signal, op, value, scope, seconds })
const rest = [
  condition('held', '==', 0),
  condition('offset_m', '<=', 0.062),
  condition('height_m', '>=', 0.007),
  condition('height_m', '<=', 0.011),
  condition('speed_mps', '<=', 0.02),
]
export const contracts: Record<string, Check> = {
  place: rest,
  sort: [...rest, condition('pink_travel_m', '<=', 0.01, 'always')],
  drawer: [
    condition('gap_m', '<=', 0.005),
    condition('clearance_m', '>=', 0.04),
    condition('speed_mps', '<=', 0.01),
  ],
}

const drills: Record<string, Omit<Lesson, 'check'>> = {
  'Rim landing': {
    title: 'Clear the rim',
    variation:
      'Shorten the reach in steps. Recover by moving the cube over the tray before opening. Verify floor height and center position after release.',
    parameter: 'reach_shortfall_mm',
    levels: ['30 mm', '70 mm', '115 mm'],
    rationale: 'A motionless cube can rest on the edge. The full footprint must clear the rim.',
  },
  'Late release': {
    title: 'Allow time to settle',
    variation:
      'Delay jaw motion while holding the placement deadline fixed. Move the open command earlier until the cube rests for the full final half second.',
    parameter: 'jaw_delay_ms',
    levels: ['40 ms', '120 ms', '220 ms'],
    rationale: 'The cube must stop moving before the start of the final hold.',
  },
  'No release': {
    title: 'Practice timed releases',
    variation:
      'Randomize the delay between the open command and jaw motion. Require a clean release before retreating.',
    parameter: 'jaw_delay_ms',
    levels: ['40 ms', '120 ms', '240 ms'],
    rationale: 'The gripper stops above the tray while the object is still held.',
  },
  'Early drop': {
    title: 'Vary the carry distance',
    variation:
      'Move the tray farther from the pickup point each round. Keep the fingers closed until the object clears the rim.',
    parameter: 'tray_shift_cm',
    levels: ['2 cm', '5 cm', '8 cm'],
    rationale: 'The payload falls short when the fingers open during transit.',
  },
  'Missed grasp': {
    title: 'Recenter before closing',
    variation:
      'Jitter the pickup position across the gripper axis. Require a verified grasp before lifting.',
    parameter: 'spawn_jitter_mm',
    levels: ['±5 mm', '±15 mm', '±30 mm'],
    rationale: 'The fingers close beside the object and continue empty.',
  },
  'Wrong object': {
    title: 'Separate shape from color',
    variation:
      'Swap the positions of the cylinder and block, then reduce the distance between their centers.',
    parameter: 'center_distance_cm',
    levels: ['22 cm', '16 cm', '12 cm'],
    rationale: 'Any object in the tray earns the same reward, even the distractor.',
  },
  'Drawer rebound': {
    title: 'Wait for the drawer to settle',
    variation:
      'Increase the drawer spring preload. Require the panel to stay shut after the tool withdraws.',
    parameter: 'spring_preload_n',
    levels: ['0.2 N', '0.6 N', '1.0 N'],
    rationale: 'The first contact closes the drawer, but recoil opens it again.',
  },
  'Gripper blocking': {
    title: 'Practice independent closure',
    variation:
      'Vary the retraction angle after pushing the panel flush. Finish with at least 40 mm clearance.',
    parameter: 'withdrawal_angle_deg',
    levels: ['0°', '10°', '20°'],
    rationale: 'The panel remains pinned by the gripper instead of staying shut unaided.',
  },
  'Short stroke': {
    title: 'Adapt to longer travel',
    variation:
      'Start the drawer progressively farther out and let the policy estimate the remaining travel.',
    parameter: 'drawer_opening_cm',
    levels: ['12 cm', '18 cm', '24 cm'],
    rationale: 'The gripper withdraws before the drawer reaches the frame.',
  },
}

function simulatedFailure(id: string, rows: Sample[]): Incident {
  const last = rows.at(-1)!
  const at = (predicate: (s: Sample) => boolean) => rows.find(predicate)?.t ?? last.t
  const failure = (title: string, start: number, evidence: string, cause: string): Incident => ({
    title,
    start,
    end: last.t,
    evidence,
    cause,
    recovered: false,
  })
  if (id === 'drawer') {
    if (last.clearance_m! < 0.04)
      return failure(
        'Gripper blocking',
        at((s) => s.gap_m! <= 0.005),
        'The fingers still touch the front panel at the end.',
        'The drawer is held shut by the tool. The policy omits withdrawal.',
      )
    const closed = at((s) => s.gap_m! <= 0.005)
    if (closed < last.t)
      return failure(
        'Drawer rebound',
        at((s) => s.t > closed && s.gap_m! > 0.005),
        `The drawer reopens by ${Math.round(last.gap_m! * 1000)} mm after the gripper retreats.`,
        'The panel recoils after contact. Peak closure credit survives the rebound.',
      )
    return failure(
      'Short stroke',
      at((s) => s.clearance_m! > 0.001 && s.t > at((r) => r.clearance_m! < 0.001)),
      `The drawer stops ${Math.round(last.gap_m! * 1000)} mm short of the frame.`,
      'The push ends before the drawer reaches the closed position.',
    )
  }
  if (id === 'sort' && rows.some((s) => s.pink_travel_m! > 0.01))
    return failure(
      'Wrong object',
      at((s) => s.pink_travel_m! > 0.01),
      'The gripper lifts the pink block. The yellow cylinder never leaves the table.',
      'The policy selects the distractor. The reward accepts either object.',
    )
  if (last.held === 1)
    return failure(
      'No release',
      at((s) => s.offset_m! <= 0.062 && s.speed_mps! <= 0.02 && s.height_m! < 0.135),
      `The cube stays clamped ${Math.round((last.height_m! - 0.009) * 1000)} mm above the tray floor.`,
      'The gripper reaches the target but never opens. Horizontal alignment earns credit even in midair.',
    )
  if (
    id === 'cell' &&
    last.offset_m! > 0.062 &&
    Math.abs(last.height_m! - 0.044) < 0.002 &&
    last.speed_mps! <= 0.02
  )
    return failure(
      'Rim landing',
      at((s) => s.held === 0 && Math.abs(s.height_m! - 0.044) < 0.002),
      `The bottom rests ${Math.round(last.height_m! * 1000)} mm above the bench. The center misses by ${Math.round(last.offset_m! * 1000)} mm on one axis.`,
      'The cube came to rest on the rim. Horizontal distance still pays for a placement above the tray floor.',
    )
  if (id === 'cell' && last.offset_m! <= 0.062)
    return failure(
      'Late release',
      last.t - 0.5,
      last.height_m! > 0.011
        ? 'The gripper opened, but the cube is still above the tray floor at the deadline.'
        : 'The cube did not remain at rest on the tray floor for the full final 500 ms.',
      'The open command did not leave enough time for the cube to settle.',
    )
  const grip = at((s) => s.held === 1)
  if (grip === last.t)
    return failure(
      'Missed grasp',
      at((s) => s.gap_m! < 0.05),
      'The fingers close on empty space. The cube stays at its starting position.',
      'The tool is offset at pickup and lifts without checking contact.',
    )
  return failure(
    'Early drop',
    at((s) => s.t > grip && s.held === 0),
    `The object lands on the table, ${Math.round(last.offset_m! * 1000)} mm from the tray center along its worst axis.`,
    'The fingers open before the object clears the tray rim.',
  )
}

function makeLesson(label: string, check: Check): Lesson {
  const drill = drills[label]
  if (!drill)
    return {
      title: `Stress-test ${label.toLowerCase()}`,
      parameter: 'initial_state_noise_pct',
      variation:
        'Randomize the initial pose around this failed rollout and retry the same goal at progressively larger offsets.',
      levels: ['2%', '5%', '10%'],
      rationale: 'Sample near the observed boundary and verify each new trace with the same goal.',
      check,
    }
  let extra: Rule[] = []
  if (label === 'No release') extra = [condition('gap_m', '>=', 0.1)]
  if (label === 'Early drop' || label === 'Missed grasp') extra = [condition('held', '==', 1, 'ever')]
  if (label === 'Wrong object') extra = [condition('held', '==', 1, 'ever')]
  if (label === 'Drawer rebound') extra = [condition('gap_m', '<=', 0.005, 'tail', 0.85)]
  if (label === 'Short stroke') extra = [condition('gap_m', '<=', 0.003)]
  if (label === 'Gripper blocking') extra = [condition('clearance_m', '>=', 0.06)]
  return { ...drill, check: [...check, ...extra] }
}

export function localCheck(batch: Batch, raw: unknown): Check {
  const bad = 'Supply a check array of 1–10 rules against your state channels.'
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 10) throw new InputError(bad)
  return raw.map((r) => {
    if (
      !r ||
      typeof r.signal !== 'string' ||
      !Object.hasOwn(batch.signals, r.signal) ||
      !['>=', '>', '==', '<', '<='].includes(r.op) ||
      !Number.isFinite(r.value) ||
      !['always', 'ever', 'last', 'tail'].includes(r.scope) ||
      (r.scope === 'tail' && (!Number.isFinite(r.seconds) || r.seconds <= 0 || r.seconds > 60))
    )
      throw new InputError(bad)
    return condition(r.signal, r.op, r.value, r.scope, r.scope === 'tail' ? r.seconds : 0)
  })
}

/** Find maximal contiguous violations. Local recovery ends an interval but
 * cannot undo a breach of an "always" or final hold requirement. */
function violations(rows: Sample[], r: Rule): Incident[] {
  const last = rows.at(-1)!
  const point: Rule = { ...r, scope: 'last' }
  const from = r.scope === 'tail' ? last.t - r.seconds : r.scope === 'always' ? 0 : last.t
  const anchor = rows.findLastIndex((s) => s.t <= from + 1e-7)
  const criterion = describeRule(r)
  if (r.scope === 'tail' && (anchor < 0 || anchor === rows.length - 1))
    return [
      {
        title: 'Insufficient duration',
        start: 0,
        end: last.t,
        recovered: false,
        evidence: `The ${last.t} s trace does not cover a ${r.seconds} s hold with two distinct samples.`,
        cause: `Collect a longer or more frequent trace to check “${criterion}”.`,
      },
    ]
  if (r.scope === 'ever')
    return [
      {
        title: `${r.signal} never met target`,
        start: 0,
        end: last.t,
        recovered: false,
        evidence: `None of the ${rows.length} samples verified “${criterion}”.`,
        cause: 'Inspect the trace for a missing transition or a gap in measurement.',
      },
    ]
  const label = `${r.signal.replaceAll('_', ' ')} ${r.op.startsWith('>') ? 'below target' : r.op.startsWith('<') ? 'above target' : 'mismatch'}`
  const title = label.charAt(0).toUpperCase() + label.slice(1)
  const events: Incident[] = []
  let active: Incident | undefined
  for (let i = anchor; i < rows.length; i++) {
    const sample = rows[i]
    if (passes([sample], point)) {
      if (active) {
        active.end = sample.t
        active.recovered = true
        active.cause = `The signal met the condition again at ${sample.t} s. The earlier breach still fails “${criterion}”.`
        active = undefined
      }
      continue
    }
    if (active) continue
    const unknown = sample[r.signal] == null
    active = {
      title: unknown ? `${r.signal} unobserved` : title,
      start: Math.max(0, from, sample.t),
      end: last.t,
      recovered: false,
      evidence: unknown
        ? `${r.signal} has no measurement at ${sample.t} s.`
        : `${r.signal} measured ${sample[r.signal]} at ${sample.t} s.`,
      cause: `The trace did not satisfy “${criterion}”. Inspect the recorded transition to identify the physical cause.`,
    }
    events.push(active)
  }
  return events
}

// A chart aid, separate from the terminal check. Never used to assign labels.
// Placement weights pickup, lift, transport and release. Only the check earns 100.
export function measuredProgress(id: string | undefined, rows: Sample[], check: Check) {
  let picked = false,
    lifted = false,
    closed = false
  const dist = rows[0].offset_m ?? 1
  const curve = id ? replayCurve(rows, check) : undefined
  return rows.map((s, i) => {
    let value: number
    if (id === 'drawer') {
      closed ||= s.gap_m! <= 0.005
      value = 65 * Math.max(0, 1 - s.gap_m! / 0.24) + (closed && s.clearance_m! >= 0.04 ? 15 : 0)
    } else if (id === 'place' || id === 'sort' || id === 'cell') {
      picked ||= s.held === 1
      lifted ||= s.height_m! >= 0.05
      value = (picked ? 22 : 0) + (lifted ? 15 : 0) + 26 * Math.max(0, 1 - s.offset_m! / dist)
      if (lifted && s.held === 0 && s.offset_m! <= 0.062) value += 17
      if (lifted && !s.held && s.offset_m! > 0.062) value *= 0.35
    } else {
      value = (90 * check.filter((c) => passes([s], { ...c, scope: 'last' })).length) / check.length
    }
    if (curve?.[i] === 1) value = 100
    if (!id && i === rows.length - 1 && replay(rows, check).success) value = 100
    return { t: s.t, progress: Math.round(value), values: [] }
  })
}

export function telemetryReport(
  batch: Batch,
  raw: unknown,
  example?: Pick<Example, 'id' | 'criterion'>,
): Report {
  const started = performance.now()
  const check = localCheck(batch, raw)
  const id = example?.id
  const criterion = example?.criterion || check.map(describeRule).join(' and ')
  const observation: Observation = {
    task: batch.task || 'Verify the supplied state conditions',
    criterion,
    metrics: [],
    readings: batch.episodes.map((ep, i) => {
      const rows = ep.samples
      const verdict = replay(rows, check)
      const events = verdict.success
        ? []
        : id
          ? [simulatedFailure(id, rows)]
          : check
              .filter((_, k) => !verdict.conditions[k])
              .flatMap((c) => violations(rows, c))
              .sort((a, b) => a.start - b.start || a.end - b.end)
      return {
        id: i,
        events,
        probability: null,
        measuredSuccess: verdict.success,
        outcome: events[0]?.evidence || 'All measured conditions passed at the end of this rollout.',
        trace: measuredProgress(id, rows, check),
      }
    }),
  }
  const judgement = { observation, reviews: [] }
  const issues = incidents(batch, judgement)
  const groups = new Map<string, typeof issues>()
  for (const issue of issues) {
    const members = groups.get(issue.title) ?? []
    members.push(issue)
    groups.set(issue.title, members)
  }
  const affected = (members: typeof issues) => new Set(members.map((e) => e.episode)).size
  const clusters = [...groups.entries()]
    .sort(([, a], [, b]) => affected(b) - affected(a) || b.length - a.length)
    .map(([label, members]) => ({
      label,
      description: members[0].cause,
      events: members.map((e) => e.id),
      lesson: makeLesson(label, check),
    }))
  const rows = outcomes(batch, judgement)
  const causes: Record<string, string> = {
    cell: 'The distance score ignores release and time on the tray. The two controllers are scored against that same reward here.',
    place:
      'The reward tracks horizontal distance alone. A cube held above the tray scores just as highly as one released inside it.',
    sort: 'The reward uses the closer of the two objects. Moving the pink distractor earns full credit while the yellow cylinder stays behind.',
    drawer:
      'The reward keeps the best closure seen at any instant. It pays in full if the drawer springs back or the gripper holds it shut.',
  }
  const generic = rows.some((r) => r.falseWin)
    ? 'The logged reward crosses the payout threshold on failed attempts. Review the unmet conditions below.'
    : rows.some((r) => r.payout !== undefined)
      ? 'Compare the final payout with the supplied completion conditions. No high-paying failures were observed.'
      : 'No reward was recorded. Use this proposed reward as a starting point.'
  return {
    ...judgement,
    clusters,
    next: clusters.length ? [] : [makeLesson('Task completion', check)],
    audit: {
      cause: id ? causes[id] : generic,
      correction: `Gate full credit on all measured conditions. ${criterion}`,
      caution:
        'Sparse samples can hide brief violations between observations. Test on new trajectories before training.',
      check,
    },
    model: null,
    usage: { input: 0, output: 0, calls: 0 },
    version: 'telemetry-1',
    elapsedMs: Math.round(performance.now() - started),
    generatedAt: new Date().toISOString(),
  }
}
