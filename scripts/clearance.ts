// Optional, slower check of the real stage meshes. The fast tests already
// compare bearings with each other. This catches paths that cut through
// a neighboring drum, a passing rail carrier or a deployed return pipe.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { filmScore } from '../src/music/film'
import { readMidi } from '../src/music/midi'
import { midiCues } from '../src/music/cues'
import { lowerBound, type Score } from '../src/music/score'
import { drumPad, secondString } from '../src/music/contacts'
import { makeRig, Motion, trace, type Routed } from '../src/scene/motion'
import { room } from '../src/scene/room'
import { triples } from '../src/scene/triples'
import { percussion } from '../src/scene/percussion'
import { marimba } from '../src/scene/marimba'
import { chimes, pipeOrgan } from '../src/scene/pipes'
import { Workshop, V, patina as P, type Paint, type Joint, type Vec } from '../src/scene/workshop'

const hz = Number(process.argv[2] ?? 240)
if (!Number.isInteger(hz) || hz < 1) throw Error('Choose a positive integer sampling rate.')
const rig = makeRig()
const ball = new T.Sphere()
const triangle = new T.Triangle()
const nearest = V(),
  speed = V()
const matrix = new T.Matrix4()

class Surface {
  readonly box = new T.Box3()
  readonly vertices: Vec[] = []
  last = -1

  constructor(
    readonly joint: Joint,
    readonly shape: T.BufferGeometry,
    readonly paint: Paint,
    readonly local: T.Matrix4,
  ) {
    if (!shape.boundingBox) shape.computeBoundingBox()
    this.box.copy(shape.boundingBox!).applyMatrix4(local)
  }

  intersects(frame: number) {
    // Cache the triangle vertices in world space. Some of the meshes have
    // different horizontal and vertical scales, so a local sphere won't do.
    if (this.last < 0 || (this.joint.moving && this.last !== frame)) {
      matrix.multiplyMatrices(this.joint.matrixWorld, this.local)
      const { position } = this.shape.attributes
      for (let i = 0; i < position.count; i++)
        (this.vertices[i] ??= V()).fromBufferAttribute(position, i).applyMatrix4(matrix)
      this.last = frame
    }
    const indices = this.shape.index?.array
    const count = indices?.length ?? this.vertices.length
    for (let i = 0; i < count; i += 3) {
      triangle.a = this.vertices[indices?.[i] ?? i]
      triangle.b = this.vertices[indices?.[i + 1] ?? i + 1]
      triangle.c = this.vertices[indices?.[i + 2] ?? i + 2]
      if (ball.containsPoint(triangle.closestPointToPoint(ball.center, nearest))) return true
    }
    return false
  }
}

type Group = { joint: Joint; box: T.Box3; parts: Surface[]; localBall: T.Sphere }
const groups = new Map<Joint, Group>()
class Inspector extends Workshop {
  override place(
    joint: Joint,
    shape: T.BufferGeometry,
    paint: Paint,
    at: Vec,
    q = new T.Quaternion(),
    scale = V(1, 1, 1),
  ) {
    const surface = new Surface(joint, shape, paint, new T.Matrix4().compose(at, q, scale))
    if (!groups.has(joint))
      groups.set(joint, { joint, box: new T.Box3(), parts: [], localBall: new T.Sphere() })
    const group = groups.get(joint)!
    group.parts.push(surface)
    group.box.union(surface.box)
  }
}
const w = new Inspector()
room(w)
triples(w, rig)
triples(w, rig, true)
percussion(w, rig)
marimba(w, rig)
chimes(w, rig)
pipeOrgan(w, rig)
const motion = new Motion(rig, new T.Scene(), new T.MeshStandardMaterial())
let hits: Routed[] = []
rig.prepare.push((events) => {
  hits = events
})

// A uniform grid for the thousands of static components. Recompute just
// the compact bounds of moving joints each step, including the whole hoist.
const grid = new Map<number, Surface[]>()
const cell = (x: number, y: number, z: number) => Math.floor(x) + 128 * (Math.floor(y) + 128 * Math.floor(z))
const moving: Group[] = []
w.root.updateMatrixWorld(true)
for (const group of groups.values()) {
  if (group.joint.moving) {
    group.box.getBoundingSphere(group.localBall)
    moving.push(group)
    continue
  }
  for (const part of group.parts) {
    part.box.applyMatrix4(part.joint.matrixWorld)
    // Every bearing radius is smaller than 0.16. Expand only the grid
    // coverage, keeping the real bounds for the narrow-phase scan.
    const { min, max } = part.box.clone().expandByScalar(0.16)
    for (let x = Math.floor(min.x); x <= max.x; x++)
      for (let y = Math.floor(min.y); y <= max.y; y++)
        for (let z = Math.floor(min.z); z <= max.z; z++) {
          const id = cell(x, y, z)
          if (!grid.has(id)) grid.set(id, [])
          grid.get(id)!.push(part)
        }
  }
}
const bounds = moving.map(() => new T.Sphere())
const surfaceBox = new T.Box3()
function expected(hit: Routed, age: number, p: Paint) {
  const near = (time: number) => Math.abs(age - time) < 0.018
  switch (hit.machine) {
    case 'small':
    case 'large':
      return (p === P.gold && (near(0) || near(secondString))) || (p === P.rawhide && near(drumPad))
    case 'kit':
      return near(0) && (p === P.skin || p === P.bronze || p === P.brass || p === P.gold || p === P.walnut)
    case 'rail':
      return near(0) && (p === P.rosewood || p === P.brass)
    case 'marimba':
      return near(0) && (p === P.gold || p === P.rosewood || p === P.ebony || p === P.porcelain)
    case 'bells':
    case 'organ':
      return near(0) && p === P.gold
  }
}

let frame = 0
function check(score: Score, label: string) {
  motion.load(score)
  let samples = 0
  const failures = new Map<number, string>()
  for (let step = 0; step <= Math.ceil(score.duration * hz); step++) {
    const time = step / hz
    frame++
    motion.update(time)
    w.root.updateMatrixWorld(true)
    for (let k = 0; k < moving.length; k++)
      bounds[k].copy(moving[k].localBall).applyMatrix4(moving[k].joint.matrixWorld)
    for (let i = lowerBound(hits, time - 2.1); i < hits.length && hits[i].time <= time + 1.3; i++) {
      const hit = hits[i]
      const lane = hit.travel ?? hit.lane,
        age = time - hit.time
      if (age < lane.path[1].t || age > lane.path.at(-2)!.t) continue
      samples++
      if (lane.radius > 0.16) throw Error('Increase the grid margin to fit the largest bearing.')
      ball.radius = lane.radius
      trace(lane, age, ball.center, speed)
      const test = (part: Surface) => {
        const box = part.joint.moving
          ? surfaceBox.copy(part.box).applyMatrix4(part.joint.matrixWorld)
          : part.box
        if (!ball.intersectsBox(box) || expected(hit, age, part.paint) || !part.intersects(frame)) return
        if (failures.has(i)) return
        const name = Object.keys(P).find((k) => P[k as keyof typeof P] === part.paint)
        failures.set(
          i,
          hit.machine +
            ' ' +
            hit.ordinal +
            ' at ' +
            time.toFixed(4) +
            's touched ' +
            name +
            ' ' +
            part.shape.type,
        )
      }
      const p = ball.center
      for (const part of grid.get(cell(p.x, p.y, p.z)) ?? []) test(part)
      for (let k = 0; k < moving.length; k++) {
        if (!ball.intersectsSphere(bounds[k]) || moving[k].joint.matrixWorld.determinant() < 1e-10) continue
        for (const part of moving[k].parts) test(part)
      }
    }
  }
  console.log(
    label,
    '·',
    samples.toLocaleString('en-US'),
    'positions at',
    hz,
    'Hz ·',
    failures.size,
    'unexpected contacts',
  )
  if (failures.size) {
    console.error([...failures.values()].slice(0, 12).join('\n'))
    process.exitCode = 1
  }
}
const film = filmScore()
check(film, 'Pipe Dream')
check({ ...readMidi(midiCues(film)), reconstructContacts: true, duration: film.duration }, 'MIDI remix')
check(readMidi(readFileSync('public/Clockwork-Overture.mid')), 'Clockwork Overture')
