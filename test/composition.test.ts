import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compose } from '../scripts/compose'
import { readMidi } from '../src/music/midi'
import { machineIds, type Machine } from '../src/music/score'
import { createSynth, sampleRate, SynthStream } from '../src/music/synth'

const file = readFileSync(new URL('../public/Clockwork-Overture.mid', import.meta.url))
const score = readMidi(file, 'Clockwork Overture.mid')

test('the bundled overture is the reproducible format-1 score with a named conductor track', () => {
  assert.deepEqual(file, compose())
  assert.equal(file.toString('ascii', 0, 4), 'MThd')
  assert.equal(file.readUInt16BE(8), 1)
  assert.equal(file.readUInt16BE(10), machineIds.length + 1)
  const title = 'Clockwork Overture'
  const conductor = file.subarray(22, 22 + file.readUInt32BE(18))
  assert.ok(conductor.includes(Buffer.from([0xff, 3, title.length, ...Buffer.from(title)])))
  for (const [beats, power] of [
    [4, 2],
    [7, 3],
    [3, 2],
  ]) {
    assert.ok(conductor.includes(Buffer.from([0xff, 0x58, 4, beats, power])))
  }
  assert.ok(score.duration >= 60 && score.duration <= 95)
  const tempi = score.tempos.map((t) => t.bpm)
  assert.ok(Math.max(...tempi) - Math.min(...tempi) > 20)
})

test('each station has its own playable part and an exposed solo phrase', () => {
  assert.equal(score.parts.length, machineIds.length)
  assert.equal(score.parts.find((p) => p.drums)?.channel, 9)
  const soloists = new Set<Machine>()
  let first = score.notes[0]
  for (const n of score.notes) {
    assert.ok(n.duration > 0 && n.time + n.duration < score.duration)
    if (n.machine !== first.machine) first = n
    if (n.time - first.time >= 1) soloists.add(n.machine)
  }
  assert.deepEqual(soloists, new Set(machineIds))

  // Verify explicit releases in the file, before the importer's final all-notes-off.
  const playing = new Set<number>()
  for (const {
    bytes: [status, pitch, velocity],
  } of score.messages) {
    const type = status >> 4
    if (type !== 8 && type !== 9) continue
    const key = (status & 15) * 128 + pitch
    if (type === 9 && velocity > 0) {
      assert.ok(!playing.has(key), 'a note must release before the same key strikes again')
      playing.add(key)
    } else {
      assert.ok(playing.delete(key), 'unmatched release')
    }
  }
  assert.equal(playing.size, 0)
})

test('the bass can change GM patches without changing machines or cutting off held keys', () => {
  const channel = score.notes.find((n) => n.machine === 'large')!.channel
  const bass = score.notes.filter((n) => n.channel === channel)
  assert.ok(bass.every((n) => n.machine === 'large'))
  assert.ok(new Set(bass.map((n) => n.program)).size > 1)
  for (const { time, bytes } of score.messages) {
    if (bytes[0] !== 0xc0 + channel) continue
    assert.ok(!bass.some((n) => n.time < time && n.time + n.duration > time))
  }
})

test('the swell pedal raises and lowers the level during sustained organ notes', () => {
  const pipes = score.notes.filter((n) => n.machine === 'organ')
  const pedal = score.messages.filter((m) => m.bytes[0] === 0xb0 + pipes[0].channel && m.bytes[1] === 11)
  const changes = pipes.map((n) => {
    const held = pedal.filter((m) => m.time >= n.time && m.time < n.time + n.duration)
    return held.length ? held.at(-1)!.bytes[2] - held[0].bytes[2] : 0
  })
  assert.ok(changes.some((delta) => delta >= 10))
  assert.ok(changes.some((delta) => delta <= -10))
})

test('the rotating stand has an exposed phrase and every open hi-hat gets a closing stroke', () => {
  const stand = new Set([42, 44, 46, 56, 76, 77])
  const phrase = new Set<number>()
  for (const n of score.notes) {
    if (n.machine !== 'kit' || !stand.has(n.pitch)) phrase.clear()
    else phrase.add(n.pitch)
    if (phrase.size === stand.size) break
  }
  assert.deepEqual(phrase, stand)
  const hats = score.notes.filter((n) => n.machine === 'kit' && [42, 44, 46].includes(n.pitch))
  for (const [i, n] of hats.entries()) {
    if (n.pitch !== 46) continue
    const close = hats[i + 1]
    assert.ok(close && close.pitch !== 46 && close.time - n.time < 0.5)
  }
})

test('the full GeneralUser performance has stereo headroom and decays before playback ends', async (t) => {
  const bank = readFileSync(new URL(import.meta.resolve('generaluser/GeneralUser.sf2')))
  const synth = createSynth(bank.buffer.slice(bank.byteOffset, bank.byteOffset + bank.byteLength))
  t.after(() => synth.destroy())
  await synth.ready
  const stream = new SynthStream(synth, { ...score, start: 0, speed: 1 })
  const frames = Math.round(score.duration * sampleRate)
  let peak = 0
  let tail = 0
  let leftEnergy = 0
  let rightEnergy = 0
  for (let start = 0; start < frames; start += 2 * sampleRate) {
    const { left, right } = stream.render(Math.min(2 * sampleRate, frames - start))
    for (let i = 0; i < left.length; i++) {
      leftEnergy += left[i] ** 2
      rightEnergy += right[i] ** 2
      const level = Math.max(Math.abs(left[i]), Math.abs(right[i]))
      peak = Math.max(peak, level)
      if (start + i > frames - 0.1 * sampleRate) tail = Math.max(tail, level)
    }
  }
  assert.ok(peak > 0.2 && peak < 0.95, `unexpected peak ${peak}`)
  assert.ok(Math.abs(10 * Math.log10(leftEnergy / rightEnergy)) < 3, 'unbalanced channels')
  assert.ok(tail < 0.01, `abrupt ending at level ${tail}`)
})
