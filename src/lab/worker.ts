import load from '@mujoco/mujoco'
import wasm from '@mujoco/mujoco/mujoco.wasm?url'
import { createCell, run } from './simulator'
import type { Request, Update } from './model'

function send(update: Update) {
  self.postMessage(update)
}
const cell = load({
  locateFile: (file: string) =>
    file.endsWith('.wasm') ? new URL(wasm, self.location.href).href : file,
}).then(createCell)

self.onmessage = async (event: MessageEvent<Request>) => {
  try {
    const experiment = run(await cell, event.data, (done, total) =>
      send({ kind: 'progress', done, total }),
    )
    send({ kind: 'complete', experiment })
  } catch {
    send({
      kind: 'error',
      message:
        'The physics engine could not start. Check the connection or enable WebAssembly to run a new experiment.',
    })
  }
}
