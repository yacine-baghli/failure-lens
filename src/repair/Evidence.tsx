import { useState } from 'react'
import { DURATION, DWELL, SAMPLES, type Pair } from '../lab/model'
import type { PickTest } from './proposal'

const channels = {
  height: { key: 'height_m', min: 7, max: 11, label: 'cube bottom', unit: 'mm' },
  speed: { key: 'speed_mps', min: 0, max: 20, label: 'speed', unit: 'mm/s' },
  position: { key: 'offset_m', min: 0, max: 62, label: 'offset', unit: 'mm' },
  release: { key: 'held', min: 0, max: 0, label: 'gripper', unit: '' },
}
const count = DWELL * SAMPLES
const start = DURATION - DWELL
/** Both traces use the same physical scale. Initialize the cursor on the
 * worst reading during the test. The user can inspect all 61 logged samples. */
export function Evidence({ pair, pick }: { pair: Pair; pick: PickTest }) {
  const { key, min, max, label, unit } = channels[pick.sensor]
  const a = pair.map((t) => t.samples.slice(-count - 1).map((s) => s[key]! * (unit ? 1000 : 1)))
  const end = pick.window === 'end'
  const worst = (n: number) => (min === 0 ? n : Math.max(min - n, n - max))
  const [index, move] = useState(() =>
    end ? count : a[0].reduce((i, n, j) => (worst(n) > worst(a[0][i]) ? j : i), 0),
  )
  const domain = Math.max(1, max, ...a[0], ...a[1])
  const y = (v: number) => 66 - (v * 59) / domain
  const x = (i: number) => (i * 440) / count
  const t = (start + index / SAMPLES).toFixed(3) + ' s'
  const reading = (v: number) => (unit ? +v.toFixed(2) + ' ' + unit : v ? 'held' : 'open')
  const left = reading(a[0][index]),
    right = reading(a[1][index])
  return (
    <div className="sensor-proof">
      <div className="sensor-values">
        <span className="t-fail">Left {left}</span>
        <span className="t-pass">Right {right}</span>
        <b>{t}</b>
      </div>
      <div className="sensor-plot">
        <svg aria-hidden="true" viewBox="0 0 440 74" preserveAspectRatio="none">
          <rect
            x={end ? 434 : 0}
            width={end ? 6 : 440}
            y={y(max) - 1}
            height={y(min) - y(max) + 2}
            fill="#deeee7"
          />
          <path
            d={'M0 ' + y(max) + 'H440' + (min ? 'M0 ' + y(min) + 'H440' : '')}
            stroke="#618376"
            strokeWidth={1}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
            fill="none"
          />
          {a.map((series, i) => (
            <path
              key={i}
              d={series
                .map((n, j) => (j ? (unit ? 'L' : 'H') : 'M') + x(j) + (unit || !j ? ' ' : 'V') + y(n))
                .join(' ')}
              fill="none"
              stroke={i ? '#04775d' : '#c34212'}
              strokeWidth={1.8}
              strokeDasharray={i ? '5 3' : undefined}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path
            d={'M' + x(index) + ' 0v74'}
            stroke="#222824"
            strokeWidth={1.1}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <input
          type="range"
          aria-label={'Inspect ' + label + ' over the final 500 ms'}
          aria-valuetext={t + ', left ' + left + ', right ' + right}
          min={0}
          max={count}
          value={index}
          step={1}
          onChange={(e) => move(+e.target.value)}
        />
      </div>
      <div className="sensor-time">
        <span>1.100 s</span>
        <span>{end ? 'Only the last sample counts' : 'Drag to compare readings'}</span>
        <span>1.600 s</span>
      </div>
    </div>
  )
}
