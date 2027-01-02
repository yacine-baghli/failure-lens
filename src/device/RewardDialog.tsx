import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, Download, TriangleAlert } from 'lucide-react'
import { Modal } from '../Modal'
import { base, download } from '../data'
import { DeviceControl, ReceiptView, saved, useDevice, type Attempt } from './Device'
import { captured, practice, provenance } from './saved'
import { describeSpec, limits, program, templates } from './tasks'
import { omissions } from './omissions'
import { regression, runChallenge, type StressSet } from '../../shared/challenge'
import { python, replay } from '../../shared/checks'
import type { Batch, Check as Rules } from '../../shared/types'
import type { Reward } from '../lab/model'

function examine([original, stress]: [Batch, StressSet], check: Rules) {
  const bundle = original.episodes.map((ep) => ({
    name: ep.name,
    samples: ep.samples,
    success: ep.success!,
    after: ep.success !== replay(ep.samples, check).success,
  }))
  return [...bundle, ...runChallenge(stress, 120, check, 0.8)]
}

function Regressions({ check }: { check: Rules }) {
  const [data, set] = useState<[Batch, StressSet]>()
  const [error, fail] = useState(false)
  useEffect(() => {
    const a = new AbortController()
    async function file(path: string) {
      const response = await fetch(base('examples/place/' + path + '.json'), { signal: a.signal })
      if (!response.ok) throw Error()
      return response.json()
    }
    Promise.all([file('batch'), file('challenges')]).then(set, () => {
      if (!a.signal.aborted) fail(true)
    })
    return () => a.abort()
  }, [])
  const trials = useMemo(() => (data ? examine(data, check) : []), [data, check])
  const failed = trials.filter((t) => t.after)
  if (error)
    return (
      <p className="form-error" role="alert">
        Offline. The extra test cases couldn’t load.
      </p>
    )
  if (!trials.length) return <p className="fine-print">Loading recorded trials…</p>
  return (
    <div className="check-replay">
      <details>
        <summary>
          <span className={failed.length ? 't-fail' : 't-pass'}>
            {failed.length ? <TriangleAlert size={15} /> : <Check size={16} />}
            {trials.length - failed.length} / {trials.length} match simulator labels
          </span>
        </summary>
        <p>
          Six original recordings and eight stress tests. The reference requires 500 ms at rest in every
          case. These are separate from the 48 test pairs.
        </p>
        {trials.map((t, i) => (
          <div className="replay-row" key={i}>
            <span>{t.name}</span>
            <b className={t.after ? 't-fail' : 't-pass'}>
              {t.after ? (t.success ? 'False failure' : 'False success') : 'Match'}
            </b>
          </div>
        ))}
        <button
          className="device-link"
          onClick={() => download('test_reward.py', regression(check, trials))}
        >
          <Download size={14} /> Python tests
        </button>
      </details>
      {!!failed.length && (
        <p role="status">
          Disagrees on {failed.map((t) => t.name.toLowerCase()).join(', ')}. You can still try this
          reward.
        </p>
      )}
    </div>
  )
}

function Readout({ raw }: { raw: string }) {
  const r = limits(raw)
  const bound = (n: number) => (n < 0 ? '—' : n + ' mm')
  return (
    <div className="reward-values">
      <div>
        <span>Let go</span>
        <b>{r.must_release ? 'Required' : 'Optional'}</b>
      </div>
      <div>
        <span>Offset per axis</span>
        <b>
          {r.max_horizontal_error_mm >= 0 ? '≤ ' : ''}
          {bound(r.max_horizontal_error_mm)}
        </b>
      </div>
      <div>
        <span>Bottom height</span>
        <b>
          {r.min_bottom_mm >= 0 && r.max_bottom_mm >= 0
            ? r.min_bottom_mm + '–' + bound(r.max_bottom_mm)
            : r.min_bottom_mm >= 0
              ? '≥ ' + bound(r.min_bottom_mm)
              : r.max_bottom_mm >= 0
                ? '≤ ' + bound(r.max_bottom_mm)
                : '—'}
        </b>
      </div>
      <div>
        <span>Speed</span>
        <b>{r.max_speed_mm_s >= 0 ? '≤ ' + bound(r.max_speed_mm_s) + '/s' : '—'}</b>
      </div>
      <div>
        <span>Hold until end</span>
        <b>{r.final_hold_ms > 0 ? r.final_hold_ms + ' ms' : 'Last sample'}</b>
      </div>
    </div>
  )
}

export function RewardDialog({
  reward,
  close,
  apply,
  edit,
}: {
  reward: Reward
  close: () => void
  apply: (reward: Reward) => void
  edit: (check: Rules) => void
}) {
  const last = reward.kind === 'program' ? reward.inference : undefined
  const [attempt, choose] = useState<Attempt>(
    last ? { ...last, receipts: [last.receipt] } : saved(captured[0]),
  )
  const [prompt, type] = useState(
    () =>
      last?.receipt.text.split('Task specification: ').slice(1).join('Task specification: ') ??
      templates[0],
  )
  const device = useDevice()
  const receipt = attempt.receipts[0]
  const matches = !!prompt.trim() && receipt.text === describeSpec(prompt).text
  const check = program(receipt.raw)
  const skipped = omissions(limits(receipt.raw))
  const fromFile = attempt.origin === 'saved'
  const trainingReward = (): Reward =>
    fromFile && receipt.text === captured[0].text
      ? { kind: 'placement' }
      : {
          kind: 'program',
          check,
          source:
            (fromFile ? 'Nano' : 'Chrome') +
            ' · ' +
            (check[0].seconds ? Math.round(1000 * check[0].seconds) + ' ms' : 'end'),
          inference: {
            receipt,
            origin: attempt.origin,
            created: attempt.created,
            model: fromFile ? provenance.model.name : 'Chrome Prompt API',
          },
        }
  const usePrompt = (i: number) => {
    device.clear()
    type(templates[i])
    choose(saved(captured[i]))
  }
  return (
    <Modal
      title="From task to reward"
      subtitle="Gemini Nano translated the placement instructions into limits. The physical test still requires 500 ms at rest."
      wide
      onClose={close}
    >
      <div className="rule-sheet">
        <div className="rule-input">
          <h3>Task specification</h3>
          <div className="device-tabs" role="group" aria-label="Saved Gemini Nano runs">
            {['100 ms', '500 ms', '800 ms'].map((item, j) => {
              const i = [1, 0, 2][j]
              return (
                <button
                  disabled={!!device.stage}
                  aria-pressed={matches && fromFile && prompt === templates[i]}
                  key={i}
                  onClick={() => usePrompt(i)}
                >
                  {item}
                </button>
              )
            })}
          </div>
          <textarea
            aria-label="Task specification"
            rows={7}
            readOnly={!device.available || !!device.stage}
            value={prompt}
            onChange={(e) => type(e.target.value)}
            maxLength={900}
            spellCheck={false}
          />
          <DeviceControl
            device={device}
            disabled={!prompt.trim()}
            action={() =>
              device.run([describeSpec(prompt)], (result) => {
                program(result.receipts[0].raw)
                choose(result)
              })
            }
          />
        </div>
        <div>
          <h3>
            {matches
              ? fromFile
                ? 'Gemini Nano · saved'
                : 'Chrome · live result'
              : 'Last result · input changed'}
          </h3>
          <Readout raw={receipt.raw} />
          {skipped.length > 0 && (
            <div role="status" className="omitted-conditions">
              <TriangleAlert size={15} />
              <p>
                This rule skips {new Intl.ListFormat('en').format(skipped)} from the lab task. Check
                your instructions or edit the conditions before training.
              </p>
            </div>
          )}
          <Regressions check={check} />
          <p className="reward-formula">
            All conditions earn 1 point. A partial match earns 0.15 × the fraction met.
          </p>
          <button className="device-link" onClick={() => download('reward.py', python(check))}>
            <Download size={14} /> Download reward.py
          </button>
        </div>
      </div>
      <ReceiptView title="Inspect the prompt and raw response" attempt={attempt}>
        {fromFile && (
          <p>
            The three instructions produced the specified limits in all{' '}
            <a href={base('study/repetitions.json')} download>
              five recorded runs
            </a>
            . These closely related examples test repeatability on one device.
          </p>
        )}
      </ReceiptView>
      <ReceiptView title="Why we rejected a second suggestion" attempt={saved(captured[3])}>
        <p>
          Gemini picked <b>{practice.variable}</b>. This timing controller has no camera input. In three
          of five runs, it suggested jaw delay, which we can test. We chose the 180 ms increase.
        </p>
      </ReceiptView>
      {!matches && (
        <p className="form-error">Run the new instruction or pick a saved run before training.</p>
      )}
      <div className="actions">
        <button className="secondary" disabled={!matches || !!device.stage} onClick={() => edit(check)}>
          Edit conditions
        </button>
        <button
          className="primary"
          disabled={!matches || !!device.stage}
          onClick={() => apply(trainingReward())}
        >
          Train B <ArrowRight size={16} />
        </button>
      </div>
    </Modal>
  )
}
