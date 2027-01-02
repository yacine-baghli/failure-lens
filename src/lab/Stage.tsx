import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { base } from '../data'
import { DURATION, FLOOR, SAMPLES, samplePose, type Trial } from './model'
import type { View } from './rig'
import { sideStage } from './side'

export const wide: View = { detail: false, azimuth: 0.32, elevation: 0.32 }
export const detail: View = { detail: true, azimuth: 0.24, elevation: 0.226 }
type Mode = 'loading' | '3d' | 'side'

// The first replay needs the renderer and the arm model. Start both downloads
// alongside the simulation and keep one immutable GLB for later replays.
let geometry: Promise<ArrayBuffer> | undefined
function loadGeometry() {
  return (geometry ??= fetch(base('cell.glb'))
    .then((r) => {
      if (!r.ok) throw Error('The arm geometry is unavailable.')
      return r.arrayBuffer()
    })
    .catch((error) => {
      geometry = undefined
      throw error
    }))
}
function stageResources() {
  return Promise.all([import('./rig'), loadGeometry()])
}
export function warmStage() {
  void stageResources().catch(() => {})
}

type Props = {
  trials: Trial[]
  time: number
  view?: View
  change?: (v: View) => void
  click?: () => void
  annotate?: boolean
  onMode?: (mode: Mode) => void
}
export function Stage({ trials, time, view = wide, change, click, annotate = false, onMode }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const stage = useRef<ReturnType<typeof sideStage> | null>(null)
  const [mode, setMode] = useState<Mode>('loading')
  const latest = useRef({ trials, time, view, annotate })
  const drag = useRef<{ x: number; y: number; id: number; view: View; dragged: boolean } | null>(null)
  const measure = useRef<Array<HTMLDivElement | null>>([])
  useEffect(() => {
    onMode?.(mode)
  }, [mode, onMode])
  function draw() {
    const { trials, time, view, annotate } = latest.current
    if (!stage.current || !trials.length || !pane.current?.clientWidth) return
    const ps = trials.map((t) => samplePose(t, time))
    const projections = stage.current.draw(ps, view)
    if (annotate)
      projections.forEach(({ edge, y, floor }, i) => {
        const marker = measure.current[i]
        if (!marker) return
        const x = Math.min(0.81, edge + (view.detail ? 0.109 : 0.072))
        marker.style.left = x * 100 + '%'
        marker.style.top = Math.min(y, floor) * 100 + '%'
        marker.style.height = Math.max(0.001, floor - y) * 100 + '%'
        marker.style.setProperty(
          '--tick',
          Math.max(1, ((x - edge) * pane.current!.clientWidth) / trials.length - 4) + 'px',
        )
      })
  }
  useLayoutEffect(() => {
    latest.current = { trials, time, view, annotate }
    draw()
  }, [trials, time, view, annotate])
  useEffect(() => {
    let stopped = false
    const parent = pane.current!
    const canvas = document.createElement('canvas')
    parent.replaceChildren(canvas)
    const resize = new ResizeObserver(() => draw())
    resize.observe(parent)
    function fallback() {
      if (stopped) return
      stage.current?.dispose()
      const side = document.createElement('canvas')
      parent.replaceChildren(side)
      stage.current = sideStage(side)
      draw()
      setMode('side')
    }
    canvas.addEventListener('webglcontextlost', fallback, { once: true })
    stageResources()
      .then(([{ createStage }, buffer]) => createStage(canvas, buffer))
      .then((scene) => {
        if (stopped || !canvas.isConnected) {
          scene.dispose()
          return
        }
        stage.current = scene
        draw()
        setMode('3d')
      })
      .catch(fallback)
    return () => {
      stopped = true
      resize.disconnect()
      canvas.removeEventListener('webglcontextlost', fallback)
      stage.current?.dispose()
      stage.current = null
      parent.replaceChildren()
    }
  }, [])
  return (
    <div
      className={'stage mode-' + mode + (change ? ' stage-draggable' : '')}
      ref={host}
      role="img"
      aria-label={
        trials.length === 2
          ? 'Synchronized views of the two simulated release policies'
          : 'Simulated robot arm and payload'
      }
      onPointerDown={(e) => {
        if (!change || !e.isPrimary || e.button !== 0) return
        drag.current = { x: e.clientX, y: e.clientY, view, id: e.pointerId, dragged: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const start = drag.current
        if (!start || !change || start.id !== e.pointerId) return
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y
        if (!start.dragged && Math.hypot(dx, dy) < 5) return
        start.dragged = true
        if (mode === '3d')
          change({
            ...view,
            azimuth: Math.max(-1.13, Math.min(1.16, start.view.azimuth - dx * 0.006)),
            elevation: Math.max(0.1, Math.min(1.42, start.view.elevation + dy * 0.005)),
          })
      }}
      onPointerUp={(e) => {
        const start = drag.current
        if (!start || e.pointerId !== start.id) return
        drag.current = null
        if (!start.dragged) click?.()
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <div ref={pane} className="stage-pixels" />
      {mode === 'side' && <span className="side-note">Side projection</span>}
      {annotate &&
        trials.map((t, i) => {
          const row = t.samples[Math.min(t.samples.length - 1, Math.round(time * SAMPLES))]
          const mm = Math.max(0, Math.round((row.height_m! - FLOOR) * 1000))
          const stable = Math.max(0, Math.round((time - (DURATION - t.restedFor)) * 1000))
          const above = mm >= 3 || (mm > 0 && row.held === 1)
          const show = time >= 0.7 && mode !== 'loading'
          return (
            <div className="stage-side" aria-hidden key={i}>
              <div
                ref={(e) => {
                  measure.current[i] = e
                }}
                className={'dimension ' + (above ? 'above' : stable >= 500 ? 'pass' : 'resting')}
                style={{ opacity: show ? 1 : 0 }}
              >
                <span>{above ? mm + ' mm' : stable > 0 ? stable + ' ms' : 'Contact'}</span>
              </div>
            </div>
          )
        })}
    </div>
  )
}
