/**
 * Pure maths for the 3D story corridor: a ring-shaped hall seen from inside, camera riding the ring.
 * No three.js here, so it is cheap to test. Angles are radians; theta grows when walking forward.
 * The camera's theta is never wrapped, so it can grow past 2π without a jump.
 */

export const RING = {
  inner: 5, // inner pillar radius
  outer: 8.5, // outer wall radius
  height: 4.2,
  eye: 1.6,
  frameY: 1.85, // centre of a picture
  lead: 0.45, // a frame's walking station sits this far before it, so the frame is in view ahead
  focusDistance: 2.5, // how far from the wall the camera stands when looking at one frame
} as const
export const WALK_RADIUS = (RING.inner + RING.outer) / 2

export const SMOOTH_TAU_S = 0.36
export const GLIDE_S = 0.95
const TAU = Math.PI * 2

export type Wall = 'outer' | 'inner'
/** Where the camera is: angle on the ring, distance from the centre, and yaw (0 = along the ring, +π/2 = towards the outer wall). */
export interface Pose { theta: number; radius: number; yaw: number }
export interface Slot { index: number; angle: number; wall: Wall }

/** Angle in (-π, π]. */
export function wrapAngle(a: number): number {
  const w = ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI
  return w === -Math.PI ? Math.PI : w
}

/** Signed shortest turn from one angle to another. */
export const shortestDelta = (from: number, to: number) => wrapAngle(to - from)

/** How many frames hang on the ring: the item list repeated so there are about `target` frames, at least one round. */
export function frameCount(items: number, target = 22): number {
  if (items <= 0) return 0
  return items * Math.max(1, Math.round(target / items))
}

/** Frames evenly round the ring, alternating outer and inner wall, so walking passes one wall then the other. */
export function slots(count: number): Slot[] {
  return Array.from({ length: count }, (_, index) => ({
    index,
    angle: (index / count) * TAU,
    wall: index % 2 === 0 ? 'outer' : 'inner',
  }))
}

/** Position of a frame's centre and the point it faces (outer frames face the middle, inner ones face out). */
export function framePlacement(slot: Slot) {
  const r = slot.wall === 'outer' ? RING.outer - 0.06 : RING.inner + 0.04
  const c = Math.cos(slot.angle)
  const s = Math.sin(slot.angle)
  const facing = slot.wall === 'outer' ? 0 : 2 * r
  return { x: r * c, y: RING.frameY, z: r * s, lookX: facing * c, lookZ: facing * s }
}

/** Camera position and look direction for a pose. */
export function poseVectors(p: Pose) {
  const c = Math.cos(p.theta)
  const s = Math.sin(p.theta)
  // Tangent (direction of travel) and outward normal at theta.
  const tx = -s, tz = c, nx = c, nz = s
  const dx = Math.cos(p.yaw) * tx + Math.sin(p.yaw) * nx
  const dz = Math.cos(p.yaw) * tz + Math.sin(p.yaw) * nz
  return { x: p.radius * c, y: RING.eye, z: p.radius * s, dirX: dx, dirZ: dz }
}

export const walkPose = (theta: number): Pose => ({ theta, radius: WALK_RADIUS, yaw: 0 })

/** Walking station for a frame: a little before it, on the centre line, looking along the ring. */
export const stationAngle = (slot: Slot) => slot.angle - RING.lead

/** Standing in front of one frame, facing it. theta is unwrapped to the turn nearest `near`. */
export function focusPose(slot: Slot, near: number): Pose {
  const theta = near + shortestDelta(near, slot.angle)
  return slot.wall === 'outer'
    ? { theta, radius: RING.outer - RING.focusDistance, yaw: Math.PI / 2 }
    : { theta, radius: RING.inner + RING.focusDistance, yaw: -Math.PI / 2 }
}

/** The next station strictly ahead (dir 1) or behind (dir -1) of theta, as an unwrapped angle. */
export function nextStation(theta: number, stations: number[], dir: 1 | -1, eps = 1e-3): number {
  if (stations.length === 0) return theta
  let best = Infinity
  for (const s of stations) {
    let d = ((((s - theta) * dir) % TAU) + TAU) % TAU
    if (d < eps) d += TAU
    best = Math.min(best, d)
  }
  return theta + dir * best
}

/** Index of the station closest to theta, either way round. */
export function nearestStation(theta: number, stations: number[]): number {
  let best = -1, bestD = Infinity
  stations.forEach((s, i) => {
    const d = Math.abs(shortestDelta(theta, s))
    if (d < bestD) [best, bestD] = [i, d]
  })
  return best
}

/** Exponential follow: frame-rate independent, reaches ~63% of the gap in one time constant. */
export const damp = (current: number, target: number, dt: number, tau = SMOOTH_TAU_S) =>
  target + (current - target) * Math.exp(-dt / tau)

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
export const easeOutQuart = (t: number) => 1 - (1 - t) ** 4
export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2

/**
 * Glide between two poses, t in [0, 1] of GLIDE_S. Each axis has its own ease: the ring angle moves in and out
 * smoothly, the step sideways leads (out-quart) and the head turn follows (in-out sine), so the camera
 * steps across and then turns to face the wall instead of swinging on one curve.
 */
export function glide(from: Pose, to: Pose, t: number): Pose {
  const k = Math.min(1, Math.max(0, t))
  return {
    theta: from.theta + (to.theta - from.theta) * easeInOutCubic(k),
    radius: from.radius + (to.radius - from.radius) * easeOutQuart(k),
    yaw: from.yaw + (to.yaw - from.yaw) * easeInOutSine(k),
  }
}

/** Size of the canvas a photo is drawn to: never wider than maxWidth, aspect kept, never upscaled. */
export function textureSize(width: number, height: number, maxWidth = 1024) {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 }
  const scale = Math.min(1, maxWidth / width)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** Source rectangle that fills a frame of the given aspect (width / height) from the centre, like CSS cover. */
export function coverCrop(width: number, height: number, aspect: number) {
  if (width / height > aspect) {
    const w = height * aspect
    return { sx: (width - w) / 2, sy: 0, sw: w, sh: height }
  }
  const h = width / aspect
  return { sx: 0, sy: (height - h) / 2, sw: width, sh: h }
}
