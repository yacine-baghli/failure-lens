import type {
  Batch,
  Check,
  Issue,
  Judgement,
  Observation,
  Report,
  ReviewLabels,
  Rule,
  Sample,
} from './types.js'

export const opText: Record<Rule['op'], string> = {
  '>=': '≥',
  '<=': '≤',
  '==': '=',
  '>': '>',
  '<': '<',
}

function satisfies(row: Sample, rule: Rule) {
  const v = row[rule.signal]
  if (typeof v !== 'number' || !Number.isFinite(v)) return false
  switch (rule.op) {
    case '>=':
      return v >= rule.value
    case '<=':
      return v <= rule.value
    case '>':
      return v > rule.value
    case '<':
      return v < rule.value
    case '==':
      return v === rule.value
  }
}

/** A tail includes the last observation at or just before its start (zero-order hold).
 * No program source is interpreted, on the client or server. */
export function passes(trace: Sample[], rule: Rule): boolean {
  if (!trace.length) return false
  const test = (row: Sample) => satisfies(row, rule)
  switch (rule.scope) {
    case 'last':
      return test(trace.at(-1)!)
    case 'always':
      return trace.every(test)
    case 'ever':
      return trace.some(test)
    case 'tail': {
      const start = trace.at(-1)!.t - rule.seconds
      const index = trace.findLastIndex((row) => row.t <= start + 1e-7)
      return index >= 0 && index < trace.length - 1 && trace.slice(index).every(test)
    }
  }
}

export function replay(trace: Sample[], check: Check) {
  const valid =
    trace.length > 0 && trace.every((s, i) => Number.isFinite(s.t) && (i === 0 || s.t > trace[i - 1].t))
  const conditions = check.map((r) => valid && passes(trace, r))
  const satisfied = conditions.filter(Boolean).length
  const success = !!check.length && satisfied === check.length
  const reward = success ? 1 : check.length ? (0.15 * satisfied) / check.length : 0
  return { conditions, success, reward }
}

/** Score all prefixes in one pass. Each tail cursor moves forward at most N
 * times. A hold fails if the last violation is at or after that cursor. */
export function replayCurve(trace: Sample[], check: Check) {
  const state = check.map(() => ({ anchor: -1, lastViolation: -1, ever: false }))
  let valid = true
  return trace.map((sample, i) => {
    valid = valid && Number.isFinite(sample.t) && (i === 0 || sample.t > trace[i - 1].t)
    if (!valid || !check.length) return 0
    let met = 0
    for (const [j, rule] of check.entries()) {
      const cursor = state[j]
      const good = satisfies(sample, rule)
      if (good) cursor.ever = true
      else cursor.lastViolation = i
      if (rule.scope === 'tail') {
        const start = sample.t - rule.seconds + 1e-7
        while (cursor.anchor < i && trace[cursor.anchor + 1].t <= start) cursor.anchor++
        if (cursor.anchor >= 0 && cursor.anchor < i && cursor.lastViolation < cursor.anchor) met++
      } else if (
        rule.scope === 'always'
          ? cursor.lastViolation === -1
          : rule.scope === 'ever'
            ? cursor.ever
            : good
      )
        met++
    }
    return met === check.length ? 1 : (0.15 * met) / check.length
  })
}

/** Export only a closed set of operations and validated channel names. */
export function pythonPredicates(check: Check) {
  if (!check.length) throw new Error('A check needs at least one rule.')
  const lines = [
    '# Input: ordered samples, each a dict with t (seconds) and numeric signals.',
    'from math import isfinite',
    '',
  ]
  if (check.some((r) => r.scope === 'tail')) {
    lines.push(
      'def _tail(rows, seconds, predicate):',
      '    start = rows[-1]["t"] - seconds',
      '    i = next((i for i in range(len(rows) - 1, -1, -1)',
      '              if rows[i]["t"] <= start + 1e-7), -1)',
      '    return 0 <= i < len(rows) - 1 and all(predicate(s) for s in rows[i:])',
      '',
    )
  }
  lines.push(
    'def _checks(rows):',
    '    if (not rows or any(not isfinite(r["t"]) for r in rows)',
    '            or any(b["t"] <= a["t"] for a, b in zip(rows, rows[1:]))):',
    '        return [False]',
    '    return [',
  )
  for (const c of check) {
    if (
      !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(c.signal) ||
      !Object.hasOwn(opText, c.op) ||
      !Number.isFinite(c.value) ||
      !Number.isFinite(c.seconds)
    )
      throw new Error('Invalid rule')
    const pred = (s: string) =>
      `${s}.get("${c.signal}") is not None and isfinite(${s}["${c.signal}"]) and ${s}["${c.signal}"] ${c.op} ${c.value}`
    let line: string
    switch (c.scope) {
      case 'last':
        line = pred('rows[-1]')
        break
      case 'ever':
        line = `any(${pred('s')} for s in rows)`
        break
      case 'always':
        line = `all(${pred('s')} for s in rows)`
        break
      case 'tail':
        line = `_tail(rows, ${c.seconds}, lambda s: ${pred('s')})`
        break
      default:
        throw new Error('Invalid scope')
    }
    lines.push('        ' + line + ',')
  }
  lines.push('    ]')
  return lines.join('\n') + '\n'
}

export function python(check: Check, withReward = true) {
  const lines = [pythonPredicates(check), 'def success(rows):', '    return all(_checks(rows))']
  if (withReward)
    lines.push(
      '',
      '',
      'def reward(rows):',
      '    checks = _checks(rows)',
      '    return 1.0 if all(checks) else 0.15 * sum(checks) / len(checks)',
    )
  return lines.join('\n') + '\n'
}

export function summarizeVotes(primary: number, second: number) {
  const probability = (primary + second) / 200
  const dissent = primary > 50 !== second > 50
  const uncertain =
    primary === 50 || second === 50 || dissent || (probability >= 0.4 && probability <= 0.6)
  return { probability, dissent, uncertain, predicted: probability > 0.5 }
}

export function signals(batch: Batch, obs: Observation): Record<string, string> {
  if (Object.keys(batch.signals).length) return batch.signals
  return Object.fromEntries(obs.metrics.map((m) => [m.key, m.definition]))
}

export function measurements(batch: Batch, obs: Observation, index: number): Sample[] {
  const ep = batch.episodes[index]
  if (Object.keys(batch.signals).length) return ep.samples
  // Preserve unknown measurements across JSON export. A missing visual
  // endpoint cannot count as proof of sustained success.
  const visual = obs.readings[index].trace.map((p) => {
    const row: Sample = { t: p.t }
    obs.metrics.forEach(({ key }, j) => {
      row[key] = p.values[j] === 0 || p.values[j] === 1 ? p.values[j] : null
    })
    return row
  })
  const unknown = (t: number) => ({ t, ...Object.fromEntries(obs.metrics.map((m) => [m.key, null])) })
  if (visual[0]?.t > 0) visual.unshift(unknown(0))
  if (visual.at(-1)!.t < ep.duration) visual.push(unknown(ep.duration))
  // Preserve terminal payouts in the portable log without revealing them to a judge.
  const payout = ep.samples.at(-1)?.reward
  if (payout !== undefined) visual.at(-1)!.reward = payout
  return visual
}

function decision(
  r: Observation['readings'][number],
  review: Judgement['reviews'][number] | undefined,
) {
  if (r.probability === null || !review) {
    return {
      probability: null,
      dissent: false,
      uncertain: false,
      predicted: r.measuredSuccess ?? !r.events.some((e) => !e.recovered),
    }
  }
  return summarizeVotes(r.probability, review.probability)
}

export function incidents(batch: Batch, judge: Judgement): Issue[] {
  const { observation, reviews } = judge
  return observation.readings.flatMap((r, i) => {
    const ep = batch.episodes[i]
    const events = [...r.events]
    const votes = decision(r, reviews[i])
    if (
      (ep.success === false || (ep.success === undefined && !votes.uncertain && !votes.predicted)) &&
      !events.some((e) => !e.recovered) &&
      !(r.measuredSuccess === false && events.length)
    ) {
      events.push({
        title: 'Outcome mismatch',
        start: ep.duration,
        end: ep.duration,
        recovered: false,
        evidence: ep.success === false ? 'The recorded outcome is a failure.' : reviews[i].outcome,
        cause: 'No earlier break could be verified. Inspect the final state.',
      })
    }
    return events.map((e, j) => ({ ...e, id: `${i}.${j}`, episode: i }))
  })
}

export function outcomes(batch: Batch, judge: Judgement, labels: ReviewLabels = {}) {
  return batch.episodes.map((ep, i) => {
    const vote = decision(judge.observation.readings[i], judge.reviews[i])
    const automatic = vote.uncertain ? null : vote.predicted
    const manual = labels[i]
    const success = ep.success ?? (manual === undefined ? automatic : manual)
    const source =
      ep.success !== undefined
        ? 'provided'
        : manual === null
          ? 'deferred'
          : manual !== undefined
            ? 'human'
            : vote.uncertain
              ? 'abstained'
              : vote.probability === null
                ? 'rule'
                : 'consensus'
    const payout = ep.samples.at(-1)?.reward
    const high = payout === undefined ? null : payout >= batch.threshold
    return {
      ...vote,
      automatic,
      source,
      success,
      payout,
      high,
      falseWin: high === true && success === false,
      missedWin: high === false && success === true,
    }
  })
}

export function results(
  batch: Batch,
  report: Report,
  check: Check = report.audit.check,
  labels?: ReviewLabels,
) {
  // Labels affect the outcome and payout, never the original event IDs or group membership.
  const events = incidents(batch, report)
  return outcomes(batch, report, labels).map((row, i) => {
    const trace = measurements(batch, report.observation, i)
    const fixed = replay(trace, check)
    return { ...row, trace, fixed, events: events.filter((e) => e.episode === i), index: i }
  })
}

export const describeRule = (rule: Rule) => {
  const when =
    rule.scope === 'tail'
      ? `last ${rule.seconds}s`
      : { last: 'at end', always: 'throughout', ever: 'at least once' }[rule.scope]
  return `${rule.signal} ${opText[rule.op]} ${rule.value} · ${when}`
}
