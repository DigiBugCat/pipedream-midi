import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { before, after } from 'node:test'
import { createSynth, sampleRate, SynthStream } from '../src/music/synth'
import { addResponses, secondString, drumPad, tripleBank } from '../src/music/contacts'
import { midiCues } from '../src/music/cues'
import { readMidi } from '../src/music/midi'
import { filmScore, usesFilmEdit } from '../src/music/film'
import { applyMix } from '../src/music/score'
import { LiveSynth } from '../src/live/engine'
import { Director } from '../src/scene/director'

const data = (url: URL) => new Uint8Array(readFileSync(url)).buffer
const gm = () => data(new URL(import.meta.resolve('generaluser/GeneralUser.sf2')))
const workshop = () => data(new URL('../src/assets/Foundry.sf2', import.meta.url))
const film = filmScore()
const sheet = readMidi(midiCues(film))
const remix = { ...sheet, duration: film.duration, reconstructContacts: true }
const frames = (t: number) => Math.round(t * sampleRate)
let synth: ReturnType<typeof createSynth>
before(async () => {
  synth = createSynth(gm(), workshop())
  await synth.ready
})
after(() => synth.destroy())

function strike(program: number, pitch = 60, velocity = 110) {
  const messages = [
    { time: 0, bytes: [192, program], port: 0 },
    { time: 0, bytes: [144, pitch, velocity], port: 0 },
    { time: 0.25, bytes: [128, pitch, 0], port: 0 },
  ]
  const stream = new SynthStream(synth, { notes: [], messages, duration: 1, start: 0, speed: 1 })
  const { left, right } = stream.render(frames(1))
  return left.map((l, i) => (l + right[i]) * 0.5)
}
// Project the actual stereo output onto a frequency with a Hann window.
// This also catches down-pitched attacks or silent SoundFont overrides.
function mode(buf: Float32Array, hz: number, start = 0, end = 0.11) {
  const a = frames(start),
    b = frames(end)
  let x = 0,
    y = 0
  for (let i = a; i < b; i++) {
    const amp = buf[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i - a)) / (b - a)))
    x += Math.sin((2 * Math.PI * hz * i) / sampleRate) * amp
    y += Math.cos((2 * Math.PI * hz * i) / sampleRate) * amp
  }
  return (Math.hypot(x, y) * 4) / (b - a)
}
function rms(buf: Float32Array, a: number, b: number) {
  const s = buf.subarray(frames(a), frames(b))
  return Math.sqrt(s.reduce((sum, v) => sum + v * v, 0) / s.length)
}

test('gold bars keep the measured high ping across the register and sound brighter with harder strokes', () => {
  for (const pitch of [55, 60, 67, 70, 74]) {
    const key = 440 * 2 ** ((pitch - 69) / 12)
    const ping = 2841 * 2 ** ((pitch - 60) / 48)
    const loud = strike(11, pitch, 110),
      soft = strike(11, pitch, 55)
    const main = mode(loud, key)
    assert.ok(main > 0.07)
    assert.ok(mode(loud, 4.0143 * key) > 0.29 * main)
    assert.ok(mode(loud, ping) > 0.19 * main && mode(loud, ping) < 0.4 * main)
    assert.ok(mode(loud, ping) > mode(loud, ping + 63) * 30)
    assert.ok(mode(loud, ping) / main > (1.45 * mode(soft, ping)) / mode(soft, key))
  }
})

test('marimba, rail, vibraphone and chimes have distinct overtones and note-off tails at one pitch', () => {
  const [gold, wood, rail, bell] = [11, 12, 13, 14].map((p) => strike(p))
  const f = 440 * 2 ** (-9 / 12)
  assert.ok(mode(rail, f * 4.0146) > mode(wood, f * 4.0146) * 6)
  assert.ok(mode(gold, 2841) > Math.max(mode(rail, 2841), mode(wood, 2841)) * 100)
  assert.ok(mode(rail, 2666, 0, 0.027) > mode(rail, 2666, 0.075, 0.102) * 8)
  assert.ok(mode(bell, 1.4665 * f) > 0.5 * mode(bell, f))
  assert.ok(rms(gold, 0.55, 0.65) > 1.7 * Math.max(rms(rail, 0.55, 0.65), rms(wood, 0.55, 0.65)))
  assert.ok(rms(bell, 0.84, 0.94) > 4 * rms(gold, 0.84, 0.94))
})

test('the standard kit layers the physical stand without replacing the other drum kits or the bass patch', async (t) => {
  const stock = createSynth(gm())
  t.after(() => stock.destroy())
  await stock.ready
  for (const s of [synth, stock]) s.reset()
  for (const kit of [0, 8, 16]) {
    for (const s of [synth, stock]) s.programChange(9, kit)
    for (const note of [36, 38, 42, 44, 46, 56, 76, 77, 47, 49]) {
      const count = (s: typeof synth) => s.midiChannels[9].preset!.getVoiceParameters(note, 110).length
      const extra = kit === 0 && ![47, 49].includes(note)
      assert.equal(count(synth), count(stock) + Number(extra))
    }
  }
  for (const program of [0, 19, 25, 28, 33, 34, 115, 117, 118]) {
    synth.programChange(0, program)
    stock.programChange(0, program)
    assert.equal(synth.midiChannels[0].preset!.name, stock.midiChannels[0].preset!.name)
  }
})

test('live input and file playback use the same resonators and level curve', async () => {
  const live = new LiveSynth(sampleRate, gm(), workshop())
  await live.ready
  live.receive({ port: 0, bytes: [192, 11] }, 0)
  const event = live.receive({ port: 0, bytes: [144, 60, 110] }, 0)
  assert.equal(event?.machine, 'marimba')
  const l = new Float32Array(frames(0.15)),
    r = new Float32Array(l.length)
  live.render(l, r)
  const file = strike(11)
  for (let i = 0; i < l.length; i++) assert.ok(Math.abs((l[i] + r[i]) * 0.5 - file[i]) < 1e-6)
})

test('the six-part remix sounds both rebounds without adding launches, leaking muted parts, or changing the import', () => {
  const baseline = structuredClone(remix)
  const plan = addResponses(remix)
  assert.deepEqual(remix, baseline)
  assert.equal(sheet.reconstructContacts, undefined)
  assert.equal(sheet.notes.length, 2364)
  assert.equal(plan.notes.length, 3862)
  const opening = plan.notes.slice(0, 3)
  assert.deepEqual(
    opening.map((n) => n.time),
    [opening[0].time, opening[0].time + secondString, opening[0].time + drumPad],
  )
  assert.deepEqual(
    opening.map((n) => n.channel),
    [0, 5, 7],
  )
  const ons = plan.messages.filter(({ bytes: [s, , v] }) => s >> 4 === 9 && v)
  assert.equal(ons.length, plan.notes.length)
  for (const [
    i,
    {
      time,
      bytes: [status, key],
    },
  ] of ons.entries()) {
    const hit = plan.notes[i]
    assert.equal(time, hit.time)
    assert.equal(key, hit.pitch)
    assert.equal(status & 15, hit.channel)
    assert.ok(hit.duration > 0)
  }
  assert.deepEqual(
    new Set(addResponses(applyMix(remix, { 1: { solo: true } })).notes.map((n) => n.channel)),
    new Set([1, 6, 8]),
  )
  const alternate = addResponses(applyMix(remix, { 0: { program: 0, solo: true } }))
  assert.ok(alternate.notes.every((n) => n.channel === 0 && n.program === 0))
  assert.ok(!alternate.messages.some((e) => e.bytes[1] === 0 && e.bytes[2] === tripleBank))
})

test('switching to the MIDI remix preserves the edit until a part moves or drops out', () => {
  assert.ok(usesFilmEdit(remix))
  assert.ok(!usesFilmEdit(sheet))
  assert.ok(!usesFilmEdit(applyMix(remix, { 2: { solo: true } })))
  assert.ok(!usesFilmEdit(applyMix(remix, { 2: { machine: 'rail' } })))
  assert.ok(!usesFilmEdit(applyMix(remix, { 2: { program: 0 } })))
  const a = new Director(film),
    b = new Director(applyMix(remix, { 2: { level: 0.81 } }))
  for (const t of [2.95, 47.75, 69.35, 90, 124.3, 157.52, 197])
    assert.deepEqual(a.shot(t, 'auto', 16 / 9), b.shot(t, 'auto', 16 / 9))
})

test('the second string answers across the stereo field and the pad sounds near the center', () => {
  const plan = addResponses(remix)
  const { left, right } = new SynthStream(synth, { ...plan, start: plan.notes[0].time, speed: 1 }).render(
    frames(0.88),
  )
  const pan = (a: number, b: number) => 20 * Math.log10(rms(right, a, b) / rms(left, a, b))
  assert.ok(pan(0, 0.37) > 3)
  assert.ok(pan(0.4, 0.575) < -3)
  assert.ok(Math.abs(pan(0.592, 0.755)) < 2)
  assert.ok(rms(left, 0.59, 0.68) > 0.03 && rms(right, 0.59, 0.68) > 0.03)
})
