import * as T from 'three'
import { usesFilmEdit } from '../music/film'
import { lowerBound, machineIds, mod, smooth, type Machine, type Score, type Strike } from '../music/score'
import { add, up, V, polar, tau, type Vec } from './workshop'

export type Contact = { t: number; p: Vec; gravity?: number }
export type Lane = {
  pick?: Vec
  fixture?: T.Object3D
  live?: (time: number, velocity: number) => Lane
  path: Contact[]
  radius: number
  echoes?: { delay: number; move: (age: number, velocity: number) => void }[]
  animate?: (age: number, velocity: number, time: number, hold: number) => void
}
export interface Rig {
  lanes: Record<Machine, Lane[]>
  setWheel?: (voice: Wheel) => void
  poses: ((t: number, film: boolean, focus?: Machine) => void)[]
  prepare: ((notes: Routed[], film: boolean) => void)[]
}
export function makeRig(): Rig {
  return {
    lanes: { large: [], small: [], marimba: [], kit: [], rail: [], bells: [], organ: [] },
    poses: [],
    prepare: [],
  }
}
// Derive the muzzle axis from the tangent of the first arc. Every path also
// has a short hidden section inside both horns, so balls never pop into view.
export function muzzle(a: Contact, b: Contact) {
  const dt = b.t - a.t
  return add(b.p.clone().sub(a.p), up, 0.5 * (a.gravity ?? 24) * dt * dt).normalize()
}
export function flight(points: Contact[], radius: number): Lane {
  const a = points[0],
    b = points[1],
    c = points.at(-2)!,
    d = points.at(-1)!
  const direction = add(c.p.clone().sub(d.p), up, 0.5 * (c.gravity ?? 24) * (d.t - c.t) ** 2).normalize()
  const enter = { t: a.t - 0.042, p: add(a.p, muzzle(a, b), -radius * 3.35), gravity: 0 }
  const drain = { t: d.t + 0.07, p: add(d.p, direction, -radius * 3.35), gravity: 0 }
  return { path: [enter, ...points, drain], radius }
}

export function trace(lane: Lane, age: number, point: Vec, speed: Vec) {
  const path = lane.path
  if (age < path[0].t || age > path.at(-1)!.t) return false
  let i = 1
  while (i < path.length - 1 && path[i].t < age) i++
  const a = path[i - 1],
    b = path[i]
  const t = age - a.t,
    dt = b.t - a.t,
    g = a.gravity ?? 24
  point.lerpVectors(a.p, b.p, t / dt)
  point.y += 0.5 * g * t * (dt - t)
  speed.subVectors(b.p, a.p).divideScalar(dt)
  speed.y += g * (0.5 * dt - t)
  return true
}

// Drum geometry and this table share one fixed ordering. General MIDI channel
// 10 distinguishes the kick, snares, graduated toms, hats, rides, and blocks.
export function drumLane(key: number) {
  switch (key) {
    case 35:
    case 36:
      return 0
    case 37:
    case 38:
    case 39:
    case 40:
      return 1
    case 41:
    case 64:
      return 2
    case 43:
    case 61:
      return 3
    case 45:
    case 62:
      return 4
    case 47:
    case 63:
      return 5
    case 48:
    case 60:
      return 6
    case 50:
      return 7
    case 42:
    case 44:
      return 8
    case 46:
    case 54:
      return 9
    case 49:
    case 52:
    case 55:
    case 57:
      return 10
    case 51:
    case 53:
    case 59:
      return 11
    case 56:
    case 58:
      return 12
    default:
      return 13 + (key & 1)
  }
}
export type Routed = Strike & { lane: Lane; ordinal: number; travel?: Lane }

// The central wheel shares one flared air supply. Give each chord a
// set of distinct exit points, in the circular order of the destination bars.
// Small timing offsets separate dense voicings without moving their downbeat.
function fanOut(hits: Routed[]) {
  const ring = hits.filter((n) => n.machine === 'marimba')
  const group = (chord: Routed[]) => {
    if (chord.length < 2) return
    const center = chord[0].lane.path[1].p
    chord.sort((a, b) => a.ordinal - b.ordinal)
    const n = chord.length
    let cos = 0,
      sin = 0
    chord.forEach((note, k) => {
      const delta = note.lane.path[2].p.clone().sub(center)
      const rotation = Math.atan2(delta.x, delta.z) - (tau * k) / n
      cos += Math.cos(rotation)
      sin += Math.sin(rotation)
    })
    const start = Math.atan2(sin, cos)
    chord.forEach((note, k) => {
      const { lane } = note
      const path = lane.path.slice(1, -1)
      const p = center.clone().add(polar(n > 6 ? 0.306 : 0.27, start + (tau * k) / n))
      // Notes in the same chord can have different apex heights.
      path[0] = { ...path[0], p, t: path[0].t - 0.019 * ((k % 3) - 1) - 0.037 * (note.velocity - 0.65) }
      note.travel = flight(path, lane.radius)
    })
  }
  for (let first = 0; first < ring.length;) {
    let end = first + 1
    while (end < ring.length && ring[end].time - ring[first].time < 0.054) end++
    if (end - first > 1) group(ring.slice(first, end))
    first = end
  }
}
export function pianoLane(pitch: number) {
  if (pitch < 36) return mod(pitch, 12)
  if (pitch > 75) return 28 + mod(pitch - 64, 12)
  return pitch - 36
}
export const wheelNames = { piano: 'Piano wheel', vibraphone: 'Vibraphone', marimba: 'Marimba' } as const
export type Wheel = keyof typeof wheelNames
export function wheelForProgram(program: number): Wheel {
  return program >= 0 && program < 6 ? 'piano' : program === 12 ? 'marimba' : 'vibraphone'
}
export function scoreWheel(score: Score): Wheel {
  if (score.kind === 'film') return 'vibraphone'
  // One physical wheel serves the whole arrangement. Prefer keys when
  // a score includes a piano, then metal if both kinds of bars are used.
  let bars: Wheel | undefined
  for (const note of score.notes) {
    if (note.machine !== 'marimba') continue
    const voice = wheelForProgram(note.program)
    if (voice === 'piano') return voice
    if (voice === 'vibraphone' || !bars) bars = voice
  }
  return bars ?? 'vibraphone'
}
export function arrange(score: Score, rig: Rig): Routed[] {
  const wheel = scoreWheel(score)
  const keyboard = wheel === 'piano'
  rig.setWheel?.(wheel)
  const spans = new Map<Machine, { lo: number; hi: number; keys: number[] }>()
  for (const key of machineIds) spans.set(key, { lo: 127, hi: 0, keys: [] })
  for (const n of score.notes) {
    const span = spans.get(n.machine)!
    if (!span.keys.includes(n.pitch)) span.keys.push(n.pitch)
    span.lo = Math.min(n.pitch, span.lo)
    span.hi = Math.max(n.pitch, span.hi)
  }
  for (const span of spans.values()) span.keys.sort((a, b) => a - b)
  const previous = new Map<Lane, number>()
  const routed = score.notes.map((n) => {
    const span = spans.get(n.machine)!,
      lanes = rig.lanes[n.machine],
      count = lanes.length
    let index = 0
    if (n.machine === 'kit') index = drumLane(n.pitch)
    else if (n.machine === 'marimba' && keyboard) {
      // Match pitch classes even outside the physical range of the wheel.
      // Stacked octaves get separate keys whenever one is available.
      index = pianoLane(n.pitch)
      for (const shift of [0, 12, -12, 24, -24, 36, -36]) {
        const j = index + shift
        if (lanes[j] && n.time - (previous.get(lanes[j]) ?? -2) > 0.056) {
          index = j
          break
        }
      }
    } else {
      const length = span.hi - span.lo + 1
      if (length <= count) {
        index =
          length === 1
            ? Math.floor(count / 2)
            : Math.round(((n.pitch - span.lo) * (count - 1)) / (length - 1))
      } else if (span.keys.length <= count) index = span.keys.indexOf(n.pitch)
      else index = mod(n.pitch - span.lo, count)
      if (n.machine === 'large' || n.machine === 'small') index = count - 1 - index
      // Prefer an adjacent spare key over placing two bearings inside each other.
      const home = index
      for (let i = 0; i < count; i++) {
        const j = mod(home + Math.ceil(i / 2) * (i % 2 ? 1 : -1), count)
        if (n.time - (previous.get(lanes[j]) ?? -2) > 0.065) {
          index = j
          break
        }
      }
    }
    const lane = lanes[index]
    previous.set(lane, n.time)
    return { ...n, lane, ordinal: index }
  })
  fanOut(routed)
  return routed
}
export const ringOpening = (time: number, film: boolean) =>
  film ? smooth(66.12, 68.06, time) * (1 - smooth(197.58, 200.38, time)) : 1
export const chimeDrop = (time: number, film: boolean) =>
  film ? smooth(112.6, 118.24, time) * (1 - smooth(132.73, 136.2, time)) : 1
export const decay = (age: number, slope: number) => (age >= 0 ? Math.exp(-age * slope) : 0)
export const maxLiveHits = 2000

export class Motion {
  private hits: Routed[] = []
  private film = false
  private all: Lane[]
  private byLane = new Map<Lane, Routed[]>()
  private mesh: T.InstancedMesh
  private pos = V()
  private velocity = V()
  private matrix = new T.Matrix4()
  private stretch = V()
  private white = new T.Color(1, 1, 1)
  private tint = new T.Color()
  private neutral = new T.Quaternion()
  private recent: Ranged[] = []
  constructor(
    readonly rig: Rig,
    scene: T.Scene,
    material: T.MeshStandardMaterial,
  ) {
    this.all = machineIds.flatMap((id) => rig.lanes[id])
    const geom = new T.SphereGeometry(1, 24, 16)
    this.mesh = new T.InstancedMesh(geom, material, 1024)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.mesh)
  }
  load(score: Score) {
    this.hits = arrange(score, this.rig)
    this.film = usesFilmEdit(score)
    for (const setup of this.rig.prepare) setup(this.hits, this.film)
    this.byLane.clear()
    for (const hit of this.hits) this.remember(hit)
  }
  private remember(hit: Routed) {
    if (!this.byLane.has(hit.lane)) this.byLane.set(hit.lane, [])
    this.byLane.get(hit.lane)!.push(hit)
  }
  setWheel(voice: Wheel) {
    this.rig.setWheel?.(voice)
  }
  strike(n: Strike) {
    const lanes = this.rig.lanes[n.machine]
    // A live input can't be anticipated. Put the ball at contact immediately,
    // and let the complete recoil and return play out.
    const piano = n.machine === 'marimba' && n.program < 6
    if (n.machine === 'marimba') this.setWheel(wheelForProgram(n.program))
    const ordinal =
      n.machine === 'kit'
        ? drumLane(n.pitch)
        : piano
          ? pianoLane(n.pitch)
          : mod(n.pitch - 60 + Math.floor(lanes.length / 2), lanes.length)
    const lane = lanes[ordinal],
      hit: Routed = { ...n, lane, ordinal }
    // Device timestamps can coincide or arrive out of order across ports.
    if (this.hits.length && this.hits.at(-1)!.time > hit.time) hit.time = this.hits.at(-1)!.time
    // Freeze a private return path so switching from keys to bars while
    // the bearing is still aloft cannot move its contact point.
    hit.travel = lane.live?.(hit.time, hit.velocity) ?? { radius: lane.radius, path: lane.path.slice(2) }
    this.hits.push(hit)
    this.remember(hit)
    if (this.hits.length > maxLiveHits) {
      this.hits = this.hits.slice(-maxLiveHits / 2)
      this.byLane.clear()
      for (const item of this.hits) this.remember(item)
    }
  }
  get activity() {
    return this.recent
  }
  get count() {
    return this.mesh.count
  }
  update(time: number, focus?: Machine) {
    this.recent.length = 0
    for (const pose of this.rig.poses) pose(time, this.film, focus)
    const lo = lowerBound(this.hits, time - 2.1),
      hi = lowerBound(this.hits, time + 1.3)
    let index = 0
    const { pos, velocity, stretch, mesh } = this
    for (let i = lo; i < hi; i++) {
      const hit = this.hits[i],
        age = time - hit.time,
        lane = hit.travel ?? hit.lane

      if (index >= 1024 || !trace(lane, age, pos, velocity)) continue
      const radius = lane.radius
      this.matrix.compose(pos, this.neutral, stretch.setScalar(radius))
      mesh.setMatrixAt(index, this.matrix)
      const flash = decay(age, 19)
      mesh.setColorAt(index, this.tint.copy(this.white).multiplyScalar(0.81 + flash * 0.19))
      if (this.recent.length < 32) this.recent.push({ machine: hit.machine, point: pos.clone(), age })
      index++
    }
    mesh.count = index
    if (index) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
    for (const lane of this.all) {
      const items = this.byLane.get(lane)
      const hit = items?.[lowerBound(items, time + 1e-7) - 1]
      lane.animate?.(hit ? time - hit.time : 100, hit?.velocity ?? 0, time, hit?.duration ?? 0)
      for (const echo of lane.echoes ?? []) {
        const event = items?.[lowerBound(items, time - echo.delay + 1e-7) - 1]
        echo.move(event ? time - echo.delay - event.time : 100, event?.velocity ?? 0)
      }
    }
  }
}
type Ranged = { machine: Machine; point: Vec; age: number }
