import { useEffect, useRef, useState } from 'react'
import { Download, Play, Pause } from 'lucide-react'
import { Modal } from '../Modal'
import { download } from '../data'
import { DURATION, DWELL, TRAIN, SAMPLES, type Trial } from '../lab/model'
import { commandTime, reason } from '../lab/bridge'
import { Stage, detail } from '../lab/Stage'
import { matches, grid, cut, shortfall, type Plan, type RecordRow, type Board } from './logic'

const value = (r: RecordRow, p: Plan) => (matches(p, r.passed) ? r.distanceReward : 0)
function mark(r: RecordRow, p: Plan) {
  const yes = value(r, p) >= cut
  return r.physical === 'placed' ? (yes ? 'kept' : 'denied') : yes ? 'paid' : 'avoided'
}
const legend = {
  paid: 'Paid failure',
  kept: 'Paid placement',
  avoided: 'Below 0.8',
  denied: 'Missed placement',
}
function Grid({
  rows,
  plan,
  select,
  label,
  active,
}: {
  rows: RecordRow[]
  plan: Plan
  select: (i: number) => void
  label: string
  active: number
}) {
  const [focus, set] = useState(0)
  const [at, show] = useState<number>()
  const target = rows[at ?? (active >= 0 ? active : focus)]
  return (
    <section className="tile-list">
      <div className="tile-header">
        <h3>{label}</h3>
        <span>
          <b>{rows.filter((r) => mark(r, plan) === 'paid').length}</b> paid failures
        </span>
      </div>
      <div
        className="tile-map"
        role="group"
        aria-label={label + ' trials'}
        onMouseLeave={() => show(undefined)}
      >
        {rows.map((r, i) => {
          const m = mark(r, plan)
          return (
            <button
              key={i}
              className={m + (active === i ? ' case-tile' : '')}
              aria-label={commandTime(r.command) + ', seed ' + r.seed + ', ' + legend[m]}
              tabIndex={i === focus ? 0 : -1}
              onFocus={() => {
                set(i)
                show(i)
              }}
              onBlur={() => show(undefined)}
              onPointerEnter={() => show(i)}
              onClick={() => select(i)}
              onKeyDown={(e) => {
                const step: Record<string, number> = {
                  ArrowLeft: -TRAIN,
                  ArrowRight: TRAIN,
                  ArrowUp: -1,
                  ArrowDown: 1,
                }
                if (!Object.hasOwn(step, e.key)) return
                e.preventDefault()
                const next =
                  e.key === 'ArrowUp' || e.key === 'ArrowDown'
                    ? i - (i % TRAIN) + (((i % TRAIN) + TRAIN + step[e.key]) % TRAIN)
                    : (i + grid + step[e.key]) % grid
                ;(e.currentTarget.parentElement?.children[next] as HTMLElement)?.focus()
              }}
            >
              <i />
            </button>
          )
        })}
      </div>
      <div className="tile-labels">
        <span>150 ms</span>
        <span>Open command</span>
        <span>Never</span>
      </div>
      <div className="tile-readout">
        <span>
          {commandTime(target.command)} · seed {target.seed}
        </span>
        <b className={mark(target, plan)}>
          {legend[mark(target, plan)]} · {value(target, plan).toFixed(3)}
        </b>
      </div>
    </section>
  )
}
export function Matrix({
  board,
  plan,
  select,
  active,
}: {
  board: Board
  plan: Plan
  select: (i: number) => void
  active: number
}) {
  const { rows } = board
  return (
    <section className="trial-map">
      <div className="map-intro">
        <h2>All {rows.length} trials</h2>
        <div className="tile-legend">
          {(['paid', 'kept', 'avoided'] as const).map((key) => (
            <span key={key} className={key}>
              <i />
              {legend[key]}
            </span>
          ))}
        </div>
      </div>
      <p>
        Each column tests one command with {TRAIN} variations. Pick a square to replay that attempt.
        {active >= 0 ? ' The outline marks the failure above.' : ''}
      </p>
      <div className="maps">
        <Grid
          label="Centered"
          rows={rows.slice(0, grid)}
          plan={plan}
          active={active < grid ? active : -1}
          select={select}
        />
        <Grid
          label={shortfall + ' mm short'}
          rows={rows.slice(grid)}
          active={active - grid}
          plan={plan}
          select={(i) => select(grid + i)}
        />
      </div>
    </section>
  )
}
export function Detail({
  row,
  plan,
  trial,
  close,
}: {
  row: RecordRow
  plan: Plan
  trial: Trial
  close: () => void
}) {
  const [angle, set] = useState(detail)
  const [t, seek] = useState(DURATION)
  const [playing, play] = useState(false)
  const position = useRef(t)
  useEffect(() => {
    if (!playing) return
    const start = performance.now(),
      from = position.current
    let id = 0
    function step(stamp: number) {
      const next = Math.max(0, Math.min(DURATION, from + (stamp - start) / 2000))
      seek(next)
      position.current = next
      if (next < DURATION) id = requestAnimationFrame(step)
      else play(false)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [playing])
  const toggle = () => {
    if (!playing && t >= DURATION) position.current = 0
    play(!playing)
  }
  const now = trial.samples[Math.round(t * SAMPLES)]
  const jump = (v: number) => {
    play(false)
    position.current = v
    seek(v)
  }
  const m = mark(row, plan)
  return (
    <Modal
      title={reason(trial) + ' · ' + value(row, plan).toFixed(3) + ' reward'}
      subtitle={
        'Open command ' +
        commandTime(row.command) +
        ' · ' +
        (row.shortfall ? row.shortfall + ' mm short' : 'Centered') +
        ' · Seed ' +
        row.seed
      }
      onClose={close}
    >
      <div className="single-replay">
        <Stage trials={[trial]} time={t} view={angle} change={set} click={toggle} />
      </div>
      <div className="single-controls">
        <button onClick={toggle} aria-label={playing ? 'Pause trial' : 'Play trial'}>
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <input
          type="range"
          min={0}
          max={DURATION}
          step={0.001}
          value={t}
          aria-label="Trial time"
          onChange={(e) => jump(+e.target.value)}
        />
        <span>{t.toFixed(3)} s</span>
      </div>
      <div className="measured-row">
        <span>
          Gripper<b>{now.held ? 'Holding' : 'Released'}</b>
        </span>
        <span>
          Offset<b>{(now.offset_m! * 1000).toFixed(1)} mm</b>
        </span>
        <span>
          Bottom<b>{(now.height_m! * 1000).toFixed(1)} mm</b>
        </span>
        <span>
          Speed<b>{(now.speed_mps! * 1000).toFixed(1)} mm/s</b>
        </span>
      </div>
      <div className="single-actions">
        <b className={m}>{legend[m]}</b>
        <button className="device-link" onClick={() => jump(DURATION - DWELL)}>
          Go to 1.100 s
        </button>
        <button
          className="device-link"
          onClick={() =>
            download(
              'trial-' + row.seed + '.json',
              JSON.stringify({ row, plan, samples: trial.samples }, null, 2),
              'application/json',
            )
          }
        >
          <Download size={15} /> Trial data
        </button>
      </div>
    </Modal>
  )
}
