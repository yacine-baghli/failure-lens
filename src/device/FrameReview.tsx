import { useState, useEffect } from 'react'
import { DeviceControl, ReceiptView, saved, useDevice } from './Device'
import { captured, validateCapture } from './saved'
import { frameJobs, vision } from './tasks'
import { base } from '../data'

export function FrameReview() {
  const [run, set] = useState(() => saved(...captured.slice(4)))
  const [all, records] = useState([run])
  const device = useDevice()
  useEffect(() => {
    const a = new AbortController()
    fetch(base('study/repetitions.json'), { signal: a.signal })
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data) || data.length !== 5) return
        data.forEach(validateCapture)
        records(data.map((r) => ({ ...saved(...r.receipts.slice(4)), created: r.created })))
      })
      .catch(() => {
        /* Retain the shipped response offline. */
      })
    return () => a.abort()
  }, [])
  const stored = run.origin === 'saved'
  return (
    <section className="frame-observation">
      <div>
        <div className="lab-kicker">
          <i />
          {stored ? 'Gemini Nano · saved' : 'Chrome · live result'}
        </div>
        <h2>Are the jaws open?</h2>
        <p>
          We gave the model one unmarked final frame at a time. It saw no grade, task or other frame.
          That makes the question narrower than judging placement. We developed it on this pair.
        </p>
        <p className="vary">
          With the same images in{' '}
          <a href={base('study/repetitions.json')} download>
            five saved runs
          </a>
          , Nano called A closed four times. It called B open only once.
        </p>
        {all.length === 5 && (
          <div className="repeat-runs" role="group" aria-label="Saved observations">
            <span>Saved run</span>
            {all.map((r, i) => (
              <button
                key={r.created}
                disabled={!!device.stage}
                aria-label={'View run ' + (i + 1)}
                aria-pressed={stored && run.created === r.created}
                onClick={() => {
                  device.clear()
                  set(r)
                }}
              >
                {i + 1}
              </button>
            ))}
          </div>
        )}
        <DeviceControl
          device={device}
          label="Rerun both frames"
          action={() =>
            device.run(frameJobs, (r) => {
              r.receipts.forEach((obs) => vision(obs.raw))
              set(r)
            })
          }
        />
        {!stored && (
          <button
            className="device-link"
            disabled={!!device.stage}
            onClick={() => {
              device.clear()
              set(saved(...captured.slice(4)))
            }}
          >
            See saved run
          </button>
        )}
        <ReceiptView title="Inspect the prompt and responses" attempt={run} />
      </div>
      <div className="frame-results" aria-live="polite">
        {run.receipts.map((r, i) => {
          const obs = vision(r.raw)
          return (
            <div key={i}>
              <img src={base(r.image!)} alt={'Unmarked final frame of ' + (i ? 'B' : 'A')} />
              <h3>
                <b className="arm-id">{i ? 'B' : 'A'}</b>
                {obs.jaws === 'not visible' ? 'Not visible' : obs.jaws === 'open' ? 'Open' : 'Closed'}
              </h3>
              <blockquote>“{obs.evidence}”</blockquote>
            </div>
          )
        })}
      </div>
    </section>
  )
}
