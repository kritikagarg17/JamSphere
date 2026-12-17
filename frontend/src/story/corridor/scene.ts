/**
 * The 3D corridor scene. This is the only module that imports three, and it is loaded with import(),
 * so three ships in its own chunk that only /story in 3D view downloads.
 *
 * Unlit (MeshBasicMaterial) on paper gradients with paper fog. Renders on demand: the loop runs only while
 * the camera moves or a texture arrives, and stops while the tab is hidden.
 */
import {
  BackSide, CanvasTexture, Color, CylinderGeometry, DoubleSide, Fog, FrontSide, Group, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, Raycaster, RingGeometry, Scene, SRGBColorSpace, Vector2, WebGLRenderer,
  type BufferGeometry, type Material, type Side, type Texture,
} from 'three'
import { visibleHeight } from '../../lib/media'
import type { FrameItem } from './frames'
import {
  coverCrop, damp, focusPose, frameCount, framePlacement, glide, GLIDE_S, nearestStation, nextStation, poseVectors,
  RING, shortestDelta, slots, stationAngle, textureSize, walkPose, WALK_RADIUS, type Pose, type Slot,
} from './geometry'

const C = {
  paper: '#F2EADA', paperShade: '#E4D8C0', card: '#FAF5EA', white: '#FFFFFF', ink: '#231F1A', sepia: '#6B5B45',
  leaf: '#2F6B3A', leafDeep: '#1F4A2A', spark: '#F4E63A',
}
const PHOTO_ASPECT = 4 / 3
const PHOTO_MAX_PX = 1024
const RAIL_Y = 3.05

export type Mode = 'walk' | 'glide' | 'focus'
export interface CorridorState { mode: Mode; item: number; frame: number }
export interface CorridorOptions {
  items: FrameItem[]
  maxPixelRatio: number
  /** Resolved URL for a photo file. */
  src: (item: FrameItem) => string | null
  /** SVG markup of the chapter's sketch, used when its photo is missing or fails to load. */
  sketchSvg: (item: FrameItem) => string | null
  onChange?: (s: CorridorState) => void
  onContextLost?: () => void
}

export interface Corridor {
  frames: number
  textures: number
  walkBy(radians: number): void
  step(dir: 1 | -1): void
  /** Click at canvas-relative CSS pixels: glides to a frame, or returns its chapter id when it is already in focus. */
  select(x: number, y: number): { open: string } | { glide: true } | null
  back(): boolean
  resize(width: number, height: number): void
  setVisible(visible: boolean): void
  dispose(): void
}

function canvas2d(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return { c, g: c.getContext('2d') }
}

function gradientTexture(stops: [number, string][], radial = false): CanvasTexture {
  const size = radial ? 256 : 8
  const { c, g } = canvas2d(size, 256)
  if (g) {
    const grad = radial ? g.createRadialGradient(128, 128, 0, 128, 128, 128) : g.createLinearGradient(0, 0, 0, 256)
    stops.forEach(([at, col]) => grad.addColorStop(at, col))
    g.fillStyle = grad
    g.fillRect(0, 0, size, 256)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`could not load ${url}`))
    img.src = url
  })
}

/** Draws an image once to a canvas at most 1024 px wide, cropped to the frame, and drops the full-size image. */
function photoCanvas(img: HTMLImageElement, background = C.white, keep = 1): HTMLCanvasElement {
  // keep < 1: only the upper part of the image is used (printed text in the file sits below it).
  const crop = coverCrop(img.naturalWidth || img.width, (img.naturalHeight || img.height) * keep, PHOTO_ASPECT)
  const { width } = textureSize(crop.sw, crop.sh, PHOTO_MAX_PX)
  const { c, g } = canvas2d(Math.max(1, width), Math.max(1, Math.round(width / PHOTO_ASPECT)))
  if (g) {
    g.fillStyle = background
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, c.width, c.height)
  }
  return c
}

function wrapLines(g: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (g.measureText(next).width <= maxWidth || !line) line = next
    else {
      lines.push(line)
      line = w
    }
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    let last = kept[maxLines - 1]
    while (last.length > 1 && g.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1)
    kept[maxLines - 1] = `${last.replace(/[\s,;:&]+$/, '')}…`
    return kept
  }
  return lines
}

/** Plaque texture size in px and its width in the scene (the frame's outer width). */
const PLAQUE_PX = [1024, 400] as const
const PLAQUE_W = 1.72

/** "Chapter n of 6" and the title, typewriter caption over a display headline, on a card plaque. */
function labelTexture(item: FrameItem): CanvasTexture {
  const { c, g } = canvas2d(PLAQUE_PX[0], PLAQUE_PX[1])
  if (g) {
    g.fillStyle = C.card
    g.fillRect(0, 0, c.width, c.height)
    g.strokeStyle = 'rgba(107,91,69,0.35)'
    g.lineWidth = 4
    g.strokeRect(2, 2, c.width - 4, c.height - 4)
    g.fillStyle = C.sepia
    g.font = '500 38px "IBM Plex Mono", ui-monospace, monospace'
    if ('letterSpacing' in g) g.letterSpacing = '4px'
    g.fillText(`CHAPTER ${item.chapterNumber} OF ${item.chapterTotal}`, 48, 78)
    if ('letterSpacing' in g) g.letterSpacing = '0px'
    g.fillStyle = C.leafDeep
    g.font = '800 72px "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif'
    wrapLines(g, item.title, c.width - 96, 3).forEach((l, i) => g.fillText(l, 48, 170 + i * 80))
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

async function fontsReady() {
  if (!document.fonts) return
  await Promise.race([
    Promise.all([
      document.fonts.load('800 72px "Bricolage Grotesque"'),
      document.fonts.load('500 38px "IBM Plex Mono"'),
    ]),
    new Promise((r) => setTimeout(r, 1500)),
  ]).catch(() => undefined)
}

export function createCorridor(canvas: HTMLCanvasElement, opts: CorridorOptions): Corridor {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio))
  const scene = new Scene()
  scene.background = new Color(C.paper)
  scene.fog = new Fog(C.paper, 2.5, 19)
  const camera = new PerspectiveCamera(60, 1, 0.05, 60)

  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: Texture[] = []
  const geo = <T extends BufferGeometry>(g: T) => (geometries.push(g), g)
  const mat = (m: MeshBasicMaterial) => (materials.push(m), m)
  const tex = <T extends Texture>(t: T) => (textures.push(t), t)

  // Hall: outer wall seen from inside, inner pillar from outside, floor and ceiling rings.
  const wallTex = tex(gradientTexture([[0, C.card], [0.55, C.paper], [1, C.paperShade]]))
  const floorTex = tex(gradientTexture([[0, C.paperShade], [RING.inner / RING.outer, '#DCCFB4'], [0.8, '#E8DDC7'], [1, '#D6C8AC']], true))
  const ceilTex = tex(gradientTexture([[0, C.card], [RING.inner / RING.outer, C.card], [0.8, C.white], [1, C.card]], true))
  const outer = new Mesh(geo(new CylinderGeometry(RING.outer, RING.outer, RING.height, 160, 1, true)), mat(new MeshBasicMaterial({ map: wallTex, side: BackSide })))
  const inner = new Mesh(geo(new CylinderGeometry(RING.inner, RING.inner, RING.height, 120, 1, true)), mat(new MeshBasicMaterial({ map: wallTex, side: FrontSide })))
  outer.position.y = inner.position.y = RING.height / 2
  const ringGeo = geo(new RingGeometry(RING.inner, RING.outer, 160, 1))
  const floor = new Mesh(ringGeo, mat(new MeshBasicMaterial({ map: floorTex, side: DoubleSide })))
  floor.rotation.x = -Math.PI / 2
  const ceiling = new Mesh(ringGeo, mat(new MeshBasicMaterial({ map: ceilTex, side: DoubleSide })))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = RING.height
  scene.add(outer, inner, floor, ceiling)

  // Picture rail (sepia) and skirting (leaf) on both walls.
  const band = (r: number, y: number, h: number, color: string, side: Side) => {
    const m = new Mesh(geo(new CylinderGeometry(r, r, h, 160, 1, true)), mat(new MeshBasicMaterial({ color, side })))
    m.position.y = y
    scene.add(m)
  }
  band(RING.outer - 0.01, RAIL_Y, 0.035, C.sepia, BackSide)
  band(RING.inner + 0.01, RAIL_Y, 0.035, C.sepia, FrontSide)
  band(RING.outer - 0.01, 0.09, 0.18, C.leafDeep, BackSide)
  band(RING.inner + 0.01, 0.09, 0.18, C.leafDeep, FrontSide)

  // Frames. Shared geometry; one material per photo and one per chapter label, reused by every frame that shows it.
  const PHOTO_W = 1.3
  const border = geo(new PlaneGeometry(PHOTO_W + 0.42, PHOTO_W / PHOTO_ASPECT + 0.42))
  const matBoard = geo(new PlaneGeometry(PHOTO_W + 0.3, PHOTO_W / PHOTO_ASPECT + 0.3))
  const photoPlane = geo(new PlaneGeometry(PHOTO_W, PHOTO_W / PHOTO_ASPECT))
  // The plaque spans the frame's full width (1.72) so the title reads from the walking line.
  const plaquePlane = geo(new PlaneGeometry(PLAQUE_W, PLAQUE_W * (PLAQUE_PX[1] / PLAQUE_PX[0])))
  const wire = geo(new PlaneGeometry(0.012, 1))
  const borderMat = mat(new MeshBasicMaterial({ color: C.sepia }))
  const matMat = mat(new MeshBasicMaterial({ color: C.white }))
  const wireMat = mat(new MeshBasicMaterial({ color: C.sepia }))

  const photoMats = new Map<string, MeshBasicMaterial>()
  const labelMats = new Map<string, MeshBasicMaterial>()
  const keyOf = (it: FrameItem) => (it.photo ? `photo:${it.photo.file}` : `sketch:${it.chapterId}:${it.sketch}`)
  for (const it of opts.items) {
    if (!photoMats.has(keyOf(it))) photoMats.set(keyOf(it), mat(new MeshBasicMaterial({ color: C.card })))
    if (!labelMats.has(it.chapterId)) labelMats.set(it.chapterId, mat(new MeshBasicMaterial({ color: C.card })))
  }

  const count = frameCount(opts.items.length)
  const ring: Slot[] = slots(count)
  const stations = ring.map(stationAngle)
  const hitMeshes: Mesh[] = []
  for (const slot of ring) {
    const item = opts.items[slot.index % opts.items.length]
    const p = framePlacement(slot)
    const g = new Group()
    g.position.set(p.x, p.y, p.z)
    g.lookAt(p.lookX, p.y, p.lookZ)
    const b = new Mesh(border, borderMat)
    const m = new Mesh(matBoard, matMat)
    m.position.z = 0.006
    const ph = new Mesh(photoPlane, photoMats.get(keyOf(item)))
    ph.position.z = 0.012
    const pl = new Mesh(plaquePlane, labelMats.get(item.chapterId))
    pl.position.set(0, -(PHOTO_W / PHOTO_ASPECT) / 2 - 0.21 - 0.08 - (PLAQUE_W * PLAQUE_PX[1] / PLAQUE_PX[0]) / 2, 0.004)
    // Two wires from the frame's top corners to a nail on the picture rail.
    const wires = [-1, 1].map((side) => {
      const cx = side * (PHOTO_W / 2 + 0.12)
      const cy = (PHOTO_W / PHOTO_ASPECT) / 2 + 0.21
      const dx = -cx, dy = RAIL_Y - RING.frameY - cy
      const w = new Mesh(wire, wireMat)
      w.scale.y = Math.hypot(dx, dy)
      w.position.set(cx + dx / 2, cy + dy / 2, -0.002)
      w.rotation.z = Math.atan2(-dx, dy)
      return w
    })
    for (const hit of [b, ph, pl]) {
      hit.userData.slot = slot.index
      hitMeshes.push(hit)
    }
    g.add(b, m, ph, pl, ...wires)
    scene.add(g)
  }

  // Camera state.
  let mode: Mode = 'walk'
  let pose: Pose = walkPose(stations[0] ?? 0)
  let target = pose.theta
  let focused = -1
  let glideState: { from: Pose; to: Pose; start: number; then: Mode; slot: number } | null = null
  let raf = 0
  let last = 0
  let visible = true
  let disposed = false
  let lastReported = ''

  const report = () => {
    const frame = mode === 'walk' ? nearestStation(pose.theta, stations) : (glideState?.slot ?? focused)
    const s: CorridorState = { mode, frame, item: frame < 0 ? -1 : frame % opts.items.length }
    const key = `${s.mode}:${s.frame}`
    if (key !== lastReported) {
      lastReported = key
      opts.onChange?.(s)
    }
  }

  const applyCamera = () => {
    const v = poseVectors(pose)
    camera.position.set(v.x, v.y, v.z)
    camera.lookAt(v.x + v.dirX, v.y + (mode === 'walk' ? -0.02 : 0.05), v.z + v.dirZ)
  }

  const frame = (now: number) => {
    raf = 0
    if (disposed || !visible) return
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    let moving = false
    if (glideState) {
      const t = (now - glideState.start) / (GLIDE_S * 1000)
      pose = glide(glideState.from, glideState.to, t)
      if (t >= 1) {
        mode = glideState.then
        focused = mode === 'focus' ? glideState.slot : -1
        target = pose.theta
        glideState = null
      }
      moving = true
    } else if (mode === 'walk') {
      const next = { theta: damp(pose.theta, target, dt), radius: damp(pose.radius, WALK_RADIUS, dt), yaw: damp(pose.yaw, 0, dt) }
      moving = Math.abs(next.theta - target) > 1e-4 || Math.abs(next.radius - WALK_RADIUS) > 1e-4 || Math.abs(next.yaw) > 1e-4
      pose = moving ? next : walkPose(target)
    }
    applyCamera()
    renderer.render(scene, camera)
    report()
    if (moving) raf = requestAnimationFrame(frame)
  }

  const kick = () => {
    if (raf || disposed || !visible) return
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  const startGlide = (to: Pose, then: Mode, slot: number) => {
    glideState = { from: { ...pose }, to, start: performance.now(), then, slot }
    mode = 'glide'
    kick()
  }

  const focusSlot = (i: number) => startGlide(focusPose(ring[i], pose.theta), 'focus', i)

  const back = () => {
    if (mode === 'walk') return false
    if (glideState?.then === 'walk') return true // already stepping back
    const slot = glideState?.slot ?? focused
    const station = stations[slot] ?? pose.theta
    const theta = pose.theta + shortestDelta(pose.theta, station)
    focused = -1
    startGlide(walkPose(theta), 'walk', slot)
    return true
  }

  // Textures: labels once fonts are in, photos one at a time (big files decode one by one, not all at once).
  const material = (m: MeshBasicMaterial | undefined, t: Texture) => {
    if (!m || disposed) {
      t.dispose()
      return
    }
    m.map = tex(t)
    m.color.set(C.white)
    m.needsUpdate = true
    kick()
  }
  void fontsReady().then(() => {
    const seen = new Set<string>()
    for (const it of opts.items) {
      if (seen.has(it.chapterId) || disposed) continue
      seen.add(it.chapterId)
      material(labelMats.get(it.chapterId), labelTexture(it))
    }
  })
  void (async () => {
    const done = new Set<string>()
    for (const it of opts.items) {
      const key = keyOf(it)
      if (done.has(key) || disposed) continue
      done.add(key)
      const url = it.photo ? opts.src(it) : null
      let img: HTMLImageElement | null = null
      try {
        if (url) img = await loadImage(url)
      } catch {
        img = null
      }
      if (!img) {
        const svg = opts.sketchSvg(it)
        if (svg) img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`).catch(() => null)
      }
      if (!img || disposed) continue
      const t = new CanvasTexture(photoCanvas(img, it.photo ? C.white : C.card, it.photo ? visibleHeight(it.photo) : 1))
      t.colorSpace = SRGBColorSpace
      t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
      img.src = '' // let the full-size decode go; only the small canvas is kept
      material(photoMats.get(key), t)
    }
  })()

  const onLost = (e: Event) => {
    e.preventDefault()
    opts.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const raycaster = new Raycaster()
  const ndc = new Vector2()

  return {
    frames: count,
    get textures() {
      return photoMats.size
    },
    walkBy(radians) {
      if (back()) return
      target += radians
      kick()
    },
    step(dir) {
      if (mode !== 'walk') {
        const from = glideState?.slot ?? focused
        focusSlot((from + dir + count) % count)
        return
      }
      target = nextStation(target, stations, dir)
      kick()
    },
    select(x, y) {
      const w = canvas.clientWidth || 1
      const h = canvas.clientHeight || 1
      ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const hit = raycaster.intersectObjects(hitMeshes, false)[0]
      if (!hit) return null
      const slot = hit.object.userData.slot as number
      if (mode === 'focus' && focused === slot) return { open: opts.items[slot % opts.items.length].chapterId }
      focusSlot(slot)
      return { glide: true }
    },
    back,
    resize(width, height) {
      if (width <= 0 || height <= 0) return
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.fov = camera.aspect < 0.8 ? 78 : camera.aspect < 1.3 ? 68 : 58
      camera.updateProjectionMatrix()
      if (!raf && visible) frame(performance.now())
    },
    setVisible(v) {
      visible = v
      if (!v && raf) {
        cancelAnimationFrame(raf)
        raf = 0
      } else if (v) kick()
    },
    dispose() {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextlost', onLost)
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
