import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Workshop, V } from '../src/scene/workshop'
import {
  makeRig,
  arrange,
  trace,
  ringOpening,
  chimeDrop,
  drumLane,
  scoreWheel,
  type Lane,
} from '../src/scene/motion'
import { marimba } from '../src/scene/marimba'
import { triples } from '../src/scene/triples'
import { chimes, pipeOrgan } from '../src/scene/pipes'
import { percussion, railSpeed, railPositions } from '../src/scene/percussion'
import { filmScore } from '../src/music/film'
import { readMidi } from '../src/music/midi'
import { machineIds } from '../src/music/score'

const w = new Workshop(),
  rig = makeRig()
triples(w, rig)
triples(w, rig, true)
marimba(w, rig)
percussion(w, rig)
chimes(w, rig)
pipeOrgan(w, rig)
const film = filmScore()
const routed = arrange(film, rig)
rig.prepare.forEach((f) => f(routed, true))

test('the assembled machine has a physical target and a two-sided return path for every note', () => {
  const point = V(),
    velocity = V()
  for (const machine of machineIds) {
    const lanes = rig.lanes[machine]
    assert.ok(lanes.length)
    for (const lane of lanes) {
      assert.ok(lane.path[0].t < 0 && lane.path.at(-1)!.t > 0)
      assert.equal(trace(lane, lane.path[0].t - 0.002, point, velocity), false)
      assert.equal(trace(lane, lane.path.at(-1)!.t + 0.002, point, velocity), false)
      const note = lane.path.find((c) => c.t === 0)!
      assert.ok(note)
      assert.ok(trace(lane, 0, point, velocity))
      assert.ok(velocity.y < 0)
      assert.ok(point.distanceTo(note.p) < 1e-7)
      for (let i = 0; i < lane.path.length; i++) {
        const contact = lane.path[i]
        if (i) assert.ok(contact.t > lane.path[i - 1].t)
        assert.ok(trace(lane, contact.t, point, velocity))
        assert.ok(point.distanceTo(contact.p) < 1e-7)
        assert.ok(Number.isFinite(velocity.length()))
      }
    }
  }
  assert.equal(drumLane(36), 0)
  assert.equal(drumLane(38), 1)
  for (let i = 0; i < 128; i++) assert.ok(rig.lanes.kit[drumLane(i)])
})
test('the opening C2 selects the right course, and both triple banks have distinct pitch assignments', () => {
  assert.equal(routed[0].ordinal, 9)
  assert.deepEqual(
    routed[0].lane.path.slice(2, 5).map((e) => e.t),
    [0, 0.399, 0.592],
  )
  for (const id of ['large', 'small']) {
    const notes = routed.filter((n) => n.machine === id)
    const keys = new Set(notes.map((n) => n.pitch))
    const used = new Set(notes.map((n) => n.ordinal))
    assert.equal(keys.size, used.size)
  }
})
test('the hoist and hinges finish moving before any strike', () => {
  for (const n of routed) {
    if (n.machine === 'bells') assert.equal(chimeDrop(n.time, true), 1)
    if (n.machine === 'marimba') assert.equal(ringOpening(n.time, true), 1)
  }
  for (const t of [0, 28, 150, 2000]) {
    assert.equal(chimeDrop(t, false), 1)
    assert.equal(ringOpening(t, false), 1)
  }
})
function checkSpacing(routed: ReturnType<typeof arrange>) {
  const point = V(),
    other = V(),
    velocity = V()
  let samples = 0
  for (let i = 0; i < routed.length; i++) {
    const a = routed[i],
      lane = a.travel ?? a.lane
    const last = a.time + lane.path.at(-2)!.t
    for (let j = i + 1; j < routed.length && routed[j].time < last + 1.2; j++) {
      const b = routed[j],
        next = b.travel ?? b.lane
      const start = Math.max(a.time + lane.path[1].t, b.time + next.path[1].t)
      const end = Math.min(last, b.time + next.path.at(-2)!.t)
      const threshold = (lane.radius + next.radius) ** 2
      for (let time = start; time < end; time += 1 / 240) {
        trace(lane, time - a.time, point, velocity)
        trace(next, time - b.time, other, velocity)
        samples++
        if (point.distanceToSquared(other) < threshold)
          assert.fail(a.machine + ' and ' + b.machine + ' overlap at ' + time.toFixed(4) + 's')
      }
    }
  }
  return samples
}
test('the supplied performance keeps bearings apart between their two funnel lips', () => {
  assert.ok(checkSpacing(routed) > 1e6)
})
test('the MIDI performance keeps complete flights separate, including the rolling rail', () => {
  const score = readMidi(readFileSync('public/Clockwork-Overture.mid'))
  const hits = arrange(score, rig)
  rig.prepare.forEach((f) => f(hits, false))
  assert.ok(checkSpacing(hits) > 500000)
})
test('rewinding and changing playback order never changes strike positions', () => {
  const score = readMidi(readFileSync('public/Clockwork-Overture.mid'))
  const requests = arrange(score, rig)
  const point = V(),
    velocity = V()
  const order = requests.map((n) => {
    const path = n.travel ?? n.lane
    trace(path, 0, point, velocity)
    return point.toArray()
  })
  requests.reverse().forEach((n, i) => {
    const path = n.travel ?? n.lane
    trace(path, 0.12, point, velocity)
    trace(path, 0, point, velocity)
    assert.deepEqual(point.toArray(), order.at(-i - 1))
  })
})
test('piano programs play keys of the right pitch class, including simultaneous octaves', () => {
  const pitches = [0, 12, 24, 35, 36, 37, 39, 40, 48, 51, 55, 60, 63, 72, 80, 96, 110, 127]
  const score = {
    ...film,
    kind: 'midi' as const,
    notes: pitches.map((pitch) => ({ ...film.notes[0], machine: 'marimba' as const, pitch, program: 0 })),
  }
  for (const note of arrange(score, rig)) assert.equal(note.ordinal % 12, note.pitch % 12)
  const chord = arrange(
    { ...score, notes: score.notes.filter((n) => [36, 48, 60, 72].includes(n.pitch)) },
    rig,
  )
  assert.equal(new Set(chord.map((n) => n.ordinal)).size, 4)
  arrange(film, rig)
})

import { PerspectiveCamera, Vector2 } from 'three'
import { Director } from '../src/scene/director'
import { pickStrike } from '../src/scene/play'
test('live picking reprojects each instrument into a playable pitch on its own camera', () => {
  const director = new Director(film)
  for (const machine of machineIds) {
    const pose = director.shot(0, machine, 16 / 9)
    const camera = new PerspectiveCamera(pose.fov, 16 / 9, 0.065, 72)
    camera.position.copy(pose.eye)
    camera.lookAt(pose.target)
    camera.updateMatrixWorld(true)
    const lanes = rig.lanes[machine]
    let selected = 0
    for (const lane of lanes) {
      const p = lane.path
        .find((a) => a.t === 0)!
        .p.clone()
        .project(camera)
      const target = pickStrike(rig, camera, new Vector2(p.x, p.y), false)
      if (target?.machine === machine && target.pitch >= 0 && target.pitch < 128) selected++
    }
    assert.ok(
      selected >= lanes.length * 0.78,
      machine + ' had only ' + selected + ' accessible targets out of ' + lanes.length,
    )
  }
})

import { fitRoom } from '../src/scene/camera'

test('a full manual orbit cannot put the camera behind the service pipes', () => {
  const target = V(-1, 2.8, 0)
  for (let i = 0; i < 125; i++) {
    const raw = { eye: V(Math.cos(i * 0.05) * 22, 11.95, Math.sin(i * 0.05) * 22), target, fov: 39 }
    const shot = fitRoom(raw)
    assert.ok(Math.abs(shot.eye.x) < 11)
    assert.ok(shot.eye.z > -8.05)
    assert.ok(shot.eye.z < 20)
    assert.ok(shot.fov >= 39 && shot.fov <= 95)
    const look = shot.eye.clone().sub(target).normalize()
    assert.ok(look.dot(raw.eye.clone().sub(target).normalize()) > 0.99999)
  }
})

test('a gold bar, a triple pad and a moving rail block all give the ball a visible second arc', () => {
  function rise(lane: Lane, contact: number) {
    const a = lane.path[contact],
      b = lane.path[contact + 1]
    const dt = b.t - a.t,
      g = a.gravity ?? 24
    const apex = dt / 2 + (b.p.y - a.p.y) / (g * dt)
    assert.ok(apex > 0 && apex < dt)
    const point = V(),
      speed = V()
    trace(lane, a.t + apex, point, speed)
    assert.ok(Math.abs(speed.y) < 1e-7)
    return point.y - a.p.y
  }
  for (const lane of rig.lanes.marimba) {
    assert.equal(lane.path[1].t, -0.905)
    assert.equal(lane.path[3].t, 0.711)
    const height = rise(lane, 2)
    assert.ok(height > 1.45 && height < 1.7)
    assert.ok(height > lane.radius * 10)
  }
  for (const lane of [...rig.lanes.large, ...rig.lanes.small]) {
    assert.ok(Math.abs(lane.path[5].t - lane.path[4].t - 0.43) < 1e-9)
    assert.ok(rise(lane, 4) > 4 * lane.radius)
  }
  const rail = routed.find((n) => n.machine === 'rail')!
  const lane = rail.travel ?? rail.lane
  assert.ok(rise(lane, 2) > 0.28)
  assert.ok(lane.path[3].p.z - lane.path[2].p.z > 1.4, 'drain must be past the ends of the moving bars')
})

test('rail chords reserve one moving carrier per hit and dense clusters switch to the fixed rack', () => {
  const chord = Array.from({ length: 14 }, (_, ordinal) => ({ ordinal, time: 2 }))
  const roll = chord.map((n, i) => ({ ...n, time: n.time + i * 0.032, ordinal: 13 - i }))
  for (const notes of [chord, roll]) {
    const positions = railPositions(notes)!
    assert.equal(positions.length, notes.length)
    for (let i = 0; i < positions.length; i++) {
      assert.ok(Math.abs(positions[i]) <= 3.155)
      if (i) {
        const separation = positions[i] - positions[i - 1] + railSpeed * (notes[i].time - notes[i - 1].time)
        assert.ok(separation > 0.295)
      }
    }
  }
  assert.equal(railPositions([...chord, ...chord]), undefined)
})

test('the wheel distinguishes rosewood bars, metal bars and stacked piano keys', () => {
  const wheel = (programs: number[]) =>
    scoreWheel({
      ...film,
      kind: 'midi',
      notes: programs.map((program) => ({
        ...film.notes[0],
        machine: 'marimba' as const,
        program,
      })),
    })
  assert.equal(scoreWheel(film), 'vibraphone')
  assert.equal(wheel([12]), 'marimba')
  assert.equal(wheel([11]), 'vibraphone')
  assert.equal(wheel([12, 11]), 'vibraphone')
  assert.equal(wheel([11, 0, 12]), 'piano')
})
