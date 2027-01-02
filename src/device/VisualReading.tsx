import { useEffect, useState } from 'react'
import { base } from '../data'
import { decision, moments, readView, views, viewJob, type Pair } from './observe'
import { DeviceControl, ReceiptView, useDevice, type Attempt } from './Device'

export function titleFor(v: Pair[0]['verdict']) {
  return v === 'complete' ? 'Complete' : v === 'incomplete' ? 'Incomplete' : 'Review'
}
export function ModelVotes({ attempt }: { attempt: Attempt }) {
  const observed = attempt.receipts.map(readView) as Pair
  const verdict = decision(observed)
  return (
    <div className="model-votes" aria-live="polite">
      <div className="vote-line">
        <b>{attempt.origin === 'saved' ? 'Gemini Nano · saved' : 'Chrome · live'}</b>
        <strong>{titleFor(verdict)}</strong>
      </div>
      {observed.map(({ evidence, verdict }, i) => (
        <div className="model-read" key={i}>
          <h4>
            {i ? 'Four frames' : 'Final frame'} · {verdict}
          </h4>
          <blockquote>“{evidence}”</blockquote>
          <ReceiptView
            title="See prompt and response"
            attempt={{ ...attempt, receipts: [attempt.receipts[i]] }}
          />
        </div>
      ))}
      <p className="votes-note">
        Both views use the same model. If either is uncertain or they disagree, the result goes to
        review.
      </p>
    </div>
  )
}

export function Filmstrip({
  frames,
  select,
}: {
  frames: Blob[] | string[]
  select?: (i: number) => void
}) {
  const [images, set] = useState<string[]>([])
  useEffect(() => {
    const urls = frames.map((f) => (typeof f === 'string' ? base(f) : URL.createObjectURL(f)))
    set(urls)
    return () =>
      urls.forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      })
  }, [frames])
  return (
    <div className="camera-strip">
      {images.map((src, i) => {
        const label = i === 3 ? 'End' : moments[i] * 100 + '%'
        const picture = (
          <>
            <img src={src} alt={label + ' of the original video'} />
            <span>{label}</span>
          </>
        )
        return select ? (
          <button aria-label={'Seek to ' + label} onClick={() => select(i)} key={i}>
            {picture}
          </button>
        ) : (
          <div key={i}>{picture}</div>
        )
      })}
    </div>
  )
}

export function RunViews({
  task,
  frames,
  done,
  working,
  runLabel,
}: {
  task: string
  frames: Blob[] | string[]
  done: (r: Attempt) => void
  working?: (state: boolean) => void
  runLabel?: string
}) {
  const device = useDevice()
  useEffect(() => {
    working?.(!!device.stage)
  }, [!!device.stage, working])
  return (
    <DeviceControl
      device={device}
      disabled={!task.trim() || !frames.length}
      label={runLabel ?? 'Check both views'}
      action={() => {
        const inputs = Promise.all(
          frames.map(async (f) => {
            if (typeof f !== 'string') return f
            const r = await fetch(base(f))
            if (!r.ok) throw Error('Unable to load review frames.')
            return r.blob()
          }),
        )
        void inputs.catch(() => {})
        void device.run(
          views.map((v) => viewJob(task, v)),
          (r) => {
            r.receipts.forEach(readView)
            done(r)
          },
          async (i) => {
            const prepared = await inputs
            return i ? prepared : [prepared[3]]
          },
        )
      }}
    />
  )
}
