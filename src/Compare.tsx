import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Pause, Play, RotateCcw, ScanSearch, X } from 'lucide-react'
import { comparisonPeer, sampleAt } from '../shared/compare'
import { describeRule, signals } from '../shared/checks'
import { Stage } from './lab/Stage'
import { Modal } from './Dialog'
import { activeCheck, asset, format, type Session, type Row } from './data'

function Footage({
  session,
  row,
  time,
  playing,
}: {
  session: Session
  row: Row
  time: number
  playing: boolean
}) {
  const { index, trace } = row
  const video = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const source = session.playback[index]
  const ep = session.batch.episodes[index]
  const localTime = Math.min(ep.duration, time)
  const current = sampleAt(trace, localTime)
  // Both clips follow one elapsed-time clock. At the end of a shorter
  // rollout keep its final frame and its last measurement visible.
  function sync() {
    const el = video.current
    if (!el || !el.readyState || failed) return
    const play = playing && time < ep.duration
    if (!play && !el.paused) el.pause()
    if (Math.abs(el.currentTime - localTime) > (play ? 0.095 : 0.001) && (!play || !el.seeking)) {
      el.currentTime = localTime
    }
    if (play && el.paused)
      void el.play().catch(() => {
        // Muted playback can be disallowed. The shared clock still seeks both frames.
      })
  }
  useEffect(sync, [time, playing, source])
  const reward = row.payout === undefined ? '—' : format(row.payout)
  return (
    <article className="compare-side">
      <div className="compare-name">
        <strong title={ep.name}>{ep.name}</strong>
        <span className={row.success === null ? '' : row.success ? 'success-text' : 'danger-text'}>
          {row.success === null ? 'Review' : row.success ? 'Passed' : 'Failed'}
        </span>
      </div>
      {source && !failed ? (
        <video
          ref={video}
          muted
          playsInline
          preload="auto"
          src={source}
          aria-label={ep.name}
          poster={session.example ? asset(session.example.id, index + 1 + '.webp') : undefined}
          onLoadedData={sync}
          onError={() => setFailed(true)}
        />
      ) : session.simulated ? (
        <Stage trials={[session.simulated[index]]} time={time} />
      ) : (
        <div className="compare-log">
          {failed && <p>Video unavailable. Showing recorded signals.</p>}
          {Object.keys(signals(session.batch, session.report.observation)).map((key) => (
            <div key={key}>
              <span>{key}</span>
              <b>{current?.[key] ?? '—'}</b>
            </div>
          ))}
        </div>
      )}
      <div className="compare-scores">
        <div>
          <span>Logged</span>
          <b>{reward}</b>
        </div>
        <ArrowRight size={18} />
        <div>
          <span>Revised</span>
          <b className="violet">{format(row.fixed.reward)}</b>
        </div>
      </div>
    </article>
  )
}

function value(n: number | null | undefined) {
  return n == null ? 'Unknown' : String(Number(n.toPrecision(5)))
}

export function Compare({
  session,
  rows,
  index,
  close,
}: {
  session: Session
  rows: Row[]
  index: number
  close: () => void
}) {
  const [peer, setPeer] = useState(() => comparisonPeer(rows, index)!)
  const pair = [rows[index], rows[peer]]
  const { batch, report } = session
  const duration = Math.max(...pair.map((r) => batch.episodes[r.index].duration))
  const [time, setTime] = useState(duration)
  const [playing, setPlaying] = useState(false)
  const ended = time >= duration
  useEffect(() => {
    if (!playing) return
    let frame: number
    const origin = performance.now() - time * 1000
    const tick = (now: number) => {
      const t = Math.max(0, Math.min((now - origin) / 1000, duration))
      setTime(t)
      if (t >= duration) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, duration])
  function seek(t: number) {
    setPlaying(false)
    setTime(t)
  }
  const [a, b] = pair
  const opposite = a.success !== null && b.success !== null && a.success !== b.success
  const same = a.payout !== undefined && a.payout === b.payout
  const event = a.events[0] ?? b.events[0]
  const all = activeCheck(session).map((rule, k) => ({ rule, k }))
  const differing = all.filter(({ k }) => a.fixed.conditions[k] !== b.fixed.conditions[k])
  const conditions = differing.length ? differing : all
  const source = session.example
    ? 'Simulator outcomes'
    : pair.every((r) => batch.episodes[r.index].success !== undefined)
      ? 'Supplied labels'
      : report.model
        ? 'Supplied labels or Gemini estimates'
        : 'Supplied labels or local checks'
  return (
    <Modal
      title={same && opposite ? 'Same reward, different outcomes' : 'Compare rollouts'}
      subtitle={source + ' · Scores reflect the full rollout. Scrub to inspect each measurement.'}
      onClose={close}
      size="compare"
    >
      <div className="compare-controls">
        <label>
          Compare with
          <select
            value={peer}
            onChange={(e) => {
              const next = Number(e.target.value)
              setPeer(next)
              seek(Math.max(batch.episodes[index].duration, batch.episodes[next].duration))
            }}
          >
            {rows
              .filter((r) => r.index !== index)
              .map((r) => (
                <option key={r.index} value={r.index}>
                  {batch.episodes[r.index].name}
                </option>
              ))}
          </select>
        </label>
        {event && (
          <button className="text-link" onClick={() => seek(event.start)}>
            <ScanSearch size={15} />
            Jump to {format(event.start)}s
          </button>
        )}
      </div>
      <div className="compare-grid">
        {pair.map((row) => (
          <Footage key={row.index} {...{ session, row, time, playing }} />
        ))}
      </div>
      <div className="compare-transport">
        <button
          aria-label={playing ? 'Pause both' : 'Play both'}
          className="primary"
          onClick={() => {
            if (ended) setTime(0)
            setPlaying(!playing)
          }}
        >
          {playing ? <Pause size={16} /> : ended ? <RotateCcw size={16} /> : <Play size={16} />}
          {playing ? 'Pause' : ended ? 'Replay both' : 'Play both'}
        </button>
        <input
          aria-label="Shared time in seconds"
          type="range"
          min={0}
          max={duration}
          step={0.001}
          value={time}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <span>
          {format(time)}
          <span> / {format(duration)}</span> s
        </span>
      </div>
      <section className="compare-criteria">
        <div>
          <h3>{differing.length ? 'What separates them' : 'Success conditions'}</h3>
          <span>Left</span>
          <span>Right</span>
        </div>
        {conditions.map(({ rule, k }) => (
          <div key={k}>
            <span>{describeRule(rule)}</span>
            {pair.map((r) => (
              <span key={r.index}>
                {value(sampleAt(r.trace, time)?.[rule.signal])}
                {r.fixed.conditions[k] ? (
                  <Check size={15} aria-label="Condition passed" className="success-text" />
                ) : (
                  <X size={15} aria-label="Condition failed" className="danger-text" />
                )}
              </span>
            ))}
          </div>
        ))}
        <p>
          Values show the last sample at or before {format(time)} s. Marks show whether each condition
          passed over its required interval.
        </p>
      </section>
    </Modal>
  )
}
