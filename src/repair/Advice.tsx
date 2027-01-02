import { useEffect, useState, useRef } from 'react'
import { ArrowRight, Check, TriangleAlert, ArrowUpRight } from 'lucide-react'
import { base, repository } from '../data'
import { DeviceControl, ReceiptView, useDevice, type Attempt } from '../device/Device'
import { names, sensors, encode, type Plan, type Board } from './logic'
import {
  findRecorded,
  parsePick,
  proposalJob,
  separates,
  suggested,
  type Collection,
  type Run,
  type Version,
  type PickTest,
} from './proposal'
import { correctionJob } from './feedback'
import { lowerTag } from './lower'
import { Evidence } from './Evidence'
import type { Trial } from '../lab/model'

const saved = (record?: Run): Attempt | undefined =>
  record ? { created: record.created, origin: 'saved', receipts: [record.receipt] } : undefined
const safe = (attempt: Attempt) => {
  try {
    return parsePick(attempt.receipts[0].raw)
  } catch {
    return null
  }
}
export function explain(trial: Trial, pick: PickTest) {
  const last = pick.window === 'end'
  const rows = last ? trial.samples.slice(-1) : trial.samples.filter((r) => r.t >= 1.1)
  const unit = (n: number) => +(n * 1000).toFixed(2)
  const range = last ? 'At the deadline' : 'During the last 500 ms'
  switch (pick.sensor) {
    case 'position': {
      const x = unit(Math.max(...rows.map((r) => r.offset_m!)))
      return (
        range + ', the ' + (last ? '' : 'largest ') + 'offset was ' + x + ' mm. The limit is 62 mm.'
      )
    }
    case 'speed': {
      const speed = unit(Math.max(...rows.map((r) => r.speed_mps!)))
      return (
        range +
        ', the ' +
        (last ? '' : 'highest ') +
        'speed was ' +
        speed +
        ' mm/s. The limit is 20 mm/s.'
      )
    }
    case 'height': {
      const z = rows.map((r) => r.height_m!)
      const min = unit(Math.min(...z)),
        max = unit(Math.max(...z))
      return (
        range +
        ', the bottom ' +
        (last || min === max
          ? 'was ' + max + ' mm high.'
          : 'ranged from ' + min + ' to ' + max + ' mm high.') +
        ' The allowed range is 7–11 mm.'
      )
    }
    case 'release': {
      if (trial.openedAt === null) return 'The gripper never opened.'
      return (
        'The gripper opened at ' +
        Math.round(1000 * trial.openedAt) +
        ' ms. The check requires release by ' +
        (last ? '1,600' : '1,100') +
        ' ms.'
      )
    }
  }
}

type Sources = { first: Collection; second?: Collection }
type Comparison = {
  pairs: Board['pairs']
  states: Pick<Board['states'][number], 'paid' | 'edge' | 'kept'>[]
}
function useRecords(lower: boolean) {
  const [source, set] = useState<Sources>()
  const [failed, unavailable] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    const load = async (path: string): Promise<Collection> => {
      const response = await fetch(base('repair/' + path + '.json'), { signal: c.signal })
      if (!response.ok) throw Error()
      const data = await response.json()
      if (data?.model?.name !== 'v3Nano' || !Array.isArray(data?.runs)) throw Error()
      return data
    }
    async function read() {
      const first = await load(lower ? 'lower' : 'answers')
      if (!c.signal.aborted) set({ first })
      const second = await load(lower ? 'lower-revisions' : 'revisions')
      if (!c.signal.aborted) set({ first, second })
    }
    read().catch(() => {
      if (!c.signal.aborted) unavailable(true)
    })
    return () => c.abort()
  }, [lower])
  return { source, failed }
}

function TestResult({
  attempt,
  plan,
  tag,
  board,
  apply,
  second,
}: {
  attempt: Attempt
  plan: Plan
  tag: string
  board: Comparison
  apply: (p: Plan) => void
  second?: boolean
}) {
  const pick = safe(attempt)
  const pair = board.pairs[tag]
  if (!pick)
    return (
      <>
        <p role="alert">This response could not be converted to a test.</p>
        <ReceiptView attempt={attempt} title="Inspect invalid result" />
      </>
    )
  const valid = separates(pair, pick)
  const next = suggested(plan, pick)
  const before = board.states[encode(plan)],
    after = board.states[encode(next)]
  const count = after.paid + after.edge
  const reduced = valid && count < before.paid + before.edge && after.kept === before.kept
  return (
    <div className="pick-result">
      <div className="proposal-text">
        <div className="lab-kicker">
          {attempt.origin === 'live' ? 'Chrome · live' : 'Gemini Nano · saved'}
          {second ? ' · revision' : ''}
        </div>
        <h3>
          {names[sensors.indexOf(pick.sensor)]} · {pick.window === 'end' ? 'at the end' : 'last 500 ms'}
        </h3>
        <blockquote>“{pick.reason}”</blockquote>
        {tag === lowerTag && !second && (
          <figure className="lower-input">
            <img
              src={base('repair/' + lowerTag + '.webp')}
              width={320}
              height={120}
              alt="The closed gripper around the cube, then a released cube on the floor of the tray."
            />
            <figcaption>
              <span>B · held</span>
              <span>A · placed</span>
            </figcaption>
          </figure>
        )}
        <ReceiptView attempt={attempt} title="Prompt and response" />
      </div>
      <div className="proposal-test">
        <div className="lab-kicker">Simulator check</div>
        <h3 className={reduced ? 't-pass' : 't-fail'}>
          {reduced ? <Check size={17} /> : <TriangleAlert size={17} />}
          {reduced
            ? before.paid + before.edge + ' → ' + count + ' paid failures'
            : 'Rejected · both still pass'}
        </h3>
        <p>{explain(pair[0], pick)}</p>
        <Evidence key={tag + pick.sensor + pick.window} pair={pair} pick={pick} />
        {reduced && (
          <button className="primary" onClick={() => apply(next)}>
            Apply {second ? 'revision' : 'suggestion'} <ArrowRight size={15} />
          </button>
        )}
      </div>
    </div>
  )
}

type Input = { plan: Plan; tag: string; board: Comparison; apply: (p: Plan) => void }
export function Advice(props: Input) {
  const [variant, set] = useState<Version>('measured')
  const [rep, choose] = useState(1)
  const { source, failed } = useRecords(props.tag === lowerTag)
  // Follow the chosen run through the repair. Only the evidence for the
  // current pair is reset when a different failure comes into view.
  return <Suggestion key={props.tag} {...props} {...{ variant, set, rep, choose, source, failed }} />
}
function Suggestion({
  plan,
  tag,
  board,
  apply,
  variant,
  set,
  rep,
  choose,
  source,
  failed,
}: Input & {
  variant: Version
  set: (v: Version) => void
  rep: number
  choose: (n: number) => void
  source?: Sources
  failed: boolean
}) {
  const [fresh, live] = useState<Attempt>()
  const [after, revise] = useState<Attempt>()
  const [show, view] = useState(false)
  const revision = useRef<HTMLDivElement>(null)
  const device = useDevice()
  const pair = board.pairs[tag]
  const job = proposalJob(tag, pair, variant)
  const original = source && findRecorded(source.first, tag, job, variant, rep)
  const attempt = fresh ?? saved(original)
  const pick = attempt && safe(attempt)
  const retryJob =
    pick && attempt && !separates(pair, pick)
      ? correctionJob(tag, pair, variant, attempt.receipts[0])
      : undefined
  const previousRevision =
    !fresh && source?.second && retryJob
      ? findRecorded(source.second, tag, retryJob, variant, rep)
      : undefined
  const again = after ?? (show ? saved(previousRevision) : undefined)
  useEffect(() => {
    if (show || after) revision.current?.scrollIntoView({ block: 'nearest' })
  }, [show, after])
  const frame = async () => {
    const r = await fetch(base(job.image!))
    if (!r.ok) throw Error('Could not load the case photo.')
    return [await r.blob()]
  }
  function reset() {
    live(undefined)
    revise(undefined)
    view(false)
    device.clear()
  }
  return (
    <section className="advice">
      <div className="advice-top">
        <h2>What would Gemini change?</h2>
        <div className="switch-reward" role="group" aria-label="Model evidence">
          {(['frames', 'measured'] as const).map((v) => (
            <button
              key={v}
              disabled={!!device.stage}
              aria-pressed={variant === v}
              onClick={() => {
                reset()
                set(v)
              }}
            >
              {v === 'frames' ? 'Images only' : 'Images + logs'}
            </button>
          ))}
        </div>
      </div>
      <p>
        {tag === lowerTag
          ? 'Gemini sees trial 1 with the failure on the left. We test its suggestion on all 96 attempts. It has to catch the failure and keep every placement.'
          : 'Gemini sees two labeled images and eight possible tests. The logs add each sensor’s range and final value. A suggestion has to catch the failure and keep every placement.'}
      </p>
      {attempt ? (
        <TestResult {...{ attempt, plan, tag, board, apply }} />
      ) : (
        <p role="status">
          {failed || source ? 'No recording matches this question.' : 'Loading saved requests…'}
        </p>
      )}
      {retryJob && !again && previousRevision && (
        <button className="try-feedback" onClick={() => view(true)}>
          See Gemini’s reply to the rejection <ArrowRight size={15} />
        </button>
      )}
      {again && (
        <div ref={revision}>
          <TestResult attempt={again} {...{ plan, tag, board, apply }} second />
        </div>
      )}
      <div className="try-again">
        <div className="repeat-runs">
          <span>Saved run</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              disabled={!!device.stage}
              aria-label={'Review suggestion ' + n}
              aria-pressed={!fresh && n === rep}
              onClick={() => {
                reset()
                choose(n)
              }}
            >
              {n}
            </button>
          ))}
        </div>
        <DeviceControl
          device={device}
          label={fresh && retryJob && !after ? 'Send rejection back' : 'Try on this device'}
          action={() => {
            const reviseFirst = fresh && retryJob && !after
            device.run(
              [reviseFirst ? retryJob : job],
              (result) => {
                parsePick(result.receipts[0].raw)
                if (reviseFirst) revise(result)
                else {
                  live(result)
                  revise(undefined)
                  view(false)
                }
              },
              frame,
            )
          }}
        />
      </div>
      <div className="explain-pick">
        <span>We check the rule mechanically. Its explanation may still be wrong.</span>
        <a
          target="_blank"
          rel="noreferrer"
          href={repository + '/blob/main/eval/repair.md' + (tag === lowerTag ? '#one-more-motion' : '')}
        >
          All requests and results <ArrowUpRight size={14} />
        </a>
      </div>
    </section>
  )
}
