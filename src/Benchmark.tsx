import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { benchmark, methods, type Method, type Pair } from '../shared/benchmark'
import { base, repository } from './data'

const pct = (n: number | null) => (n === null ? '—' : (100 * n).toFixed(1) + '%')
const fmt = (n: number) => n.toLocaleString('en-US')

export function Benchmark() {
  const [rows, setRows] = useState<Pair[]>()
  const [method, setMethod] = useState<Method>('Both agree')
  const [error, setError] = useState(false)
  useEffect(() => {
    const control = new AbortController()
    fetch(base('benchmark.json'), { signal: control.signal })
      .then(async (response) => {
        if (!response.ok) throw Error()
        const data = await response.json()
        if (!Array.isArray(data.rows) || data.rows.length !== 2807) throw Error()
        setRows(data.rows)
      })
      .catch(() => {
        if (!control.signal.aborted) setError(true)
      })
    return () => control.abort()
  }, [])
  if (!rows)
    return (
      <p className="eval-note">
        {error ? (
          <a href={repository + '/tree/main/eval'}>See the larger benchmark on GitHub</a>
        ) : (
          'Loading the remaining benchmark rows…'
        )}
      </p>
    )
  const score = benchmark(rows, method)
  const calls = score.tp + score.fp
  const near = score.groups[3]
  return (
    <section className="panel benchmark" aria-labelledby="benchmark-title">
      <div className="eyebrow">External benchmark · {fmt(score.n)} other examples</div>
      <h2 id="benchmark-title">Would you trust a success call?</h2>
      <p>
        Try the same rule on the rest of RoboRewardBench. These published Gemini 3 Pro and Flash Preview
        scores from Stanford HELM exclude the 24 examples above.
      </p>
      <div className="bench-methods filters" role="group" aria-label="Benchmark decision rule">
        {methods.map((m) => (
          <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)}>
            {m}
          </button>
        ))}
      </div>
      <div className="bench-reading" role="status">
        <div>
          <b>
            {calls ? (
              <>
                <span>{fmt(score.fp)}</span> of {fmt(calls)} success calls were wrong.
              </>
            ) : (
              'The rule rejected every successful attempt.'
            )}
          </b>
          <p>
            {calls
              ? `Among ${near.n} near misses, ${near.missed} passed and ${near.deferred} went to review.`
              : `Failures make up ${pct(score.agreement)} of the set. Always predicting failure misses all ${score.fn} successes.`}
          </p>
        </div>
        <dl>
          <div>
            <dt>Agreement</dt>
            <dd>{pct(score.agreement)}</dd>
          </div>
          <div>
            <dt>Coverage</dt>
            <dd>{pct(score.coverage)}</dd>
          </div>
          <div>
            <dt>Balanced accuracy</dt>
            <dd>{pct(score.balanced)}</dd>
          </div>
        </dl>
      </div>
      <figure className="bench-chart" aria-label="Outcomes by human grade">
        <figcaption>
          <span>Human grade</span>
          <span className="bench-key">
            <span>Correct</span>
            <span>Wrong</span>
            <span>Review</span>
          </span>
        </figcaption>
        <ul>
          {score.groups.map((g) => (
            <li
              key={g.grade}
              aria-label={`${g.label}, ${g.n} attempts. ${g.correct} correct, ${g.missed} wrong, ${g.deferred} sent to review.`}
            >
              <span>
                {g.grade} · {g.label}
              </span>
              <span className="bench-track" aria-hidden="true">
                <i style={{ width: pct(g.correct / g.n) }} />
                <i style={{ width: pct(g.missed / g.n) }} />
                <i style={{ width: pct(g.deferred / g.n) }} />
              </span>
              <span className="bench-counts" aria-hidden="true">
                <b>{g.correct}</b>
                <b>{g.missed}</b>
                <b>{g.deferred}</b>
              </span>
            </li>
          ))}
        </ul>
      </figure>
      <p className="bench-caption">
        {fmt(score.correct)} of {fmt(score.decided)} decisions matched human labels.{' '}
        {fmt(score.deferred)} went to review. Coverage counts how often the rule decides. Balanced
        accuracy weights actual successes and failures equally among decided cases.
      </p>
      <div className="text-links">
        <a href={base('benchmark.json')} download>
          <Download size={14} />
          Download paired grades
        </a>
        <a
          href={repository + '/blob/main/eval/README.md#larger-comparison'}
          target="_blank"
          rel="noreferrer"
        >
          How we matched the rows
        </a>
      </div>
    </section>
  )
}
