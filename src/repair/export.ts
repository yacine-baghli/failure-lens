import { guardedPython } from '../lab/bridge'
import { START_DELAY, SAMPLES, DWELL } from '../lab/model'
import type { createCell } from '../lab/simulator'
import { checksFor, decode, grid, shortfall, type Board } from './logic'

/** The labels come from the physical referee. Include only the samples needed
 * to rerun the selected policy. The exported source contains fixed Python and
 * numeric fixtures, never text from a model or user. */
export function repairSuite(cell: ReturnType<typeof createCell>, board: Board, code: number) {
  const check = checksFor(decode(code))
  const tail = check.some((c) => c.scope === 'tail') ? DWELL * SAMPLES + 1 : 1
  const names = ['t', 'xy_distance_to_tray_m', ...new Set(check.map((r) => r.signal))]
  if (board.rows.length !== grid * 2) throw Error('Missing trials.')
  const fixtures = board.rows.map((r) => {
    const t = cell.simulate(r.command, START_DELAY, r.seed, false, r.shortfall / 1000)
    if (t.result !== r.physical) throw Error('The physical replay did not match the original.')
    const log = t.samples.slice(-tail).map((s) => names.map((k) => s[k]))
    return JSON.stringify([r.shortfall, r.seed, r.command, Number(t.result === 'placed'), log])
  })
  return (
    guardedPython(check) +
    `
# Failure Lens, reward plan ${code}. Run with python3 check_trials.py
# MuJoCo at 240 Hz supplies contact, footprint and speed labels. The reward
# sees 120 Hz telemetry. A null open command means the jaws stay closed.
# Each row is [reach shortfall in mm, seed, open command in ms, label, samples].
# Preserve the final ${tail} reading(s) needed by this rule. Re-export for other sensors.
def test_reward():
    import json
    columns = ${JSON.stringify(names)}
    cases = json.loads('''[
${fixtures.join(',\n')}
]''')
    totals = {0: 0, ${shortfall}: 0}
    matched = dict.fromkeys(totals, 0)
    misses = []
    kept = paid_failures = placements = 0
    for distance, seed, command, label, log in cases:
        rows = [dict(zip(columns, readings)) for readings in log]
        totals[distance] += 1
        paid = success(rows)
        placements += label
        kept += int(paid and label)
        paid_failures += int(paid and not label)
        if paid == bool(label):
            matched[distance] += 1
        else:
            misses.append((distance, seed, command))
    for distance, total in totals.items():
        name = f"{distance} mm short" if distance else "Centered"
        print(f"{name:<21}{matched[distance]:>3}/{total} labels matched")
    print(f"Paid failures        {paid_failures:>3}/{len(cases)-placements}")
    print(f"Placements kept      {kept:>3}/{placements}")
    print(f"{len(cases)-len(misses)}/{len(cases)} matched")
    if misses:
        raise AssertionError(f"First mismatches (shortfall, seed, command): {misses[:5]}")


if __name__ == "__main__":
    test_reward()
`
  )
}
