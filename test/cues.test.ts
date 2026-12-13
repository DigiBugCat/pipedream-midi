import test from 'node:test'
import assert from 'node:assert/strict'
import { midiCues } from '../src/music/cues'
import { readMidi } from '../src/music/midi'
import { filmScore } from '../src/music/film'
import { machineIds } from '../src/music/score'

test('saving and reimporting film cues retains each bearing, pitch, velocity and first impact', () => {
  const source = filmScore()
  const midi = readMidi(midiCues(source), 'Reconstruction.mid')
  assert.equal(midi.parts.length, 6)
  assert.equal(midi.notes.length, source.notes.length)
  for (const station of machineIds) {
    const a = source.notes.filter((n) => n.machine === station),
      b = midi.notes.filter((n) => n.machine === station)
    assert.equal(a.length, b.length)
    a.forEach((n, i) => {
      assert.equal(b[i].pitch, n.pitch)
      assert.equal(b[i].velocity, n.velocity)
      assert.ok(Math.abs(b[i].time - n.time) <= 0.00022)
    })
  }
})
