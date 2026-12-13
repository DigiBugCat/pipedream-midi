import { Spherical } from 'three'
import { clamp, smooth, machineIds, machines, type Score, type Machine } from '../music/score'
import type { ViewPose } from './stage'
import { V } from './workshop'
import { Director } from './director'

export const cameraNames = ['auto', 'overview', ...machineIds] as const
export type CameraName = 'auto' | 'overview' | Machine
export const labels: Record<CameraName | 'free', string> = {
  auto: 'Auto camera',
  overview: 'Overview',
  ...machines,
  free: 'Free camera',
}
const clone = (p: ViewPose): ViewPose => ({ eye: p.eye.clone(), target: p.target.clone(), fov: p.fov })
export function mixShot(a: ViewPose, b: ViewPose, t: number) {
  return {
    eye: a.eye.clone().lerp(b.eye, t),
    target: a.target.clone().lerp(b.target, t),
    fov: a.fov + (b.fov - a.fov) * t,
  }
}

// Intersect the desired orbit with the usable interior. Keep the user's
// requested radius separate, so turning away from a wall zooms back out.
export function fitRoom(raw: ViewPose): ViewPose {
  const pose = clone(raw)
  const delta = pose.eye.clone().sub(pose.target)
  const lo = V(-10.76, 0.36, -7.97),
    hi = V(10.76, 13.62, 19.5)
  let portion = 1
  for (const axis of ['x', 'y', 'z'] as const) {
    const d = delta[axis]
    if (Math.abs(d) < 1e-6) continue
    const limit = d > 0 ? hi[axis] : lo[axis]
    portion = Math.min(portion, (limit - pose.target[axis]) / d)
  }
  if (portion < 1) {
    const d = Math.max(0.01, portion)
    pose.eye.copy(pose.target).addScaledVector(delta, d)
    pose.fov = Math.min(
      Math.max(raw.fov, 95),
      (360 / Math.PI) * Math.atan(Math.tan((raw.fov * Math.PI) / 360) / d),
    )
  }
  return pose
}

export class Camera {
  private manual?: ViewPose
  private last?: ViewPose
  private from?: ViewPose
  private switched = 0
  private director: Director
  private pointers = new Map<number, { x: number; y: number }>()
  private dragging = false
  private source: CameraName = 'auto'
  private shift = false
  private distance = 0
  onChange = () => {}
  onTap = (_x: number, _y: number) => {}
  disabled = false
  constructor(canvas: HTMLCanvasElement, score: Score) {
    this.director = new Director(score)
    const separation = () => {
      const [a, b] = [...this.pointers.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    canvas.onpointerdown = (e) => {
      if (this.disabled || e.button === 2) return
      canvas.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.shift = e.shiftKey || e.button === 1
      if (this.pointers.size === 2) {
        this.dragging = true
        this.distance = separation()
      }
    }
    canvas.onpointermove = (e) => {
      const pt = this.pointers.get(e.pointerId)
      if (!pt || this.disabled) return
      const dx = e.clientX - pt.x,
        dy = e.clientY - pt.y
      if (!this.dragging && Math.abs(dx) + Math.abs(dy) < 4) return
      this.dragging = true
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.pointers.size >= 2) {
        const next = separation()
        if (next && this.distance) this.orbit(0, 0, this.distance / next)
        this.distance = next
      } else if (this.shift) this.pan(dx, dy)
      else this.orbit(dx, dy, 1)
    }
    canvas.onpointercancel = () => {
      this.dragging = true
    }
    canvas.onlostpointercapture = (e) => {
      const pos = this.pointers.get(e.pointerId)
      this.pointers.delete(e.pointerId)
      if (!this.dragging && pos) this.onTap(pos.x, pos.y)
      if (!this.pointers.size) this.dragging = false
    }
    canvas.onwheel = (e) => {
      e.preventDefault()
      if (!this.disabled) this.orbit(0, 0, Math.exp(clamp(e.deltaY, -180, 180) * 0.00185))
    }
  }
  get name() {
    return this.manual ? 'free' : this.source
  }
  load(score: Score) {
    this.director = new Director(score)
  }
  select(name: CameraName, animate = true) {
    this.source = name
    this.manual = undefined
    this.from = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? this.last : undefined
    this.switched = performance.now()
    this.onChange()
  }
  private lock() {
    this.from = undefined
    if (!this.manual && this.last) this.manual = clone(this.last)
    return this.manual
  }
  private orbit(dx: number, dy: number, factor: number) {
    const pose = this.lock()
    if (!pose) return
    const polar = new Spherical().setFromVector3(pose.eye.clone().sub(pose.target))
    polar.theta -= dx * 0.0068
    polar.phi = clamp(polar.phi - dy * 0.0054, 0.038, Math.PI * 0.497)
    polar.radius = clamp(polar.radius * factor, 1.21, 26)
    pose.eye.copy(pose.target).add(V().setFromSpherical(polar))
    this.onChange()
  }
  private pan(dx: number, dy: number) {
    const pose = this.lock()
    if (!pose) return
    const u = pose.target.clone().sub(pose.eye)
    const size = clamp(u.length(), 3, 15) * 0.0012
    const x = u
        .clone()
        .cross(V(0, 1, 0))
        .normalize(),
      y = x.clone().cross(u).normalize()
    const offset = x.multiplyScalar(-dx * size).addScaledVector(y, dy * size)
    const target = pose.target
      .clone()
      .add(offset)
      .clamp(V(-9.8, 0.26, -7.32), V(9.8, 8.53, 8.667))
    pose.eye.add(target.clone().sub(pose.target))
    pose.target.copy(target)
    this.onChange()
  }
  pose(time: number, aspect: number, cover = false, exporting = false): ViewPose {
    const target = this.manual
      ? fitRoom(this.manual)
      : cover && this.source === 'auto'
        ? coverView(aspect)
        : this.director.shot(time, this.source, aspect)
    if (exporting) return target
    if (this.from) {
      const f = smooth(0, 682, performance.now() - this.switched)
      if (f < 1) {
        this.last = mixShot(this.from, target, f)
        return this.last
      }
      this.from = undefined
    }
    this.last = target
    return target
  }
  get transitioning() {
    return !!this.from
  }
}

function coverView(aspect: number): ViewPose {
  if (aspect < 0.92)
    return {
      eye: V(-6.84, 4.37, 8.73),
      target: V(-6.97, 2.81, 1.69),
      fov: clamp(53 / aspect ** 0.42, 55, 83),
    }
  return {
    eye: V(-5.57, 4.61, 6.94),
    target: V(-6.76, 3.03, 2.02),
    fov: clamp(42.2 * (1.78 / aspect) ** 0.67, 35, 65),
  }
}
