import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, LoaderCircle, RotateCw } from 'lucide-react'
import { base } from '../data'
import { availability, requestDevice } from './client'
import { provenance } from './saved'
import type { Job, Receipt } from './tasks'

export type Attempt = { receipts: Receipt[]; origin: 'saved' | 'live'; created: string }
export const saved = (...receipts: Receipt[]): Attempt => ({
  origin: 'saved',
  created: provenance.created,
  receipts,
})

export function useDevice() {
  const [state, ready] = useState<Availability>()
  const [stage, progress] = useState('')
  const [error, fail] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    let here = true
    void availability().then((s) => {
      if (here) ready(s)
    })
    return () => {
      here = false
      active.current?.abort()
      active.current = null
    }
  }, [])
  const cancel = () => {
    active.current?.abort()
    active.current = null
    progress('')
    void availability().then(ready)
  }
  const run = async (
    jobs: Job[],
    accept: (r: Attempt) => void,
    images?: Parameters<typeof requestDevice>[4],
  ) => {
    if (active.current || !state || state === 'unavailable') return
    fail('')
    const a = new AbortController()
    active.current = a
    progress('Preparing on-device model…')
    try {
      const receipts = await requestDevice(
        jobs,
        base(''),
        (s) => {
          if (!a.signal.aborted) progress(s)
        },
        a.signal,
        images,
      )
      if (!a.signal.aborted) accept({ receipts, origin: 'live', created: new Date().toISOString() })
    } catch (e) {
      if (!a.signal.aborted) fail(e instanceof Error ? e.message : 'Chrome could not run this prompt.')
    } finally {
      if (active.current === a) {
        active.current = null
        progress('')
        void availability().then(ready)
      }
    }
  }
  return {
    state,
    stage,
    error,
    run,
    cancel,
    clear: () => fail(''),
    available: !!state && state !== 'unavailable',
  }
}

export function DeviceControl({
  device,
  action,
  disabled = false,
  label = 'Run on this device',
}: {
  device: ReturnType<typeof useDevice>
  action: () => void
  disabled?: boolean
  label?: string
}) {
  const { state, stage, error, cancel } = device
  const download = state === 'downloadable' || state === 'downloading'
  return (
    <div className="device-control">
      {!state ? (
        <p>Checking for a local model…</p>
      ) : state === 'unavailable' ? (
        <p>
          To run a new prompt, use{' '}
          <a
            href="https://developer.chrome.com/docs/ai/get-started#hardware"
            target="_blank"
            rel="noreferrer"
          >
            a supported Chrome desktop <ArrowUpRight size={12} />
          </a>
          .
        </p>
      ) : stage ? (
        <div className="device-wait" role="status">
          <LoaderCircle className="spin" size={14} />
          {stage}
          <button onClick={cancel}>Cancel</button>
        </div>
      ) : (
        <>
          <button type="button" className="secondary" disabled={disabled} onClick={action}>
            <RotateCw size={14} />
            {download ? 'Download model & run' : label}
          </button>
          <p>
            {download
              ? 'Chrome may download several GB. Prompts stay on this device.'
              : 'Uses Chrome’s local model. Results can vary.'}
          </p>
        </>
      )}
      {error && <p role="alert">This run failed. {error} Previous results are unchanged.</p>}
    </div>
  )
}

export function ReceiptView({
  attempt,
  title,
  children,
}: {
  attempt: Attempt
  title: string
  children?: React.ReactNode
}) {
  return (
    <details className="receipt">
      <summary>{title}</summary>
      <div className="receipt-body">
        <p>
          {attempt.origin === 'saved'
            ? `Gemini Nano · ${provenance.model.name} ${provenance.model.version} · Chrome ${provenance.browser}`
            : 'On this device · Model selected by Chrome'}
          <br />
          Chrome Prompt API · {attempt.created.replace('T', ' ').slice(0, 19)} UTC
        </p>
        {attempt.receipts.map(({ text, raw, elapsedMs, image }, i) => (
          <div key={i} className="receipt-entry">
            {(image?.startsWith('field/') || image?.startsWith('repair/')) && (
              <img loading="lazy" src={base(image)} alt={'Input to prompt ' + (i + 1)} />
            )}
            {(!i || attempt.receipts[i - 1].text !== text) && <p>{text}</p>}
            <h4>Raw response · {(elapsedMs / 1000).toFixed(2)} s</h4>
            <pre tabIndex={0}>{raw}</pre>
          </div>
        ))}
        <details>
          <summary>Response schema</summary>
          <pre>{JSON.stringify(attempt.receipts[0].schema, null, 2)}</pre>
        </details>
        {children}
      </div>
    </details>
  )
}
