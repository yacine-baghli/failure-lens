import { useEffect, useMemo, useRef, useState } from 'react'
import { Stage } from './lab/Stage'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Video,
} from 'lucide-react'
import { eventBands, failureAt } from '../shared/events'
import { asset, format, pad, stamp, type Row, type Session, type Focus } from './data'
import type { Sample } from '../shared/types'

export type Cue = { i: number; t: number; play: boolean; preview?: boolean; incident?: string }
interface Props {
  session: Session
  rows: Row[]
  time: number
  onTime: (t: number) => void
  cue: Cue
  focus: Focus
}
function telemetryAt(rows: Sample[], t: number) {
  return rows.findLast((s) => s.t <= t) ?? rows[0] ?? { t }
}

export function Viewer({ session, rows, time, onTime, cue, focus }: Props) {
  const { batch, playback, example, boxes } = session
  const i = cue.i,
    ep = batch.episodes[i],
    row = rows[i],
    duration = ep.duration
  const source = playback[i]
  const v = useRef<HTMLVideoElement>(null),
    container = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false),
    [overlay, setOverlay] = useState(true)
  const [failed, setFailed] = useState(false),
    [rate, setRate] = useState(1),
    [full, setFull] = useState(false)
  const video = !!source && !failed
  const ended = time >= duration - 0.02
  const bad = row.success === false
  const event = failureAt(row.events, time, cue.incident)
  const bands = useMemo(() => eventBands(row.events, duration / 800), [row.events, duration])
  const region = boxes?.[i]?.[Math.min(boxes[i].length - 1, Math.floor(time * 24))]
  const activity = event
    ? session.report.clusters.find((c) => c.events.includes(event.id))?.label
    : null
  const frame = telemetryAt(row.trace, time)
  useEffect(() => {
    const el = v.current
    setFailed(false)
    setPlaying(false)
    function loadAtTime() {
      if (!el) return
      el.currentTime = cue.t
      el.playbackRate = rate
      if (cue.play)
        void el
          .play()
          .then(() => setPlaying(true))
          .catch(() => setPlaying(false))
      else el.pause()
    }
    if (!source) setPlaying(cue.play)
    else if (el?.readyState) loadAtTime()
    else el?.addEventListener('loadedmetadata', loadAtTime, { once: true })
    return () => {
      el?.removeEventListener('loadedmetadata', loadAtTime)
    }
  }, [cue, source])
  useEffect(() => {
    if (!playing) return
    let handle: number
    const start = performance.now(),
      initial = time
    function tick() {
      const t = video
        ? (v.current?.currentTime ?? 0)
        : Math.min(duration, initial + ((performance.now() - start) / 1000) * rate)
      onTime(t)
      if (t >= duration) setPlaying(false)
      else handle = requestAnimationFrame(tick)
    }
    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [playing, rate, video, cue])
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  function toggle() {
    if (ended || cue.preview) return focus(i, 0, true)
    if (!video) {
      setPlaying(!playing)
      return
    }
    if (playing) v.current?.pause()
    else void v.current?.play().catch(() => setPlaying(false))
  }
  function changeSpeed() {
    const rateNext = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : rate === 0.25 ? 1.5 : 1
    setRate(rateNext)
    if (v.current) v.current.playbackRate = rateNext
  }
  async function enterFull() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (container.current?.requestFullscreen) await container.current.requestFullscreen()
      else setFull((f) => !f)
    } catch {
      setFull((f) => !f)
    }
  }
  const Icon = ended ? RotateCcw : playing ? Pause : Play
  return (
    <div
      className={'viewer-wrap' + (full ? ' expanded' : '')}
      ref={container}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && full && !document.fullscreenElement) setFull(false)
      }}
    >
      <div className="viewer">
        {source && (
          <video
            ref={v}
            key={source}
            src={source}
            muted
            playsInline
            preload="auto"
            aria-label={ep.name}
            poster={example ? asset(example.id, `${i + 1}.webp`) : undefined}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              setPlaying(false)
              onTime(duration)
            }}
            onError={() => {
              setFailed(true)
              setPlaying(false)
            }}
            className={failed ? 'media-hidden' : ''}
          />
        )}
        {!video && session.simulated && <Stage trials={[session.simulated[i]]} time={time} />}
        {!video && !session.simulated && (
          <div className="signals">
            <div className="signal-title">
              {failed ? (
                <>
                  <AlertCircle size={16} /> Clip unavailable · showing recorded signals
                </>
              ) : (
                'Trajectory signals'
              )}
            </div>
            <div className="signals-list">
              {Object.entries(frame)
                .filter(([k]) => k !== 't')
                .map(([key, value]) => (
                  <div key={key}>
                    <span>{key}</span>
                    <b>{value?.toFixed(3) ?? 'Unknown'}</b>
                  </div>
                ))}
            </div>
          </div>
        )}
        <div className="shade" />
        <button
          className="viewport"
          aria-label={playing ? 'Pause video' : 'Play video'}
          onClick={toggle}
        />
        <div className="video-top">
          <div className="glass roll-jump">
            <Video size={15} strokeWidth={2} />
            <span>{example ? `Rollout ${pad(i + 1)}` : ep.name}</span>
            {rows.length > 1 && (
              <>
                <i />
                <button
                  aria-label="Previous rollout"
                  onClick={() => focus((i + rows.length - 1) % rows.length)}
                >
                  <ChevronLeft size={16} />
                </button>
                <button aria-label="Next rollout" onClick={() => focus((i + 1) % rows.length)}>
                  <ChevronRight size={16} />
                </button>
              </>
            )}
          </div>
          <span className={`glass outcome ${bad ? 'bad' : row.success ? 'good' : 'unsure'}`}>
            <i />
            {bad ? 'Failed' : row.success ? 'Passed' : 'Review'}
          </span>
        </div>
        {video && overlay && event && (
          <div
            className={'target' + (region ? '' : ' caption') + (event.recovered ? ' recovered' : '')}
            style={
              region
                ? {
                    left: `${region[0]}%`,
                    top: `${region[1]}%`,
                    width: `${region[2]}%`,
                    height: `${region[3]}%`,
                  }
                : undefined
            }
          >
            {region && (
              <>
                <u />
                <u />
                <u />
                <u />
              </>
            )}
            <span className={region && region[0] > 57 ? 'tag left' : 'tag'}>
              {activity || event.title}
            </span>
          </div>
        )}
        <div className="player-controls">
          <button
            onClick={toggle}
            className="play"
            aria-label={playing ? 'Pause' : ended ? 'Replay' : 'Play'}
          >
            <Icon size={17} fill={ended ? 'none' : 'currentColor'} strokeWidth={2} />
          </button>
          <span className="timer">
            {stamp(time).slice(0, 5)} <span>/ {stamp(duration).slice(0, 5)}</span>
          </span>
          <div className="scrub">
            <i style={{ width: `${(100 * time) / duration}%` }} />
            {bands.map((e) => (
              <div
                key={e.start}
                className="red-segment"
                style={{
                  left: `${(100 * e.start) / duration}%`,
                  width: `${Math.max(0.5, (100 * (e.end - e.start)) / duration)}%`,
                }}
              />
            ))}
            <div className="thumb" style={{ left: `${(100 * time) / duration}%` }} />
            <input
              type="range"
              min={0}
              max={duration}
              step={0.01}
              aria-label="Seek rollout"
              value={time}
              onChange={(e) => focus(i, Number(e.target.value))}
            />
          </div>
          <button
            className="speed"
            aria-label={`Playback speed ${rate}. Change speed`}
            onClick={changeSpeed}
          >
            {rate}×
          </button>
          {!!source && (
            <button
              aria-label={overlay ? 'Hide annotations' : 'Show annotations'}
              title={overlay ? 'Hide annotations' : 'Show annotations'}
              onClick={() => setOverlay(!overlay)}
            >
              {overlay ? <Eye size={17} /> : <EyeOff size={17} />}
            </button>
          )}
          <button
            onClick={enterFull}
            title="Fullscreen"
            aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>
    </div>
  )
}

export function RolloutStrip({
  session,
  rows,
  focus,
  index,
}: {
  session: Session
  rows: Row[]
  focus: Focus
  index: number
}) {
  const [filter, setFilter] = useState<'All' | 'Failed' | 'Passed' | 'Review'>('All')
  const labels = rows.map((r) => (r.success === null ? 'Review' : r.success ? 'Passed' : 'Failed'))
  const list = rows.filter((_, i) => filter === 'All' || filter === labels[i])
  return (
    <section className="rollouts">
      <div className="strip-head">
        <h2>
          Rollouts <span className="n">{rows.length}</span>
        </h2>
        <div className="filters" role="group" aria-label="Filter rollouts">
          {(['All', 'Failed', 'Passed', 'Review'] as const)
            .filter((x) => x === 'All' || labels.includes(x))
            .map((mode) => (
              <button onClick={() => setFilter(mode)} key={mode} aria-pressed={filter === mode}>
                {mode}
              </button>
            ))}
        </div>
      </div>
      <div className="rollout-strip">
        {list.map((r) => {
          const i = r.index
          const ep = session.batch.episodes[i]
          return (
            <button
              key={i}
              className={'rollout-tile' + (i === index ? ' selected' : '')}
              onClick={() => {
                focus(i)
                if (window.matchMedia('(max-width: 900px)').matches)
                  document.querySelector('.playback')?.scrollIntoView({ block: 'start' })
              }}
              aria-label={`Open ${ep.name}, ${labels[i]}`}
              aria-pressed={i === index}
            >
              <div className="rollout-img">
                {session.example ? (
                  <img src={asset(session.example.id, `${i + 1}.webp`)} loading="lazy" alt="" />
                ) : session.playback[i] ? (
                  <video
                    muted
                    playsInline
                    preload="metadata"
                    src={session.playback[i] + '#t=' + Math.max(0.1, ep.duration * 0.7)}
                  />
                ) : (
                  <div className="mini-log">
                    {Object.keys(session.batch.signals)
                      .slice(0, 4)
                      .map((k) => (
                        <span key={k}>
                          {k} {ep.samples.at(-1)?.[k]?.toFixed(2)}
                        </span>
                      ))}
                  </div>
                )}
                <span className={'roll-status ' + labels[i]}>
                  <i />
                  {labels[i]}
                </span>
                {r.falseWin && (
                  <span className="gap-icon" title="High reward despite failure">
                    <AlertCircle size={15} />
                  </span>
                )}
              </div>
              <div className="tile-caption">
                <b>{ep.name}</b>
                <span>
                  {r.payout !== undefined ? `R ${format(r.payout)}` : `${ep.duration.toFixed(1)}s`}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
