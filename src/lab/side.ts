/** Orthographic view for devices without WebGL 2. Same MuJoCo poses and dimensions. */
import { FLOOR, SIDE, X, type Pose } from './model'
import type { Projection, View } from './rig'

export function sideStage(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!
  type Pt = [number, number]
  function draw(poses: Pose[], view: View) {
    const dpr = Math.min(window.devicePixelRatio, 2)
    const w = canvas.clientWidth / poses.length,
      h = canvas.clientHeight
    canvas.width = Math.round(canvas.clientWidth * dpr)
    canvas.height = Math.round(h * dpr)
    c.scale(dpr, dpr)
    const detail = view.detail
    const k = detail ? Math.min(w / 0.46, h / 0.38) : Math.min(w / 0.97, h / 0.7)
    const cx = detail ? poses[0].tcp[0] * 0.8 + 0.02 : -0.04
    const mid = detail ? 0.137 : 0.247
    const tx = (x: number) => w / 2 + (x - cx) * k,
      ty = (z: number) => h / 2 + (mid - z) * k
    function rect(x: number, y: number, b: number, d: number, color: string, r = 0, stroke = '') {
      c.fillStyle = color
      c.beginPath()
      c.roundRect(tx(x - b / 2), ty(y + d / 2), b * k, d * k, r * k)
      c.fill()
      if (stroke) {
        c.lineWidth = 1
        c.strokeStyle = stroke
        c.stroke()
      }
    }
    function circle([x, y]: Pt, r: number, color: string) {
      c.fillStyle = color
      c.beginPath()
      c.arc(tx(x), ty(y), r * k, 0, Math.PI * 2)
      c.fill()
    }
    function line([x, y]: Pt, [u, v]: Pt, b: number, color: string) {
      c.lineWidth = b * k
      c.lineCap = 'round'
      c.strokeStyle = color
      c.beginPath()
      c.moveTo(tx(x), ty(y))
      c.lineTo(tx(u), ty(v))
      c.stroke()
    }
    return poses.map((p, i): Projection => {
      c.save()
      c.translate(i * w, 0)
      c.beginPath()
      c.rect(0, 0, w, h)
      c.clip()
      c.fillStyle = '#e1e2df'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#c1c5c5'
      c.fillRect(0, ty(0), w, h)
      for (let j = -30; j < 30; j++) rect(j * 0.02, -0.012, 0.00094, j % 5 ? 0.008 : 0.016, '#838b8c')
      const [x, , z] = p.tcp,
        [a, , b] = p.target
      const base: Pt = [-0.318, 0.166],
        end: Pt = [x, z + 0.187]
      const dx = x - base[0],
        dz = end[1] - base[1],
        d = Math.hypot(dx, dz)
      const along = (0.31 ** 2 - 0.326 ** 2 + d * d) / (2 * d),
        rise = Math.sqrt(0.31 ** 2 - along ** 2)
      const elbow: Pt = [base[0] + (dx * along - dz * rise) / d, base[1] + (dz * along + dx * rise) / d]
      const ink = '#22282d',
        steel = '#939da5',
        white = '#f9fbfb'
      rect(base[0], 0.095, 0.158, 0.17, white, 0.023, steel)
      rect(base[0], 0.023, 0.233, 0.046, ink, 0.013)
      for (const joint of [base, end]) {
        line(joint, elbow, 0.113, steel)
        line(joint, elbow, 0.104, white)
      }
      for (const joint of [base, elbow, end]) {
        for (const [r, color] of [
          [0.067, white],
          [0.06, ink],
          [0.043, steel],
          [0.039, ink],
        ] as const)
          circle(joint, r, color)
        rect(joint[0], joint[1], 0.021, 0.004, '#36c6ff')
      }
      rect(x, z + 0.09, 0.165, 0.064, ink, 0.008)
      rect(x, z + 0.061, 0.167, 0.008, steel, 0.001)
      rect(x, z + 0.088, 0.034, 0.005, '#36c6ff')
      for (const s of [-1, 1]) {
        const jaw = x + s * (p.opening / 2 + 0.011)
        rect(jaw, z + 0.014, 0.022, 0.086, ink, 0.002)
        rect(jaw, z + 0.046, 0.027, 0.017, steel, 0.001)
        rect(jaw, z - 0.012, 0.009, 0.006, '#ff812c')
      }
      rect(X, FLOOR / 2, 0.221, FLOOR, '#1145b2')
      for (const s of [-1, 1]) rect(X + s * 0.106, 0.022, 0.01, 0.044, '#164eca', 0.003)
      rect(a, b, SIDE, SIDE, '#ff5c0a', 0.006, '#c64a0d')
      rect(X, 0.02, 0.222, 0.04, '#1b5ddf48', 0.003)
      c.restore()
      return { x: tx(a) / w, y: ty(b - SIDE / 2) / h, edge: tx(a + SIDE / 2) / w, floor: ty(FLOOR) / h }
    })
  }
  return { draw, dispose() {} }
}
