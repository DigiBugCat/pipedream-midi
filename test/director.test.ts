import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { filmScore } from '../src/music/film'
import { readMidi } from '../src/music/midi'
import { machineIds, type Machine, type Score, type Strike } from '../src/music/score'
import { Director, type Shot } from '../src/scene/director'
import { marimba } from '../src/scene/marimba'
import { arrange, makeRig, trace, type Lane } from '../src/scene/motion'
import { percussion } from '../src/scene/percussion'
import { chimes, pipeOrgan } from '../src/scene/pipes'
import { triples } from '../src/scene/triples'
import { Workshop } from '../src/scene/workshop'

const landscape = 16 / 9
const phone = 390 / 844
const empty: Score = {
  title: '',
  artist: '',
  kind: 'midi',
  duration: 203.04,
  notes: [],
  messages: [],
  parts: [],
  tempos: [],
}
const score = filmScore()
const film = new Director(score)
const midi = new Director(empty)
const cuts = [
  37.738, 42.442, 54.755, 67.434, 93.193, 96.263, 97.631, 102.703, 104.104, 113.48, 134.301, 154.788, 165.165,
  171.038, 174.474, 177.744, 190.09,
]

function strike(machine: Machine, time: number): Strike {
  return { machine, time, duration: 0.25, pitch: 60, channel: 0, velocity: 0.8, program: 0 }
}

// Sample the real arcs, including every rebound but excluding the hidden
// sections inside the funnels. The test follows changes to the physical layout.
const rig = makeRig()
const shop = new Workshop()
triples(shop, rig)
triples(shop, rig, true)
marimba(shop, rig)
percussion(shop, rig)
chimes(shop, rig)
pipeOrgan(shop, rig)

type Sample = { center: Vector3; radius: number }
function samples(lane: Lane) {
  const result: (Sample & { age: number })[] = []
  const velocity = new Vector3()
  const { path, radius } = lane
  for (let i = 1; i < path.length - 2; i++) {
    for (let step = 0; step <= 12; step++) {
      const time = path[i].t + ((path[i + 1].t - path[i].t) * step) / 12
      const center = new Vector3()
      trace(lane, time, center, velocity)
      result.push({ center, radius, age: time })
    }
  }
  return result
}

const action = {} as Record<Machine, Sample[]>
for (const id of machineIds) action[id] = rig.lanes[id].flatMap(samples)

// Piano chords launch off-center and land at different radii on black and white keys.
const chord = rig.lanes.marimba.map((_, i) => ({ ...strike('marimba', 1.12), pitch: 36 + i, velocity: 1 }))
for (const hit of arrange({ ...empty, notes: chord }, rig)) {
  action.marimba.push(...samples(hit.travel ?? hit.lane))
}

// Preparing the film restores the gold bars and routes the moving percussion targets.
const filmNotes = arrange(score, rig)
for (const prepare of rig.prepare) prepare(filmNotes, true)

function cameraFor(shot: Shot, aspect: number) {
  const camera = new PerspectiveCamera(shot.fov, aspect, 0.065, 72)
  camera.position.copy(shot.eye)
  camera.lookAt(shot.target)
  camera.updateMatrixWorld()
  return camera
}

function inView(shot: Shot, aspect: number, balls: Sample[]) {
  const camera = cameraFor(shot, aspect)
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const { planes } = new Frustum().setFromProjectionMatrix(matrix)
  for (const { center, radius } of balls) {
    for (const plane of planes) {
      if (plane.distanceToPoint(center) < radius) {
        assert.fail(`Ball at ${center.toArray()} clipped from ${shot.eye.toArray()} at aspect ${aspect}`)
      }
    }
  }
}

test('film holds the first take, introduces the gold triple, and cuts on the source edits', () => {
  const at = (t: number) => film.shot(t, 'auto', landscape)
  assert.deepEqual(at(0), at(25))
  assert.deepEqual(at(33.5), at(37))
  assert.ok(at(35).target.x > at(24).target.x + 3)
  assert.deepEqual(at(0), at(-0.5))
  assert.deepEqual(at(203), at(206))
  const observed: number[] = []
  let prev = at(0)
  for (let frame = 1; frame <= 203 * 60; frame++) {
    const t = frame / 60
    const shot = at(t)
    const { x, y, z } = shot.eye
    assert.ok(Math.abs(x) < 10.8 && y > 1 && y < 13.5 && z > -8 && z < 11.7, `eye outside the room at ${t}`)
    assert.ok(shot.target.distanceTo(shot.eye) > 1)
    assert.ok(shot.fov > 20 && shot.fov < 70)
    const step = shot.eye.distanceTo(prev.eye)
    if (step > 1) observed.push(frame)
    else {
      assert.ok(step < 0.15 && shot.target.distanceTo(prev.target) < 0.15, `camera jump at ${t}`)
      assert.ok(Math.abs(shot.fov - prev.fov) < 0.3, `lens jump at ${t}`)
    }
    prev = shot
  }
  assert.deepEqual(
    observed,
    cuts.map((t) => Math.ceil(t * 60)),
  )
})

test('film keeps the fountain in view while turning around it, including on a phone', () => {
  for (const aspect of [landscape, 1, phone]) {
    for (let frame = 159 * 60; frame <= 165 * 60; frame++) {
      inView(film.shot(frame / 60, 'auto', aspect), aspect, [action.marimba[0]])
    }
  }
  assert.ok(film.shot(159, 'auto', phone).eye.x > 4)
  assert.ok(film.shot(162.7, 'auto', phone).eye.x < -5)
  assert.ok(film.shot(165, 'auto', phone).eye.z > 8)
})

test('the featured strikes fit the film close-ups and the final rail passage', () => {
  for (const note of filmNotes) {
    const { time, machine } = note
    const featured =
      time < 37.738 ||
      (machine === 'kit' && time >= 42.442 && time < 54.755) ||
      (machine === 'marimba' && time >= 97.631 && time < 102.703) ||
      machine === 'bells' ||
      (machine === 'rail' && time >= 190.09)
    if (!featured) continue
    const lane = note.travel ?? note.lane
    const center = new Vector3()
    trace(lane, 0, center, new Vector3())
    for (const aspect of [landscape, phone]) {
      inView(film.shot(time, 'auto', aspect), aspect, [{ center, radius: lane.radius }])
    }
  }
})

test('featured flights stay in shot from launch through both arcs and the return', () => {
  // Only check the part of each flight on screen during its instrument's take.
  // At 51 s the camera passes the kit horn and turns to follow the spinning stand.
  const windows: Partial<Record<Machine, [number, number][]>> = {
    kit: [[42.442, 51]],
    marimba: [
      [67.434, 96.263],
      [97.631, 102.703],
      [104.104, 113.48],
      [159, 165.165],
      [171.038, 174.474],
      [177.744, 203],
    ],
    rail: [
      [134.301, 154.788],
      [165.165, 171.038],
      [174.474, 177.744],
      [190.09, 203],
    ],
  }
  for (const note of filmNotes) {
    const takes = windows[note.machine]
    if (!takes) continue
    for (const ball of samples(note.travel ?? note.lane)) {
      const t = note.time + ball.age
      if (!takes.some(([start, end]) => start <= t && t < end)) continue
      for (const aspect of [landscape, phone]) inView(film.shot(t, 'auto', aspect), aspect, [ball])
    }
  }
})

test('the kit push and fixed view leave room for the whole stand as it turns', () => {
  for (let frame = 44 * 12; frame <= 51 * 12; frame++) {
    const t = frame / 12
    for (const pose of rig.poses) pose(t, true)
    // Include the cymbal edges around the moving contacts, even on idle arms.
    const pads = rig.lanes.kit.flatMap(({ pick }) => (pick ? [{ center: pick, radius: 0.5 }] : []))
    assert.ok(pads.length >= 4)
    for (const aspect of [landscape, phone]) {
      inView(film.shot(t, 'auto', aspect), aspect, pads)
      inView(film.shot(t, 'kit', aspect), aspect, pads)
    }
  }
})

test('locked cameras contain the full run of each instrument across display shapes', () => {
  for (const aspect of [21 / 9, landscape, 4 / 3, 1, 9 / 16, phone]) {
    for (const id of machineIds) {
      const lock = midi.shot(0, id, aspect)
      assert.deepEqual(film.shot(144, id, aspect), lock)
      inView(lock, aspect, action[id])
    }
    for (const director of [film, midi]) {
      const wide = director.shot(2, 'overview', aspect)
      const camera = cameraFor(wide, aspect)
      const strings = new Vector3(-6.95, 2.4, 0.87).project(camera)
      const fountain = new Vector3(0, 2.39, 1.62).project(camera)
      const drums = new Vector3(5.05, 2.5, -5.16).project(camera)
      assert.ok(strings.x < fountain.x && fountain.x < drums.x)
      assert.ok(Math.abs(fountain.x) < 0.18 && fountain.y < drums.y)
      for (const id of machineIds) {
        if (director === film && id === 'organ') continue
        inView(wide, aspect, action[id])
      }
    }
  }
})

test('MIDI solos get moving close-ups, including the first launch, with recurring wide shots', () => {
  for (const machine of machineIds) {
    const notes = Array.from({ length: 140 }, (_, i) => strike(machine, 1.12 + i / 4))
    const director = new Director({ ...empty, notes, duration: 37, tempos: [{ time: 0, bpm: 120 }] })
    for (const aspect of [landscape, phone]) {
      const at = (t: number) => director.shot(t, 'auto', aspect)
      assert.ok(at(0).eye.distanceTo(at(3).eye) > 0.3)
      for (let t = 0; t <= 18; t += 0.125) inView(at(t), aspect, action[machine])
      for (const other of machineIds) inView(at(21), aspect, action[other])
      inView(at(26), aspect, action[machine])
    }
  }
})

test('MIDI dolly paths stay clear of balls playing on other machines', () => {
  const routes = machineIds.flatMap((id) => action[id])
  for (const machine of machineIds) {
    const notes = Array.from({ length: 80 }, (_, i) => strike(machine, 1.12 + i / 4))
    const director = new Director({ ...empty, notes, duration: 22 })
    for (let t = 0; t < 19; t += 0.25) {
      const { eye } = director.shot(t, 'auto', landscape)
      for (const { center, radius } of routes) {
        if (eye.distanceToSquared(center) < (radius + 0.4) ** 2) {
          assert.fail(`${machine} camera enters a flight path at ${t}`)
        }
      }
    }
  }
})

test('a continuous roll still cuts on phrases and adopts the new tempo', () => {
  const notes = Array.from({ length: 960 }, (_, i) => strike('large', 1.12 + 0.02 * i))
  const director = new Director({
    ...empty,
    duration: 21.92,
    notes,
    tempos: [
      { time: 0, bpm: 120 },
      { time: 6, bpm: 90 },
    ],
  })
  const edits: number[] = []
  let prev = director.shot(0, 'auto', landscape)
  for (let i = 1; i <= 21 * 60; i++) {
    const shot = director.shot(i / 60, 'auto', landscape)
    if (shot.eye.distanceTo(prev.eye) > 1) edits.push(i / 60)
    prev = shot
  }
  assert.equal(edits.length, 3)
  // Three four-beat bars at 120 BPM, then two per phrase at 90 BPM.
  assert.ok(Math.abs(edits[0] - (1.12 + 6 - 0.2)) < 0.06)
  assert.ok(Math.abs(edits[1] - edits[0] - (8 * 60) / 90) < 0.06)
})

test('the overture follows the seven exposed parts, even as the tempo changes', () => {
  const file = readFileSync(new URL('../public/Clockwork-Overture.mid', import.meta.url))
  const director = new Director(readMidi(file))
  const solos: Record<Machine, number> = {
    large: 1.2,
    small: 4.1,
    marimba: 6.2,
    rail: 26.2,
    kit: 33.4,
    bells: 37.7,
    organ: 40.8,
  }
  for (const machine of machineIds) {
    const shot = director.shot(solos[machine], 'auto', landscape)
    const lock = director.shot(0, machine, landscape)
    assert.ok(shot.target.distanceTo(lock.target) < 2.3, `missed ${machine} solo`)
    inView(shot, landscape, action[machine])
  }
})

test('shots are independent of seek order, mutations by orbit controls, and long silent gaps', () => {
  assert.deepEqual(midi.shot(14, 'auto', phone), midi.shot(0, 'overview', phone))
  const gap = new Director({
    ...empty,
    duration: 1e7 + 3,
    notes: [strike('large', 1.12), strike('organ', 1e7)],
  })
  inView(gap.shot(1e7 - 0.5, 'auto', phone), phone, action.organ)
  for (const director of [film, gap]) {
    for (const name of ['auto', 'bells'] as const) {
      const original = director.shot(156.9, name, landscape)
      const edited = director.shot(156.9, name, landscape)
      edited.eye.set(0, 0, 0)
      edited.target.set(-5, 2, -6)
      director.shot(187.1, 'auto', phone)
      director.shot(0, 'auto', landscape)
      assert.deepEqual(director.shot(156.9, name, landscape), original)
    }
  }
})
