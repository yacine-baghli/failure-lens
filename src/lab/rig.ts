import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  Object3D,
  Matrix4,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
  PlaneGeometry,
  MeshBasicMaterial,
  PCFShadowMap,
  SRGBColorSpace,
  NeutralToneMapping,
  CanvasTexture,
  Fog,
  DataTexture,
  EquirectangularReflectionMapping,
  FloatType,
  RGBAFormat,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { type Point3, type Pose, X, Y, SIDE, FLOOR } from './model'

export type View = { detail: boolean; azimuth: number; elevation: number }
export type Projection = { x: number; y: number; floor: number; edge: number }

const V = (x: number, y: number, z: number) => new Vector3(x, z, -y)
const up = V(0, 0, 1),
  base = V(-0.318, 0.134, 0.166)
const toDegrees = 180 / Math.PI

function poseArm(scene: Object3D) {
  const get = (key: string) => {
    const part = scene.getObjectByName(key)
    if (!part) throw Error('Invalid rig')
    return part
  }
  const [twist, link1, elbow, link2, wrist, hand, left, right, cube] = [
    'Yaw',
    'UpperLink',
    'Elbow',
    'LowerLink',
    'Wrist',
    'Gripper',
    'LeftJaw',
    'RightJaw',
    'Payload',
  ].map(get)
  const basis = new Matrix4()
  function orient(ob: Object3D, loc: Vector3, axis: Vector3, normal: Vector3) {
    ob.position.copy(loc)
    ob.quaternion.setFromRotationMatrix(
      basis.makeBasis(axis.clone().cross(normal), normal, axis.clone().negate()),
    )
  }
  return ({ tcp, opening, target, q }: Pose) => {
    hand.position.copy(V(...tcp))
    left.position.copy(hand.position)
    left.position.x -= opening / 2
    right.position.copy(hand.position)
    right.position.x += opening / 2
    cube.position.copy(V(...target))
    cube.quaternion.set(q[1], q[3], -q[2], q[0])
    // The same two-link inverse kinematics as scripts/scene.py, in glTF Y-up coordinates.
    const end = hand.position.clone().addScaledVector(up, 0.187)
    const reach = end.clone().sub(base)
    const d = reach.length(),
      u = 0.31,
      v = 0.326
    const axis = up.clone().cross(reach).normalize()
    const along = (u * u - v * v + d * d) / (2 * d)
    reach.normalize()
    const mid = base
      .clone()
      .addScaledVector(reach, along)
      .addScaledVector(reach.clone().cross(axis), Math.sqrt(Math.max(0, u * u - along * along)))
    orient(twist, base, axis, up)
    orient(link1, base, axis, mid.clone().sub(base).normalize())
    orient(elbow, mid, axis, up)
    orient(link2, mid, axis, end.clone().sub(mid).normalize())
    orient(wrist, end, axis, up)
  }
}

// Original softboxes, reflected in the metal. Equirectangular linear HDR, no remote fetches.
function softboxes() {
  const w = 256,
    h = 128
  const pixels = new Float32Array(w * h * 4)
  for (let j = 0; j < h; j++) {
    const lat = ((j + 0.5) / h - 0.5) * Math.PI
    for (let i = 0; i < w; i++) {
      const angle = ((2 * (i + 0.5)) / w - 1) * Math.PI
      const x = Math.cos(lat) * Math.cos(angle),
        y = Math.sin(lat),
        z = Math.cos(lat) * Math.sin(angle)
      const base = y < -0.45 ? 0.68 : 0.17 + 0.1 * y
      const bright =
        y > 0.76 && Math.abs(x) < 0.6
          ? 1.5
          : x < -0.55 && y > 0.25 && Math.abs(z) < 0.48
            ? 4.8
            : z < -0.72 && y > 0.2 && y < 0.6
              ? 5.8
              : x > 0.65 && z > -0.55 && z < 0.38 && y > 0.05
                ? 2.5
                : 0
      const value = base + bright
      pixels.set([value * 0.96, value, value * 1.06, 1], (j * w + i) * 4)
    }
  }
  const environment = new DataTexture(pixels, w, h, RGBAFormat, FloatType)
  environment.mapping = EquirectangularReflectionMapping
  environment.needsUpdate = true
  return environment
}

function contact(
  scene: Scene,
  side: number,
  round: boolean,
  point: Point3,
  opacity: number,
  blur: number,
) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 192
  const ctx = canvas.getContext('2d')!
  const draw = () => {
    ctx.fillStyle = '#17202c'
    ctx.beginPath()
    ctx.roundRect(48, 48, 96, 96, round ? 48 : 9)
    ctx.fill()
  }
  ctx.filter = 'blur(' + blur + 'px)'
  draw()
  const texture = new CanvasTexture(canvas)
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  })
  const patch = new Mesh(new PlaneGeometry(side * 2, side * 2), material)
  patch.rotation.x = -Math.PI / 2
  patch.position.copy(V(...point))
  patch.renderOrder = 1
  scene.add(patch)
  return patch
}

function lighting(scene: Scene) {
  scene.background = new Color('#c8cac8')
  scene.fog = new Fog('#c8cac8', 2.38, 3.8)
  const fill = new HemisphereLight(0xfffbf5, 0xe0d8ce, 0.64)
  const key = new DirectionalLight(0xfff7ed, 1.65)
  key.position.copy(V(-0.73, -1.46, 2.1))
  key.castShadow = true
  Object.assign(key.shadow.camera, {
    near: 0.9,
    far: 4,
    left: -0.78,
    right: 0.74,
    top: 0.83,
    bottom: -0.55,
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.00017
  key.shadow.normalBias = 0.0007
  key.shadow.radius = 11.5
  const rim = new DirectionalLight(0xdcefff, 1.02)
  rim.position.copy(V(0.75, 0.92, 0.58))
  scene.add(key, rim, fill)
  scene.environment = softboxes()
  scene.environmentIntensity = 0.5
  contact(scene, 0.256, true, [-0.318, 0.134, 0.00024], 0.46, 8)
  contact(scene, 0.301, true, [-0.318, 0.134, 0.00026], 0.18, 21)
  contact(scene, 0.216, false, [X, Y, 0.00024], 0.44, 6)
  contact(scene, 0.245, false, [X, Y, 0.00027], 0.13, 15)
  const sh = contact(scene, SIDE * 1.05, false, [X, Y, FLOOR + 0.0004], 0.56, 10)
  return (p: Pose) => {
    const [x, y, z] = p.target
    const over = Math.max(Math.abs(x - X), Math.abs(y - Y)) <= 0.1
    const floor = over ? FLOOR : 0.00015
    const gap = Math.max(0, z - SIDE / 2 - floor)
    sh.position.copy(V(x, y, floor + 0.0004))
    sh.scale.setScalar(1 + gap * 6.5)
    sh.material.opacity = 0.58 / (1 + gap * 60)
  }
}

export async function createStage(canvas: HTMLCanvasElement, geometry: ArrayBuffer) {
  const context = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  if (!context) throw Error('WebGL unavailable')
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(geometry, '')
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: false })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 0.82
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  scene.add(gltf.scene)
  for (const part of gltf.scene.children) {
    part.traverse((o) => {
      if (o instanceof Mesh) {
        o.castShadow = part.name !== 'Bench'
        o.receiveShadow = true
        if (o.material.name === 'M_Ceramic') o.material.color.setHex(0xb1b4b6)
        if (o.material.name === 'M_Ultramarine') {
          o.material.color.setHex(0x1656d4)
          o.material.roughness = 0.52
        }
      }
    })
  }
  const pose = poseArm(gltf.scene)
  const shadow = lighting(scene)
  const camera = new PerspectiveCamera(25, 1, 0.012, 10)
  function draw(poses: Pose[], view: View): Projection[] {
    const dpr = Math.min(2, window.devicePixelRatio, 2304 / canvas.clientWidth)
    const W = Math.max(2, 2 * Math.round((canvas.clientWidth * dpr) / 2)),
      H = Math.max(2, Math.round(canvas.clientHeight * dpr))
    if (W !== canvas.width || H !== canvas.height) renderer.setSize(W, H, false)
    const width = W / poses.length
    const aspect = width / H
    const detail = view.detail
    const distance = detail ? 1.18 : 2.08
    const height = detail ? Math.max(0.395, 0.49 / aspect) : Math.max(0.735, 1.045 / aspect)
    camera.aspect = aspect
    camera.fov = 2 * Math.atan(height / 2 / distance) * toDegrees
    camera.updateProjectionMatrix()
    const a = view.azimuth,
      b = view.elevation
    const aim = detail ? V(poses[0].tcp[0] * 0.79 + 0.015, Y, 0.147) : V(-0.027, 0.015, 0.239)
    camera.position
      .copy(aim)
      .addScaledVector(V(Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b)), distance)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    renderer.setScissorTest(true)
    return poses.map((p, i) => {
      pose(p)
      shadow(p)
      renderer.setViewport(i * width, 0, width, H)
      renderer.setScissor(i * width, 0, width, H)
      renderer.render(scene, camera)
      const edge = V(p.target[0] + SIDE / 2, p.target[1], p.target[2] - SIDE / 2).project(camera)
      const center = V(...p.target).project(camera)
      const base = V(p.target[0] + SIDE / 2, p.target[1], FLOOR).project(camera)
      return {
        x: (center.x + 1) / 2,
        y: (1 - edge.y) / 2,
        floor: (1 - base.y) / 2,
        edge: (edge.x + 1) / 2,
      }
    })
  }
  function dispose() {
    scene.environment?.dispose()
    scene.traverse((o) => {
      if (o instanceof DirectionalLight) o.shadow.dispose()
      if (o instanceof Mesh) {
        o.geometry.dispose()
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          m.map?.dispose()
          m.dispose()
        }
      }
    })
    renderer.dispose()
  }
  return { draw, dispose }
}
