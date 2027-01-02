import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { statistics, type EvalRow } from '../../shared/stats'
import { base, repository } from '../data'
import { type Attempt } from './Device'
import { asVote, readView } from './observe'
import type { Receipt } from './tasks'
import { ModelVotes, RunViews } from './VisualReading'

type Run = { index: number; task: string; receipts: Receipt[]; created: string; frames: string[] }
type Group = 'All 24' | 'Errors' | 'Review' | 'Matches'
const groups: Group[] = ['All 24', 'Errors', 'Review', 'Matches']
type Row = ReturnType<typeof statistics>['rows'][number]
const result = (r: Row) => (r.correct === null ? 'Review' : r.correct ? 'Matches' : 'Errors')
const img = (id: number, i: number) => `study/${id}-${i}.webp`
const dataset =
  'https://huggingface.co/datasets/teetone/RoboReward/blob/469b9af76e8539e8d2ac553b081307738fd92ca5/test/'

function Example({ row, run, working }: { row: Row; run: Run; working: (b: boolean) => void }) {
  const [latest, save] = useState<Attempt>()
  const [focus, set] = useState(3)
  const sources = useMemo(() => run.frames.map((_, i) => img(row.index, i)), [run, row.index])
  const saved: Attempt = { origin: 'saved', receipts: run.receipts, created: run.created }
  return (
    <div className="case-study">
      <div>
        <div className="case-clock">
          <b>
            #{row.index} · {row.duration.toFixed(1)} s
          </b>
          <a href={dataset + row.file} target="_blank" rel="noreferrer">
            Original clip <ArrowUpRight size={13} />
          </a>
        </div>
        <figure>
          <img
            className="review-image"
            src={base(sources[focus])}
            alt={['Early', 'Halfway', 'Late', 'Final'][focus] + ' frame · ' + row.task}
          />
          <figcaption>
            {['5%', '50%', '85%', 'End'].map((name, i) => (
              <button key={name} aria-pressed={focus === i} onClick={() => set(i)}>
                <img src={base(sources[i])} alt="" />
                <span>{name}</span>
              </button>
            ))}
          </figcaption>
        </figure>
      </div>
      <div>
        <h2>{row.task}</h2>
        <div className="known-outcome">
          <span>Human-verified · {row.grade}/5</span>
          <strong>{row.actual ? 'Complete' : row.grade === 4 ? 'Near miss' : 'Incomplete'}</strong>
        </div>
        <ModelVotes attempt={latest ?? saved} />
        {latest && (
          <p className="fine-print">
            This run is separate from the recorded scores.{' '}
            <button className="device-link" onClick={() => save(undefined)}>
              Restore saved run
            </button>
          </p>
        )}
        <RunViews
          frames={sources}
          task={row.task}
          done={save}
          working={working}
          runLabel="Rerun on this device"
        />
      </div>
    </div>
  )
}

export function Study({ labels }: { labels: EvalRow[] }) {
  const [runs, load] = useState<Run[]>()
  const [error, fail] = useState(false)
  const [filter, choose] = useState<Group>('Errors')
  const [cursor, select] = useState(0)
  const [busy, working] = useState(false)
  useEffect(() => {
    const a = new AbortController()
    fetch(base('study/observations.json'), { signal: a.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const data: Run[] = await r.json()
        if (data.length !== labels.length) throw Error()
        for (const [i, item] of data.entries()) {
          if (
            item.index !== labels[i].index ||
            item.task !== labels[i].task ||
            item.receipts.length !== 2 ||
            item.frames.length !== 4
          )
            throw Error()
          item.receipts.forEach(readView)
        }
        load(data)
      })
      .catch(() => {
        if (!a.signal.aborted) fail(true)
      })
    return () => a.abort()
  }, [labels])
  const scores = useMemo(
    () =>
      runs
        ? statistics(
            labels.map((label, i) => {
              const [primary, secondary] = runs[i].receipts.map((r) => asVote(readView(r).verdict))
              return { ...label, primary, secondary }
            }),
          )
        : null,
    [runs, labels],
  )
  if (!runs || !scores)
    return (
      <p className="eval-note">
        {error ? (
          <a href={repository + '/blob/main/eval/device.md'}>Open the on-device evaluation protocol</a>
        ) : (
          'Loading saved model responses…'
        )}
      </p>
    )
  const set = scores.rows.filter((r) => filter === 'All 24' || result(r) === filter)
  const current = set[cursor]
  const run = runs.find((r) => r.index === current.index)!
  const f = scores.falseFailures
  return (
    <section className="human-cases">
      <h2>Gemini Nano on 24 real robot attempts</h2>
      <p>
        The model saw the task and either the final frame or four frames in order. Both views agreed on{' '}
        <b>
          {scores.decided} of {scores.n}
        </b>{' '}
        attempts. Of those, <b>{scores.correct} matched</b> the human label. The other {f} were
        successful attempts that the model rejected.
      </p>
      <div className="case-toolbar">
        <div className="filters" role="group" aria-label="On-device decisions">
          {groups.map((k) => (
            <button
              key={k}
              disabled={busy}
              aria-pressed={filter === k}
              onClick={() => {
                choose(k)
                select(0)
              }}
            >
              {k}
              {k !== 'All 24' ? ' ' + scores.rows.filter((r) => result(r) === k).length : ''}
            </button>
          ))}
        </div>
        <div className="case-pager">
          <button
            disabled={busy}
            onClick={() => select((cursor + set.length - 1) % set.length)}
            aria-label="Previous study clip"
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            {cursor + 1} / {set.length}
          </span>
          <button
            disabled={busy}
            onClick={() => select((cursor + 1) % set.length)}
            aria-label="Next study clip"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="case-strip" role="group" aria-label="Choose a study clip">
        {set.map((r, i) => (
          <button
            key={r.index}
            disabled={busy}
            aria-pressed={cursor === i}
            onClick={() => select(i)}
            aria-label={'Case ' + r.index + ' · ' + r.task}
            title={r.task}
          >
            <img src={base(img(r.index, 3))} alt="" />
          </button>
        ))}
      </div>
      <Example key={current.index} row={current} run={run} working={working} />
      <div className="study-note">
        <h2>What the scores leave out</h2>
        <p>
          Only one of the twelve successful attempts got a pass from both views. Six were rejected and
          five went to review. The two views caught all six near misses, but the model tended to say
          “incomplete.” We use its observations to guide a human review.
        </p>
        <p>
          Agreement among decided cases was 62.5% with a 95% Wilson interval of 38.6–81.5%. This small
          sample is balanced by design. We used clip 1725 separately while developing the field test.
          The scores here use the same general prompt for all clips.
        </p>
        <p>
          Frames sampled from Lee et al.,{' '}
          <a href="https://huggingface.co/datasets/teetone/RoboReward">RoboReward</a> ·{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Grades 1–4 count as
          incomplete.
        </p>
        <div className="text-links">
          <a href={base('study/observations.json')} download>
            <Download size={15} /> All responses
          </a>
          <a href={repository + '/blob/main/eval/device.md'} target="_blank" rel="noreferrer">
            Protocol <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    </section>
  )
}
