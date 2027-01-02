import { useEffect, useMemo, useState } from 'react'
import { Check, Download, LoaderCircle, ScanSearch, X } from 'lucide-react'
import { Modal } from './Dialog'
import { regression, runChallenge, type StressSet } from '../shared/challenge'
import { activeCheck, asset, download, format, type Session } from './data'

function PulsePlot({ stress, hz, limit }: { stress: StressSet; hz: number; limit: number }) {
  const speed = stress.columns.indexOf('speed_mps')
  const from = 5.55,
    to = 5.86
  const detail = stress.cases[0].values
    .map((v, i) => ({ t: v[0], speed: 1000 * v[speed], observed: i % (stress.hz / hz) === 0 }))
    .filter((p) => p.t > from && p.t < to)
  const measured = detail.filter((p) => p.observed)
  const max = Math.max(...detail.map((p) => p.speed), limit) * 1.12
  const point = (p: (typeof detail)[number]) => [
    10 + ((p.t - from) / (to - from)) * 340,
    91 - (p.speed / max) * 80,
  ]
  const line = (d: typeof detail) => d.map((p) => point(p).join(',')).join(' ')
  return (
    <div className="pulse-box">
      <div className="pulse-label">
        <span>Speed · mm/s</span>
        <b>{Math.round(Math.max(...measured.map((p) => p.speed)))} measured</b>
      </div>
      <svg
        viewBox="0 0 360 105"
        role="img"
        aria-label={
          'Speed samples at ' + hz + ' hertz against a ' + limit + ' millimeter per second limit'
        }
      >
        <line x1={7} x2={353} y1={91} y2={91} stroke="#dddfea" />
        <line
          x1={7}
          x2={353}
          y1={91 - (limit / max) * 80}
          y2={91 - (limit / max) * 80}
          stroke="#ed594a"
          strokeDasharray="4 3"
        />
        <text x="10" y={85 - (limit / max) * 80} fill="#ad443c" fontSize="12">
          Limit {limit}
        </text>
        <polyline points={line(detail)} stroke="#c3c5d5" fill="none" strokeWidth="2.5" />
        <polyline points={line(measured)} stroke="#1e6ab3" fill="none" strokeWidth="2.5" />
        {measured.map((p) => (
          <circle
            key={p.t}
            cx={point(p)[0]}
            cy={point(p)[1]}
            r={hz === 12 ? 4.5 : 2.6}
            fill="#1e6ab3"
            stroke="white"
            strokeWidth="1"
          />
        ))}
      </svg>
      <div className="pulse-label">
        <span>5.55 s</span>
        <span>5.86 s</span>
      </div>
    </div>
  )
}

function Experiment({ stress, session }: { stress: StressSet; session: Session }) {
  const [hz, setHz] = useState(12),
    [selected, setSelected] = useState(0)
  const check = activeCheck(session)
  const attempts = useMemo(
    () => runChallenge(stress, hz, check, session.batch.threshold),
    [stress, hz, check, session],
  )
  const before = attempts.filter((r) => r.before).length,
    after = attempts.filter((r) => r.after).length
  const current = attempts[selected]
  return (
    <div className="experiment">
      <div className="stress-head">
        <div>
          <span>Reward gaps</span>
          <b aria-live="polite">
            {before} → <span className={after ? 'danger-text' : 'success-text'}>{after}</span>
          </b>
        </div>
        <div className="switcher" role="group" aria-label="Logging frequency">
          {[12, stress.hz].map((n) => (
            <button key={n} aria-pressed={hz === n} onClick={() => setHz(n)}>
              {n} Hz
            </button>
          ))}
        </div>
      </div>
      <div className="stress-detail">
        <div>
          <b>{current.name}</b>
          <p>{current.note}</p>
          {selected === 0 && (
            <p>
              {hz === 12
                ? 'The logger misses the spike. Switch to 120 Hz to see what happened.'
                : 'The faster logger captures the spike. A speed check can now reject this rollout.'}
            </p>
          )}
        </div>
        {selected === 0 && (
          <PulsePlot stress={stress} hz={hz} limit={session.example?.id === 'drawer' ? 10 : 20} />
        )}
      </div>
      <div className="stress-table test-table">
        <div>
          <span>Variation</span>
          <span>Outcome</span>
          <span>Original</span>
          <span>Revised</span>
          <span>Match</span>
        </div>
        {attempts.map((r, i) => (
          <button
            key={i}
            aria-pressed={selected === i}
            className={selected === i ? 'chosen' : ''}
            onClick={() => setSelected(i)}
          >
            <span>{r.name}</span>
            <span>{r.success ? 'Pass' : 'Fail'}</span>
            <span className={r.before ? 'danger-text' : ''}>{format(r.original)}</span>
            <span className={r.after ? 'bad-score' : ''}>{format(r.fixed.reward)}</span>
            <span>
              {r.after ? (
                <X className="danger-text" aria-label="Mismatch" size={15} />
              ) : (
                <Check className="success-text" aria-label="Match" size={15} />
              )}
            </span>
          </button>
        ))}
      </div>
      <p className="fine-print">
        The reference uses the task specification at 120 Hz. We vary how often the proposed check sees
        the same states. These scripted trials test the reward logic and sampling, without evaluating a
        trained policy.
      </p>
      <div className="actions">
        <button
          className="secondary"
          onClick={() => download('test_reward_' + hz + 'hz.py', regression(check, attempts))}
        >
          <Download size={15} />
          Download {hz} Hz tests
        </button>
      </div>
    </div>
  )
}

export function StressTest({ session }: { session: Session }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<StressSet>()
  const [error, setError] = useState(false)
  const id = session.example?.id
  useEffect(() => {
    if (!id || !open || data) return
    let active = true
    setError(false)
    fetch(asset(id, 'challenges.json'))
      .then((r) => r.json())
      .then((set) => {
        if (active) setData(set)
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [id, open, data])
  if (!id) return null
  return (
    <>
      <button onClick={() => setOpen(true)} className="stress-open">
        <ScanSearch size={16} />
        Stress-test on 8 new variations
      </button>
      {open && (
        <Modal
          title="Can the fix still be fooled?"
          subtitle="Eight extra simulation traces, held out from the original analysis."
          onClose={() => setOpen(false)}
          wide
        >
          {data ? (
            <Experiment session={session} stress={data} />
          ) : error ? (
            <p role="alert">
              Could not load the variations. Check your connection and reopen this test.
            </p>
          ) : (
            <p role="status">
              <LoaderCircle className="spin" size={15} /> Loading test cases…
            </p>
          )}
        </Modal>
      )}
    </>
  )
}
