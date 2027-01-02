import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Maximize2,
  Minimize2,
  Move3D,
  Pause,
  Play,
  RotateCcw,
  Scan,
  StepBack,
  StepForward,
} from 'lucide-react'
import { pad } from '../data'
import { Stage, detail, wide } from './Stage'
import { DURATION, DWELL, SAMPLES, TEST, type Pair } from './model'
import { reason } from './bridge'

const rates = [0.25, 0.5, 1]
const ms = (s: number) => Math.round(1000 * s)
const restrict = (t: number) => Math.max(0, Math.min(DURATION, t))
type Props = {
  pair: Pair
  index: number
  select: (i: number) => void
  children: ReactNode
  autoPlay: boolean
}
export function Playback({ pair, index, select, children, autoPlay }: Props) {
  const [time, seek] = useState(DURATION)
  const [playing, play] = useState(false)
  const [rate, speed] = useState(0.5)
  const [view, aim] = useState(() => (window.innerWidth < 620 ? detail : wide))
  const [mode, modeChange] = useState<'loading' | '3d' | 'side'>('loading')
  const [enabled, annotations] = useState(true)
  const [full, expand] = useState(false)
  const [soundState, toggleSound] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const ctx = useRef<AudioContext | null>(null)
  const phase = useRef(DURATION)
  function go(t: number, active = false) {
    phase.current = restrict(t)
    seek(phase.current)
    play(active)
  }
  function toggle() {
    if (playing) play(false)
    else go(time >= DURATION ? 0 : time, true)
  }
  useEffect(() => {
    if (mode === 'loading') return
    if (!autoPlay || matchMedia('(prefers-reduced-motion: reduce)').matches) go(DURATION)
    else go(0, true)
  }, [pair, mode, autoPlay])
  useEffect(() => {
    if (!playing) return
    let last = performance.now(),
      id = 0
    function animate(now: number) {
      const before = phase.current
      const next = restrict(before + (Math.max(0, Math.min(100, now - last)) * rate) / 1000)
      last = now
      if (soundState && ctx.current) {
        for (const [i, t] of pair.entries()) {
          if (t.openedAt !== null && before < t.openedAt && next >= t.openedAt)
            cue(ctx.current, false, i)
          if (t.touchedAt !== null && before < t.touchedAt && next >= t.touchedAt)
            cue(ctx.current, true, i)
        }
      }
      phase.current = next
      seek(next)
      if (next < DURATION) id = requestAnimationFrame(animate)
      else play(false)
    }
    id = requestAnimationFrame(animate)
    function hide() {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [playing, rate, pair, soundState])
  useEffect(
    () => () => {
      void ctx.current?.close()
    },
    [],
  )
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') expand(false)
      if (e.target !== document.body) return
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        go(phase.current + (e.key === 'ArrowLeft' ? -1 : 1) / SAMPLES)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  useEffect(() => {
    if (!full) return
    const saved = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const body = container.current!
    const inert: HTMLElement[] = []
    let root: HTMLElement | null = body
    while (root && root !== document.body) {
      for (const el of root.parentElement?.children ?? []) {
        if (el !== root && el instanceof HTMLElement && !el.inert) {
          el.inert = true
          inert.push(el)
        }
      }
      root = root.parentElement
    }
    return () => {
      document.body.style.overflow = saved
      for (const el of inert) el.inert = false
    }
  }, [full])
  const second = pair[1]
  const status = (arm: 0 | 1) => {
    const trial = pair[arm]
    const free = trial.openedAt !== null && time >= trial.openedAt
    const atRest = trial.restedFor > 0 && time >= DURATION - trial.restedFor
    const pass = trial.result === 'placed'
    const ended = time === DURATION
    return (
      <span className={'trial-state ' + (ended ? (pass ? 'good' : 'bad') : '')}>
        <i />
        {ended ? reason(trial) : atRest ? 'Settling' : free ? 'Released' : 'Holding'}
      </span>
    )
  }
  return (
    <div
      ref={container}
      className={'lab-viewport' + (full ? ' expanded' : '')}
      role={full ? 'dialog' : undefined}
      aria-label={full ? 'Paired playback' : undefined}
    >
      {children}
      <div className="twin-frame">
        <Stage
          trials={pair}
          time={time}
          view={view}
          change={aim}
          click={toggle}
          annotate={enabled}
          onMode={modeChange}
        />
        <div className="pair-status">
          {status(0)}
          {status(1)}
        </div>
        <div className="camera-tool">
          <button
            className="cam"
            title={view.detail ? 'See full arm' : 'See gripper close-up'}
            aria-label={view.detail ? 'See full arm' : 'See gripper close-up'}
            onClick={() => aim(view.detail ? wide : detail)}
          >
            {view.detail ? <Move3D size={16} /> : <Scan size={16} />}
            <span>{view.detail ? 'Full arm' : 'Close-up'}</span>
          </button>
          <button
            className="cam"
            title="Reset camera"
            aria-label="Reset camera"
            onClick={() => aim(window.innerWidth < 620 ? detail : wide)}
          >
            <RotateCcw size={15} />
          </button>
        </div>
        {mode === 'loading' && <div className="rig-loading">Loading 3D view…</div>}
      </div>
      <div className="transport">
        <button
          className="play-toggle"
          aria-label={playing ? 'Pause experiment' : 'Play experiment'}
          onClick={toggle}
        >
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
          <span>{playing ? 'Pause' : time >= DURATION ? 'Replay' : 'Play'}</span>
        </button>
        <div className="frame-step">
          <button
            aria-label="Previous sample"
            title="Previous sample"
            onClick={() => go((Math.round(time * SAMPLES) - 1) / SAMPLES)}
          >
            <StepBack size={14} />
          </button>
          <button
            aria-label="Next sample"
            title="Next sample"
            onClick={() => go((Math.round(time * SAMPLES) + 1) / SAMPLES)}
          >
            <StepForward size={14} />
          </button>
        </div>
        <span className="elapsed">
          {time.toFixed(3)} <i>/ {DURATION.toFixed(2)} s</i>
        </span>
        <div className="lab-scrub">
          <div className="scrub-groove">
            <i className="dwell-zone" style={{ width: (DWELL / DURATION) * 100 + '%' }} />
            <i className="played" style={{ width: (time / DURATION) * 100 + '%' }} />
            <span className="cursor-at" style={{ left: (time / DURATION) * 100 + '%' }} />
          </div>
          <input
            aria-label="Experiment time"
            type="range"
            min="0"
            max={DURATION}
            step="0.001"
            value={time}
            onChange={(ev) => go(+ev.target.value)}
          />
          {second.openedAt !== null && (
            <button
              className="cue release-mark"
              onClick={() => go(second.openedAt!)}
              title={`Release at ${ms(second.openedAt)} ms`}
              aria-label="Go to release"
              style={{ left: (second.openedAt / DURATION) * 100 + '%' }}
            />
          )}
          <button
            className="cue window-mark"
            title="Start of the final 500 ms"
            aria-label="Go to final 500 milliseconds"
            style={{ left: (1 - DWELL / DURATION) * 100 + '%' }}
            onClick={() => go(DURATION - DWELL)}
          />
        </div>
        <button
          className="lab-speed"
          aria-label="Change playback speed"
          onClick={() => speed(rates[(rates.indexOf(rate) + 1) % rates.length])}
        >
          {rate}×
        </button>
        <button
          className="measure-button"
          title="Show measurements"
          aria-label="Show measurements"
          aria-pressed={enabled}
          onClick={() => annotations(!enabled)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M2 6h16v8H2zM5 6v4m3-4v2m4-2v4m3-4v2" />
          </svg>
        </button>
        {'AudioContext' in window && (
          <button
            className="sound-button"
            aria-pressed={soundState}
            aria-label="Release and impact sounds"
            title="Release and impact sounds"
            onClick={() => {
              if (!ctx.current) ctx.current = new AudioContext()
              if (!soundState) {
                void ctx.current.resume()
                if (!playing) go(0, true)
              }
              toggleSound(!soundState)
            }}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            >
              <path d="M2 7h3l5-4v14l-5-4H2Z" />
              {soundState ? <path d="M13 7q3 3 0 6m2-9q6 6 0 12" /> : <path d="m13 8 5 5m0-5-5 5" />}
            </svg>
          </button>
        )}
        <button
          onClick={() => expand(!full)}
          aria-label={full ? 'Exit expanded view' : 'Expand playback'}
          title={full ? 'Exit expanded view' : 'Expand playback'}
        >
          {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
      {full && (
        <div className="viewer-index">
          <button onClick={() => select((index + TEST - 1) % TEST)}>Previous</button>Trial{' '}
          {pad(index + 1)} / {TEST}
          <button onClick={() => select((index + 1) % TEST)}>Next</button>
        </div>
      )}
    </div>
  )
}

function cue(audio: AudioContext, contact: boolean, arm: number) {
  const t = audio.currentTime
  const pan = audio.createStereoPanner()
  pan.pan.value = arm ? 0.4 : -0.4
  pan.connect(audio.destination)
  for (const hz of contact ? [185, 320, 712] : [966, 1740]) {
    const oscillator = audio.createOscillator(),
      gain = audio.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(hz, t)
    oscillator.frequency.exponentialRampToValueAtTime(hz * 0.68, t + 0.04)
    gain.gain.setValueAtTime(contact ? 0.095 : 0.026, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (contact ? 0.13 : 0.045))
    oscillator.connect(gain)
    gain.connect(pan)
    oscillator.start(t)
    oscillator.stop(t + 0.16)
  }
}
