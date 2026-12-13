import assert from 'node:assert/strict'
import test from 'node:test'
import { filmScore } from '../src/music/film'
import type { Machine } from '../src/music/score'

const score = filmScore()
const on = (machine: Machine) => score.notes.filter((n) => n.machine === machine)

test('the film plays its recording and has a seekable cue sheet for all six instruments', () => {
  assert.equal(score.kind, 'film')
  assert.equal(score.title, 'Pipe Dream')
  assert.equal(score.artist, 'Animusic')
  assert.equal(score.duration, 203.04)
  assert.deepEqual(score.parts, [])
  assert.deepEqual(score.messages, [])
  assert.equal(score.tempos.at(-1)?.bpm, 148)
  assert.deepEqual(
    new Set(score.notes.map((n) => n.machine)),
    new Set(['large', 'small', 'kit', 'marimba', 'bells', 'rail']),
  )

  let previous = 0
  const last = new Map<string, number>()
  for (const n of score.notes) {
    assert.ok(previous <= n.time && n.duration > 0 && n.time + n.duration <= score.duration)
    if (previous >= 15) assert.ok(n.time - previous < 1.1, `gap in the cue sheet after ${previous}`)
    assert.ok(n.velocity > 0 && n.velocity <= 1)
    assert.ok(Number.isInteger(n.pitch) && n.pitch >= 0 && n.pitch <= 127)
    assert.equal(n.channel === 9, n.machine === 'kit')
    const key = n.machine + '/' + n.pitch
    assert.ok(n.time - (last.get(key) ?? -1) > 0.065, `overlapping bearings on ${key} at ${n.time}`)
    last.set(key, n.time)
    previous = n.time
  }
})

test('the opening launches one bearing for both plucks and the pad', () => {
  const opening = score.notes.filter((n) => n.time < 15)
  assert.ok(opening.every((n) => n.machine === 'large'))
  assert.deepEqual(
    opening.map((n) => n.pitch),
    [36, 36, 36, 48, 36, 48, 46],
  )
  assert.deepEqual(
    opening.slice(0, 3).map((n) => n.time),
    [2.785, 5.845, 8.765],
  )
  assert.deepEqual([...new Set(on('small').map((n) => n.pitch))].sort(), [55, 57, 58, 62])
  assert.ok(Math.abs(on('small')[0].time - 28.01) < 0.03)
})

test('the drum entrance, bell break and rail handoff follow the recording', () => {
  const kit = on('kit')
  assert.ok(Math.abs(kit[0].time - 42.1) < 0.03)
  assert.deepEqual(
    kit.slice(2, 9).map((n) => n.pitch),
    [47, 50, 48, 47, 45, 43, 41],
  )
  assert.ok(Math.abs(on('marimba')[0].time - 69.05) < 0.03)
  assert.ok(!kit.some((n) => n.time > 119.2 && n.time < 132))
  const bells = on('bells')
  assert.deepEqual(
    bells.map((n) => n.pitch),
    [79, 82, 81, 86, 84, 81, 79, 81, 82],
  )
  assert.ok(Math.abs(bells[0].time - 119.12) < 0.03)
  assert.ok(Math.abs(bells.at(-1)!.time - on('rail')[0].time) < 0.03)
})

test('the paired woodblocks and triplet tom fill keep their distinct attacks', () => {
  const blocks = on('kit').filter((n) => n.time > 48.7 && n.time < 49.3)
  assert.deepEqual(
    blocks.map((n) => n.pitch),
    [77, 76, 77],
  )
  const toms = on('kit').filter((n) => n.time > 50.1 && n.time < 50.95)
  assert.deepEqual(
    toms.map((n) => n.pitch),
    [50, 45, 48, 47, 50, 45],
  )
  const triplet = 60 / 148 / 3
  toms.forEach((n, i) => assert.ok(Math.abs(n.time - toms[0].time - i * triplet) < 0.02))
})

test('the ring keeps a sixteenth-note pulse and the rolling rail changes speed', () => {
  const run = on('marimba').filter((n) => n.time > 112.57 && n.time < 119.17)
  assert.equal(run.length, 65)
  run.forEach((n, i) => assert.ok(Math.abs(n.time - run[0].time - (i * 15) / 148) < 0.025))
  const roll = on('rail').filter((n) => n.time > 148 && n.time < 150)
  assert.equal(roll.length, 8)
  assert.ok(roll.every((n) => n.pitch === 70))
  assert.ok(roll[1].time - roll[0].time > 0.3)
  assert.ok(roll[4].time - roll[3].time < 0.18)
  assert.ok(roll[7].time - roll[6].time > 0.3)
})

test('the ring plays chords and the final bearings have time to drain', () => {
  const chord = on('marimba').filter((n) => Math.abs(n.time - 171.02) < 0.04)
  assert.deepEqual(
    chord.map((n) => n.pitch),
    [63, 72],
  )
  const ending = score.notes.filter((n) => n.time > 196.9)
  assert.deepEqual(new Set(ending.map((n) => n.machine)), new Set(['kit', 'large', 'marimba', 'rail']))
  assert.ok(ending.every((n) => n.time < 197))
})
