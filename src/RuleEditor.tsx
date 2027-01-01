import { Plus, X } from 'lucide-react'
import type { Check, Rule } from '../shared/types'
import { opText } from '../shared/checks'

export type Editable = {
  signal: string
  op: Rule['op']
  value: string
  scope: Rule['scope']
  seconds: string
}
export const firstRule = (signal: string): Editable => ({
  signal,
  op: '>=',
  value: '1',
  scope: 'last',
  seconds: '0.5',
})
export const fromRules = (rules: Check): Editable[] =>
  rules.map((r) => ({ ...r, value: String(r.value), seconds: String(r.seconds || 0.5) }))
export function compileCheck(rules: Editable[]): Check {
  return rules.map((r, i) => {
    if (!r.value.trim() || !Number.isFinite(Number(r.value)) || Math.abs(Number(r.value)) > 1e12)
      throw Error(`Enter a numeric target in condition ${i + 1}.`)
    const seconds = r.scope === 'tail' ? Number(r.seconds) : 0
    if (r.scope === 'tail' && !(seconds > 0 && seconds <= 60))
      throw Error(`Set a duration between 0 and 60 seconds in condition ${i + 1}.`)
    return { ...r, value: Number(r.value), seconds }
  })
}

export function RuleEditor({
  channels,
  rules,
  update,
}: {
  channels: string[]
  rules: Editable[]
  update: (r: Editable[]) => void
}) {
  const change = (i: number, value: Partial<Editable>) =>
    update(rules.map((r, k) => (k === i ? { ...r, ...value } : r)))
  return (
    <section className="inline-rule">
      <h3>Define a success check</h3>
      <p className="fine-print">All conditions must pass. Use 1 for true and 0 for false.</p>
      {rules.map((rule, i) => {
        const label = (s: string) => (i ? s + ' ' + (i + 1) : s)
        return (
          <section className="clause" key={i}>
            <div className="expression">
              <select
                aria-label={label('Signal')}
                value={rule.signal}
                onChange={(e) => change(i, { signal: e.target.value })}
              >
                {channels.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <select
                aria-label={label('Operator')}
                value={rule.op}
                onChange={(e) => change(i, { op: e.target.value as Rule['op'] })}
              >
                {Object.entries(opText).map(([op, text]) => (
                  <option key={op} value={op}>
                    {text}
                  </option>
                ))}
              </select>
              <input
                aria-label={label('Goal value')}
                type="number"
                step="any"
                value={rule.value}
                onChange={(e) => change(i, { value: e.target.value })}
              />
              {rules.length > 1 && (
                <button
                  className="icon-btn"
                  aria-label={'Remove condition ' + (i + 1)}
                  onClick={() => update(rules.filter((_, j) => i !== j))}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="timing">
              <select
                aria-label={label('Timing')}
                value={rule.scope}
                onChange={(e) => change(i, { scope: e.target.value as Rule['scope'] })}
              >
                <option value="last">At the end</option>
                <option value="tail">Throughout the final…</option>
                <option value="always">Throughout the rollout</option>
                <option value="ever">At least once</option>
              </select>
              {rule.scope === 'tail' && (
                <>
                  <input
                    aria-label={label('Duration in seconds')}
                    type="number"
                    value={rule.seconds}
                    min=".001"
                    max="60"
                    step="any"
                    onChange={(e) => change(i, { seconds: e.target.value })}
                  />
                  <span>s</span>
                </>
              )}
            </div>
          </section>
        )
      })}
      {rules.length < 10 && (
        <button
          className="text-link"
          onClick={() =>
            update([
              ...rules,
              firstRule(channels.find((k) => rules.every((r) => r.signal !== k)) ?? channels[0]),
            ])
          }
        >
          <Plus size={14} />
          Add condition
        </button>
      )}
    </section>
  )
}
