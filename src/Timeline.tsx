import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Info } from 'lucide-react'
import { eventBands } from '../shared/events'
import { replayCurve } from '../shared/checks'
import { activeCheck, format, type Row, type Session, type Focus } from './data'

type Pair = [number, number]
function interpolate(data: Pair[], t: number) {
  if (t <= data[0][0]) return data[0][1]
  const end = data.findIndex((p) => p[0] >= t)
  if (end < 0) return data.at(-1)![1]
  const a = data[end - 1],
    b = data[end]
  return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0] || 1)
}

export function Timeline({
  session,
  row,
  time,
  focus,
  patched,
}: {
  session: Session
  row: Row
  time: number
  focus: Focus
  patched: boolean
}) {
  const episode = session.batch.episodes[row.index],
    duration = episode.duration
  const element = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600),
    [hover, setHover] = useState<number | null>(null)
  const [hidden, setHidden] = useState<string[]>([]),
    [help, setHelp] = useState(false)
  useEffect(() => {
    const resize = new ResizeObserver((e) => setWidth(e[0].contentRect.width))
    if (element.current) resize.observe(element.current)
    return () => resize.disconnect()
  }, [])
  const datasets = useMemo(() => {
    const readings = session.report.observation.readings[row.index]
    const collected: Pair[] = episode.samples
      .filter((s) => s.reward !== undefined)
      .map((s) => [s.t, s.reward!])
    const progress: Pair[] = readings.trace.map((s) => [s.t, s.progress / 100])
    const check = activeCheck(session)
    const fixed: Pair[] = patched
      ? replayCurve(row.trace, check).map((reward, i) => [row.trace[i].t, reward])
      : []
    const lines = [
      { name: 'Reward', color: '#1266bf', points: collected },
      patched
        ? { name: 'Revised reward', color: '#069e85', points: fixed }
        : { name: 'Task progress', color: '#079b83', points: progress },
    ].filter((d) => d.points.length)
    return lines
  }, [session, row, patched])
  const min = Math.min(0, ...datasets.flatMap((d) => d.points.map((p) => p[1]))),
    max = Math.max(1, ...datasets.flatMap((d) => d.points.map((p) => p[1])))
  const H = 131,
    W = width,
    pad = 33,
    top = 11,
    span = H - top - 26,
    inner = Math.max(1, W - pad - 12)
  const bands = useMemo(() => eventBands(row.events, duration / inner), [row.events, duration, inner])
  const x = (t: number) => pad + (inner * t) / duration
  const y = (v: number) => top + ((max - v) * span) / (max - min)
  const toTime = (pointer: number) =>
    Math.min(
      duration,
      Math.max(
        0,
        ((pointer - (element.current?.getBoundingClientRect().left || 0) - pad) * duration) / inner,
      ),
    )
  const visible = datasets.filter((d) => !hidden.includes(d.name))
  const times = duration === 6 && width > 430 ? 6 : 4
  const cursor = hover ?? time
  return (
    <section className="panel timeline">
      <div className="chart-header">
        <h2>
          <Activity size={17} /> {patched ? 'Reward replay' : 'Reward timeline'}
          <button
            className="info"
            onClick={() => setHelp((v) => !v)}
            aria-expanded={help}
            aria-label="Explain chart"
          >
            <Info size={14} />
          </button>
        </h2>
        <div className="legend">
          {datasets.map((line) => (
            <button
              key={line.name}
              onClick={() =>
                setHidden((old) =>
                  old.includes(line.name)
                    ? old.filter((k) => k !== line.name)
                    : visible.length > 1
                      ? [...old, line.name]
                      : [],
                )
              }
              aria-pressed={!hidden.includes(line.name)}
            >
              <i style={{ background: line.color }} />
              {line.name}
              <b>{cursor < line.points[0][0] ? '—' : format(interpolate(line.points, cursor))}</b>
            </button>
          ))}
        </div>
      </div>
      {help && (
        <div className="chart-help">
          {datasets[0].name === 'Reward' ? 'Purple shows logged reward. ' : 'No reward was logged. '}
          {patched
            ? 'Green shows the proposed reward on each prefix of the trace.'
            : session.report.model
              ? 'Green is Gemini’s visual estimate of progress toward the task.'
              : session.example
                ? 'Green tracks hand-defined milestones. Only satisfying the complete check earns 100%.'
                : 'Green reflects the fraction of conditions currently true, with full credit reserved for a final pass.'}{' '}
          The shaded interval marks a detected failure. Select a point to seek.
        </div>
      )}
      <div
        className="plot"
        ref={element}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') setHover(toTime(e.clientX))
          if (e.buttons === 1) focus(row.index, toTime(e.clientX))
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          focus(row.index, toTime(e.clientX))
        }}
        role="slider"
        tabIndex={0}
        aria-label="Reward chart time in seconds"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={Number(time.toFixed(2))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault()
            focus(
              row.index,
              Math.min(duration, Math.max(0, time + (e.key === 'ArrowLeft' ? -0.1 : 0.1))),
            )
          }
        }}
      >
        <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
          <defs>
            <linearGradient id="reward-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#1e6ebc" stopOpacity=".095" />
              <stop offset="1" stopColor="#1e6ebc" stopOpacity=".005" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((d) => (
            <g key={d}>
              <text x={pad - 8} y={y(min + d * (max - min)) + 3.5} textAnchor="end">
                {Number((min + d * (max - min)).toFixed(2)).toFixed(max <= 2 ? 1 : 0)}
              </text>
              <path
                d={`M${pad} ${y(min + d * (max - min))} h${inner}`}
                stroke="#e2e4ea"
                strokeDasharray={d === 0 ? '' : '3 4'}
              />
            </g>
          ))}
          {Array.from({ length: times + 1 }, (_, i) => (
            <text key={i} x={x((duration * i) / times)} y={H - 4} textAnchor="middle">
              {Number(((duration * i) / times).toFixed(1))}s
            </text>
          ))}
          {bands.map((e) => (
            <g key={e.start}>
              <rect
                x={x(e.start)}
                y={top - 5}
                width={Math.max(x(e.end) - x(e.start), 1.4)}
                height={span + 5}
                fill="#fc5d48"
                opacity=".085"
              />
              <path
                d={`M${x(e.start)} ${top - 4} v${span + 4}`}
                stroke="#ed695b"
                strokeDasharray="3 3"
                strokeWidth="1.3"
              />
              <circle
                cx={x(e.start)}
                cy={top - 4}
                r="3.5"
                fill="#f05e50"
                stroke="white"
                strokeWidth="1"
              />
            </g>
          ))}
          {visible.map((d) => {
            const lines = d.points.map(([t, v]) => `${x(t)},${y(v)}`).join(' ')
            return (
              <g key={d.name}>
                {d.name === 'Reward' && d.points.length > 1 && (
                  <polygon
                    points={`${x(d.points[0][0])},${top + span} ${lines} ${x(d.points.at(-1)![0])},${top + span}`}
                    fill="url(#reward-fill)"
                  />
                )}
                <polyline
                  points={lines}
                  fill="none"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  stroke={d.color}
                />
                {d.points.length === 1 && (
                  <circle cx={x(d.points[0][0])} cy={y(d.points[0][1])} r={4} fill={d.color} />
                )}
              </g>
            )
          })}
          <path d={`M${x(time)} ${top - 6} v${span + 8}`} stroke="#3d4050" strokeWidth="1.2" />
          {hover !== null && (
            <path d={`M${x(hover)} ${top - 6} v${span + 8}`} stroke="#afb4c1" strokeDasharray="3 2" />
          )}
          {visible
            .filter((d) => cursor >= d.points[0][0] && cursor <= d.points.at(-1)![0] + 0.01)
            .map((d) => (
              <circle
                key={d.name}
                cx={x(cursor)}
                cy={y(interpolate(d.points, cursor))}
                r="4.5"
                fill={d.color}
                stroke="white"
                strokeWidth="2"
              />
            ))}
        </svg>
        {hover !== null && (
          <div
            className="chart-tip"
            style={{
              left: Math.max(0, Math.min(W - 163, x(hover) + (x(hover) > W - 181 ? -163 : 10))),
            }}
          >
            <strong>{format(hover)}s</strong>
            {datasets.map((d) => (
              <div key={d.name}>
                <i style={{ background: d.color }} />
                {d.name}
                <b>{hover < d.points[0][0] ? '–' : format(interpolate(d.points, hover))}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
