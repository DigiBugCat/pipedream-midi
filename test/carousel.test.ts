import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { MeshStandardMaterial, PerspectiveCamera, Scene, Vector2 } from 'three'
import { filmScore } from '../src/music/film'
import { readMidi } from '../src/music/midi'
import type { Score, Strike } from '../src/music/score'
import { Director } from '../src/scene/director'
import { marimba } from '../src/scene/marimba'
import { drumLane, makeRig, maxLiveHits, Motion } from '../src/scene/motion'
import { percussion } from '../src/scene/percussion'
import { chimes, pipeOrgan } from '../src/scene/pipes'
import { pickStrike } from '../src/scene/play'
import { triples } from '../src/scene/triples'
import { up, V, Workshop } from '../src/scene/workshop'

const film = filmScore()
const live: Score = { ...film, kind: 'midi', notes: [] }
const pitches = [42, 46, 56, 76, 77]
const rig = makeRig()
const shop = new Workshop()
triples(shop, rig)
triples(shop, rig, true)
percussion(shop, rig)
marimba(shop, rig)
chimes(shop, rig)
pipeOrgan(shop, rig)
const motion = new Motion(rig, new Scene(), new MeshStandardMaterial())
const lane = (pitch: number) => rig.lanes.kit[drumLane(pitch)]
const note = (pitch: number, time: number): Strike => ({
  machine: 'kit',
  pitch,
  time,
  velocity: 1,
  program: 0,
  duration: 0.12,
  channel: 9,
})

function checkContact(pitch: number) {
  const { pick, radius, fixture } = lane(pitch)
  assert.ok(pick && fixture)
  const ball = motion.activity.find(
    (b) => b.machine === 'kit' && b.age === 0 && b.point.distanceTo(pick) < 1e-8,
  )
  assert.ok(ball, 'missed moving pad for pitch ' + pitch)
  // Also check against the physical fixture, independent of the computed pick.
  const p = fixture.worldToLocal(ball.point.clone().addScaledVector(up, -radius))
  const index = drumLane(pitch)
  if (index < 10) {
    const distance = Math.hypot(p.x, p.z)
    const r = index === 8 ? 0.348 : 0.438
    // The cymbal slopes down to its rim. Strike the outside of the bow,
    // clear of the center post, at the actual height of the lathed brass.
    const height = 0.004 * r + ((r - distance) * (0.066 - 0.004)) / (1 - 0.52)
    assert.ok(distance > 0.52 * r && distance < r && Math.abs(p.y - height) < 0.007)
  } else if (index === 12)
    assert.ok(Math.abs(p.x) < 0.1 && Math.abs(p.z) < 0.35 && Math.abs(p.y - 0.1) < 0.02)
  else assert.ok(Math.abs(p.x) < 0.119 && Math.abs(p.z) < 0.35 && Math.abs(p.y - 0.075) < 0.01)
}

function sample(time: number) {
  motion.update(time)
  return {
    pads: pitches.map((pitch) => lane(pitch).pick!.toArray()),
    balls: motion.activity.map((b) => b.point.toArray()),
  }
}

test('film and MIDI hit every moving fixture on the beat, even after live play and shutter resampling', () => {
  for (const score of [film, readMidi(readFileSync('public/Clockwork-Overture.mid'))]) {
    motion.load(score)
    const hits = score.notes.filter((n) => n.machine === 'kit' && lane(n.pitch).fixture)
    assert.equal(new Set(hits.map((n) => drumLane(n.pitch))).size, 5)
    const rest = sample(0).pads
    const ready = sample(hits[0].time - 0.01).pads
    assert.notDeepEqual(ready, rest)
    assert.ok(motion.activity.some((b) => b.machine === 'kit' && Math.abs(b.age + 0.01) < 1e-8))
    const frames = hits.map(({ pitch, time }) => {
      const frame = sample(time)
      checkContact(pitch)
      return frame
    })
    assert.deepEqual(frames[0].pads, ready)
    motion.load(live)
    motion.strike(note(56, 0))
    motion.update(0.3)
    motion.load(score)
    // Offline export visits both sides of a frame before its center.
    for (let i = hits.length - 1; i >= 0; i--) {
      const t = hits[i].time
      for (const fraction of [-0.4, 0.4, 0.2, -0.2]) motion.update(t + (fraction * 0.49) / 30)
      assert.deepEqual(sample(t), frames[i])
    }
  }
})

test('a live hit starts at contact and keeps its own return arc through later turns and retriggers', () => {
  motion.load(live)
  const rest = sample(0).pads
  motion.strike(note(36, 0))
  motion.strike(note(76, 1))
  assert.deepEqual(sample(0.999), { pads: rest, balls: [] })
  assert.deepEqual(sample(1).pads, rest)
  checkContact(76)
  assert.deepEqual(sample(1.01).pads, rest)
  const returning = sample(1.27).balls[0]
  const turning = sample(1.15).pads
  assert.notDeepEqual(turning, rest)
  motion.update(1.05) // Device events need not land on the last rendered frame.
  motion.strike(note(76, 1.15))
  motion.strike(note(77, 1.15))
  motion.strike(note(56, 1.14)) // A late port is clamped to the preceding time.
  assert.deepEqual(sample(1.15).pads, turning)
  for (const pitch of [76, 77, 56]) checkContact(pitch)
  assert.deepEqual(sample(1.27).balls[0], returning)
  assert.deepEqual(sample(2), sample(8))
  motion.load(live)
  assert.deepEqual(sample(0).pads, rest)
})

test('rapid live strokes blend continuously and are independent of sampling order', () => {
  motion.load(live)
  const hits = Array.from({ length: 48 }, (_, i) => note(pitches[i % pitches.length], 1 + i * 0.04))
  const frames = hits.map((hit) => {
    motion.strike(hit)
    const frame = sample(hit.time)
    checkContact(hit.pitch)
    return frame
  })
  motion.load(live)
  for (const hit of hits) motion.strike(hit)
  for (let i = hits.length - 1; i >= 0; i--) {
    const t = hits[i].time
    assert.deepEqual(sample(t), frames[i])
    const here = lane(42).pick!.clone()
    motion.update(t - 0.001)
    const before = lane(42).pick!.clone()
    motion.update(t + 0.001)
    const after = lane(42).pick!
    assert.ok(after.distanceTo(before) < 0.022, 'stand moved too fast')
    assert.ok(before.lerp(after, 0.5).distanceTo(here) < 0.0001, 'stand jumped or stopped abruptly')
  }
})

test('trimming a long roll preserves turns already underway at the oldest retained hits', () => {
  motion.load(live)
  for (let i = 0; i <= 2 * maxLiveHits; i++) motion.strike(note(76, i * 0.04))
  for (const i of [maxLiveHits + 4, 2 * maxLiveHits]) {
    motion.update(i * 0.04)
    checkContact(76)
  }
})

test('tapping rotating cymbals, cowbell and individual woodblocks selects their own pitches', () => {
  const shot = new Director(film).shot(0, 'kit', 16 / 9)
  const camera = new PerspectiveCamera(shot.fov, 16 / 9, 0.065, 72)
  camera.position.copy(shot.eye)
  camera.lookAt(shot.target)
  camera.updateMatrixWorld(true)
  motion.load(live)
  for (const [i, pitch] of pitches.entries()) motion.strike(note(pitch, i * 0.4))
  for (let i = 0; i <= 64; i++) {
    motion.update(i / 30)
    for (const pitch of pitches) {
      const fixture = lane(pitch).fixture!
      const tip = pitch < 50 ? V(0.26, 0.025, 0) : V(0, pitch === 56 ? 0.12 : 0.074, 0.26)
      for (const local of [V(), tip]) {
        const p = fixture.localToWorld(local).project(camera)
        assert.deepEqual(pickStrike(rig, camera, new Vector2(p.x, p.y), false), { machine: 'kit', pitch })
      }
    }
  }
})
