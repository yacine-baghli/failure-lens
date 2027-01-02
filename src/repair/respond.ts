import { START_DELAY, type Trial } from '../lab/model'
import type { createCell } from '../lab/simulator'
import { makeBoard, type Board } from './logic'
import { repairSuite } from './export'
import { compareMotion, type LowerRun } from './lower'

type Cell = ReturnType<typeof createCell>
export type RepairMessage =
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'ready'; board: Board }
  | { kind: 'lowered'; run: LowerRun }
  | { kind: 'error'; message: string }
  | { kind: 'detail'; trial: Trial; row: number }
  | { kind: 'suite'; source: string; code: number }
  | { kind: 'export-error' }
export type RepairRequest = 'repair' | { row: number } | { suite: number } | { lower: number }
let board: Board | undefined
const send = (value: RepairMessage) => self.postMessage(value)
export function serveRepair(cell: Cell, data: RepairRequest) {
  if (data === 'repair') {
    board = makeBoard(cell, (done, total) => send({ kind: 'progress', done, total }))
    send({ kind: 'ready', board })
  } else if ('lower' in data) {
    if (!board) throw Error('No trials available.')
    send({ kind: 'lowered', run: compareMotion(cell, board, data.lower) })
  } else if ('suite' in data) {
    try {
      if (!board) throw Error('No trials available.')
      send({ kind: 'suite', code: data.suite, source: repairSuite(cell, board, data.suite) })
    } catch {
      send({ kind: 'export-error' })
    }
  } else {
    const r = board?.rows[data.row]
    if (!r) throw Error('No trial selected')
    const trial = cell.simulate(r.command, START_DELAY, r.seed, true, r.shortfall / 1000)
    send({ kind: 'detail', trial, row: data.row })
  }
}
