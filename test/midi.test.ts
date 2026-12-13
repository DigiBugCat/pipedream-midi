import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { readMidi } from '../src/music/midi'
import {
  applyMix,
  instrument,
  lowerBound,
  machineIds,
  preRoll,
  programs,
  type Score,
} from '../src/music/score'

const be16 = (n: number) => [n >>> 8, n & 255]
const be32 = (n: number) => [...be16(n >>> 16), ...be16(n & 65535)]
const ascii = (s: string) => [...Buffer.from(s)]
const chunk = (id: string, data: number[]) => [...ascii(id), ...be32(data.length), ...data]
const vlq = (n: number) => {
  const bytes = [n & 127]
  while ((n >>>= 7)) bytes.unshift(128 | (n & 127))
  return bytes
}
const at = (delta: number, ...bytes: number[]) => [...vlq(delta), ...bytes]
const name = (s: string) => at(0, 0xff, 3, ascii(s).length, ...ascii(s))
const tempo = (delta: number, micros: number) => at(delta, 0xff, 0x51, 3, ...be32(micros).slice(1))
const end = (delta = 0) => at(delta, 0xff, 0x2f, 0)
const track = (...events: number[][]) => chunk('MTrk', events.flat())
const header = (format: number, tracks: number, division: number, ...extra: number[]) =>
  chunk('MThd', [...be16(format), ...be16(tracks), ...be16(division), ...extra])
const file = (format: number, division: number, ...tracks: number[][]) =>
  Uint8Array.from([...header(format, tracks.length, division), ...tracks.flat()])
const song = (...events: number[][]) => readMidi(file(0, 480, track(...events, end())))
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≠ ${expected}`)
const on = at(0, 0x90, 60, 100)
const off = at(480, 0x80, 60, 40)
const gm = at(0, 0xf0, 5, 0x7e, 0x7f, 9, 1, 0xf7)

test('format 0 reads running status, velocity-zero releases, pressure, pitch wheel and trailing rests', () => {
  const score = readMidi(
    file(
      0,
      480,
      track(
        name('Solo\0 Piano'),
        at(0, 0xc1, 2),
        at(0, 6),
        at(0, 0xd1, 25),
        at(0, 35),
        at(240, 0x91, 127, 127),
        at(120, 0, 1),
        at(120, 127, 0),
        at(0, 0xa1, 0, 20),
        at(0, 0xe1, 1, 64),
        at(240, 0x81, 0, 50),
        end(480),
      ),
    ),
    '__My_first_song.KAR',
  )
  assert.equal(score.title, 'My first song')
  assert.equal(score.artist, 'MIDI file')
  assert.deepEqual(score.parts, [{ channel: 1, name: 'Solo Piano', program: 6, count: 2, drums: false }])
  assert.deepEqual(
    score.notes.map((n) => [n.channel, n.pitch, n.velocity, n.program, n.machine]),
    [
      [1, 127, 1, 6, 'rail'],
      [1, 0, 1 / 127, 6, 'rail'],
    ],
  )
  close(score.notes[0].time, preRoll)
  close(score.notes[1].time, preRoll + 0.125)
  close(score.notes[0].duration, 0.25)
  close(score.notes[1].duration, 0.375)
  close(score.duration, preRoll + 1 + 1.6)
  assert.deepEqual(
    score.messages.map((m) => m.bytes),
    [
      [0xc1, 2],
      [0xc1, 6],
      [0xd1, 25],
      [0xd1, 35],
      [0x91, 127, 127],
      [0x91, 0, 1],
      [0x91, 127, 0],
      [0xa1, 0, 20],
      [0xe1, 1, 64],
      [0x81, 0, 50],
      [0xb1, 64, 0],
      [0xb1, 123, 0],
    ],
  )
  close(score.messages[0].time, preRoll - 0.25)
  close(score.messages.at(-1)!.time, preRoll + 1)
})

test('format 1 merges tracks stably, follows the conductor and isolates ports', () => {
  const score = readMidi(
    file(
      1,
      480,
      track(name('Studio Band'), tempo(0, 500000), tempo(480, 1000000), tempo(480, 250000), end(480)),
      track(name('Horn'), at(0, 0xc0, 60), on, at(1440, 0x80, 60, 0), end()),
      track(
        name('Bass'),
        at(0, 0xff, 0x21, 1, 12),
        at(0, 0xc0, 33),
        at(480, 0x90, 40, 90),
        at(480, 40, 0),
        end(),
      ),
      track(
        name('Kit'),
        at(0, 0xff, 0x21, 1, 12),
        at(0, 0xc9, 25),
        at(480, 0x99, 36, 90),
        at(120, 36, 0),
        end(),
      ),
    ),
    'duet.MIDI',
  )
  assert.equal(score.artist, 'Studio Band')
  assert.equal(score.title, 'duet')
  assert.deepEqual(
    score.parts.map((p) => [p.channel, p.name, p.program, p.drums]),
    [
      [0, 'Horn', 60, false],
      [16, 'Bass', 33, false],
      [25, 'Kit', 25, true],
    ],
  )
  assert.deepEqual(
    score.notes.map((n) => [n.channel, n.machine]),
    [
      [0, 'organ'],
      [16, 'large'],
      [25, 'kit'],
    ],
  )
  close(score.notes[0].duration, 1.75)
  close(score.notes[1].time, preRoll + 0.5)
  close(score.notes[1].duration, 1)
  close(score.notes[2].duration, 0.25)
  assert.deepEqual(
    score.tempos.map((t) => t.bpm),
    [120, 60, 240],
  )
  close(score.tempos[1].time, preRoll + 0.5)
  close(score.tempos[2].time, preRoll + 1.5)
  close(score.duration, preRoll + 1.75 + 1.6)
  assert.equal(lowerBound(score.notes, preRoll + 0.5), 1)
  assert.equal(lowerBound(score.notes, score.duration), 3)
})

test('format 2 concatenates independent patterns, resets tempo, programs and unfinished notes', () => {
  const score = readMidi(
    file(
      2,
      480,
      track(tempo(0, 1000000), at(0, 0xc0, 43), at(0, 0xb0, 64, 127), on, off, end(480)),
      track(on, off, end()),
    ),
  )
  close(score.notes[0].duration, 2)
  close(score.notes[1].time, preRoll + 2)
  close(score.notes[1].duration, 0.5)
  assert.deepEqual(
    score.notes.map((n) => n.program),
    [43, 0],
  )
  assert.deepEqual(
    score.tempos.map((t) => t.bpm),
    [60, 120],
  )
  assert.deepEqual(score.messages.find((m) => m.bytes[0] === 0xf0)?.bytes, [0xf0, 126, 127, 9, 1, 247])
})

test('SMPTE timing ignores tempo, handles drop frame and preserves long leading rests', () => {
  for (const fps of [24, 25, 29, 30]) {
    const ticks = (fps === 29 ? 30 : fps) * 80
    const score = readMidi(
      file(
        0,
        ((256 - fps) << 8) | 80,
        track(
          tempo(0, 250000),
          at(ticks * 2, 0x90, 69, 64),
          tempo(ticks / 2, 1000000),
          at(ticks / 2, 0x80, 69, 0),
          end(),
        ),
      ),
    )
    const second = fps === 29 ? 1.001 : 1
    close(score.notes[0].time, 2 * second)
    close(score.notes[0].duration, second)
  }
  const long = song(at(16384, 0x90, 64, 100), at(0x200000, 64, 0))
  close(long.notes[0].time, 16384 / 960)
  close(long.notes[0].duration, 0x200000 / 960)
})

test('RMID honors RIFF lengths, odd padding, extended headers and unknown SMF chunks', () => {
  const midi = [...header(0, 1, 480, 0, 0), ...chunk('JUNK', [12]), ...track(on, off, end())]
  const riffChunk = (tag: string, bytes: number[]) => [
    ...ascii(tag),
    ...be32(bytes.length).reverse(),
    ...bytes,
    ...(bytes.length % 2 ? [0] : []),
  ]
  const payload = [...ascii('RMID'), ...riffChunk('INFO', [1, 2, 3]), ...riffChunk('data', midi)]
  const riff = Uint8Array.from(riffChunk('RIFF', payload))
  const score = readMidi(riff, 'Riff_file.rmi')
  assert.equal(score.title, 'Riff file')
  assert.deepEqual(score.notes, song(on, off).notes)
  riff[4] = 4
  assert.throws(() => readMidi(riff), /Standard MIDI/)
})

test('overlapping pitches release FIFO and pedal holds stay local to their channel', () => {
  const score = song(
    on,
    at(120, 0xc0, 40),
    at(0, 0x90, 60, 35),
    at(120, 60, 0),
    at(0, 0xb0, 64, 64),
    at(0, 0x91, 60, 85),
    at(120, 0x81, 60, 0),
    at(0, 0x80, 60, 0),
    at(120, 0x90, 60, 55),
    at(120, 0xb0, 64, 63),
    at(120, 0x80, 60, 0),
    at(0, 0x80, 60, 0),
  )
  assert.deepEqual(
    score.notes.map((n) => n.program),
    [0, 40, 0, 40],
  )
  ;[0.25, 0.5, 0.125, 0.25].forEach((d, i) => close(score.notes[i].duration, d))
})

test('channel mode controls distinguish damper, reset, all notes off and all sound off', () => {
  for (const control of [123, 124, 125, 126, 127]) {
    const score = song(at(0, 0xb0, 64, 127), on, at(240, 0xb0, control, 0), at(240, 0xb0, 64, 0))
    close(score.notes[0].duration, 0.5)
  }
  const score = song(
    at(0, 0xc0, 19),
    at(0, 0xb0, 64, 127),
    on,
    at(120, 0x80, 60, 0),
    at(0, 0x90, 64, 100),
    at(120, 0xb0, 121, 0),
    at(120, 0x80, 64, 0),
    at(0, 0xb0, 64, 127),
    on,
    at(120, 0x80, 60, 0),
    at(0, 0x90, 69, 90),
    at(120, 0xb0, 120, 0),
    at(480, 0xb0, 64, 0),
  )
  score.notes.forEach((n) => assert.equal(n.program, 19))
  ;[0.25, 0.25, 0.25, 0.125].forEach((d, i) => close(score.notes[i].duration, d))
})

test('zero-length and unfinished notes are bounded, even without an end-of-track event', () => {
  const score = readMidi(file(0, 480, track(on, at(0, 60, 0), at(480, 70, 100))))
  close(score.notes[0].duration, 0.018)
  close(score.notes[1].duration, 0.12)
  close(score.duration, score.notes[1].time + 0.12 + 1.6)
})

test('split SysEx resets are assembled at completion and escaped control bytes cannot reroute the synth', () => {
  const score = song(
    at(0, 0xc0, 24),
    on,
    at(120, 0xf0, 2, 0x7e, 0x7f),
    at(120, 0xf7, 3, 9, 1, 0xf7),
    at(0, 0xf7, 1, 0xf8),
    at(0, 0xf0, 3, 0xf5, 127, 0xf7),
    on,
    off,
  )
  assert.deepEqual(
    score.notes.map((n) => n.program),
    [24, 0],
  )
  close(score.notes[0].duration, 0.25)
  assert.deepEqual(
    score.messages.filter((m) => m.bytes[0] === 0xf0).map((m) => m.bytes),
    [[240, 126, 127, 9, 1, 247]],
  )
})

test('GS, XG and GM2 drum assignments and resets are reflected in note routing', () => {
  const gs = at(0, 0xf0, 10, 0x41, 16, 0x42, 0x12, 0x40, 0x1a, 0x15, 2, 15, 0xf7)
  const gsReset = at(0, 0xf0, 10, 0x41, 16, 0x42, 0x12, 0x40, 0, 127, 0, 65, 0xf7)
  const score = song(
    gs,
    at(0, 0xca, 32),
    at(0, 0x9a, 38, 90),
    at(240, 0x8a, 38, 0),
    gsReset,
    at(0, 0x9a, 60, 90),
  )
  assert.deepEqual(
    score.notes.map((n) => [n.machine, n.program]),
    [
      ['kit', 32],
      ['marimba', 0],
    ],
  )
  assert.equal(score.parts[0].drums, true)
  assert.deepEqual(
    applyMix(score, { 10: { program: 24 } }).notes.map((n) => n.machine),
    ['kit', 'small'],
  )
  const xg = song(
    at(0, 0xf0, 8, 0x43, 16, 0x4c, 0, 0, 126, 0, 0xf7),
    at(0, 0xb4, 0, 127),
    at(0, 0xc4, 8),
    at(0, 0x94, 40, 80),
    at(120, 0xf0, 8, 0x43, 16, 0x4c, 0, 0, 126, 0, 0xf7),
    at(0, 0x94, 40, 80),
  )
  assert.deepEqual(
    xg.notes.map((n) => n.machine),
    ['kit', 'marimba'],
  )
  close(xg.notes[0].duration, 0.125)
  assert.deepEqual(
    applyMix(xg, { 4: { program: 25 } })
      .messages.filter((m) => m.bytes[0] === 0xb4 && m.bytes[1] === 0)
      .map((m) => m.bytes[2]),
    [127, 0],
  )
  const gm2 = song(
    at(0, 0xf0, 5, 126, 127, 9, 3, 247),
    at(0, 0xb9, 0, 121),
    at(0, 0xc9, 19),
    at(0, 0x99, 65, 100),
  )
  assert.equal(gm2.parts[0].drums, false)
  assert.equal(gm2.notes[0].machine, 'organ')
  assert.deepEqual(
    applyMix(gm2, { 9: { program: 6 } })
      .messages.slice(1, 3)
      .map((m) => m.bytes),
    [
      [0xb9, 0, 121],
      [0xc9, 6],
    ],
  )
})

test('mix overrides bank and program changes, retains expression and note-offs, reapplies after resets', () => {
  const base = song(
    at(0, 0xb0, 0, 16),
    at(0, 0xb0, 32, 2),
    at(0, 0xc0, 42),
    at(0, 0x90, 64, 0),
    at(0, 0xb0, 11, 98),
    on,
    at(120, 60, 0),
    at(0, 0xc0, 22),
    on,
    off,
    gm,
    on,
    off,
  )
  const initial = structuredClone(base)
  assert.equal(applyMix(base, {}), base)
  const mixed = applyMix(base, { 0: { program: 0, level: 0.5 } })
  assert.deepEqual(
    mixed.notes.map((n) => [n.program, n.velocity, n.machine]),
    Array(3).fill([0, 50 / 127, 'marimba']),
  )
  assert.deepEqual(
    mixed.messages.map((m) => m.bytes),
    [
      [0x90, 64, 0],
      [0xb0, 11, 98],
      [0xc0, 0],
      [0x90, 60, 50],
      [0x90, 60, 0],
      [0x90, 60, 50],
      [0x80, 60, 40],
      [240, 126, 127, 9, 1, 247],
      [0xc0, 0],
      [0x90, 60, 50],
      [0x80, 60, 40],
      [0xb0, 64, 0],
      [0xb0, 123, 0],
    ],
  )
  assert.deepEqual(base, initial)
  assert.equal(mixed.duration, base.duration)
  assert.deepEqual(mixed.parts, base.parts)
})

test('solo, mute, level and machine choices agree across audio and visual strikes on independent ports', () => {
  const base = readMidi(
    file(
      1,
      480,
      track(on, off, end()),
      track(at(0, 0x91, 62, 110), at(120, 62, 0), end()),
      track(at(0, 0xff, 0x21, 1, 5), on, off, end()),
    ),
  )
  const solo = applyMix(base, {
    0: { solo: true, muted: true },
    16: { solo: true, program: 19, level: 3, machine: 'rail' },
  })
  assert.deepEqual(
    solo.notes.map((n) => [n.channel, n.program, n.velocity, n.machine]),
    [[16, 19, 1, 'rail']],
  )
  assert.deepEqual(
    solo.messages.filter((m) => m.bytes[0] >> 4 === 9 && m.bytes[2]),
    [{ time: preRoll, port: 1, bytes: [0x90, 60, 127] }],
  )
  assert.deepEqual(
    solo.messages.find((m) => m.bytes[0] === 0xc0),
    { time: preRoll, port: 1, bytes: [0xc0, 19] },
  )
  const muted = applyMix(base, { 0: { level: 0 }, 1: { muted: true }, 16: { level: -1 } })
  assert.equal(muted.notes.length, 0)
  assert.equal(
    muted.messages.some((m) => m.bytes[0] >> 4 === 9 && m.bytes[2]),
    false,
  )
  const quiet = applyMix(base, { 0: { level: 0.00001 }, 1: { level: NaN, program: Infinity } })
  assert.equal(quiet.notes[0].velocity, 1 / 127)
  assert.equal(quiet.messages.find((m) => m.bytes[0] === 0x90)?.bytes[2], 1)
  assert.deepEqual(quiet.notes[1], base.notes[1])
  assert.deepEqual(applyMix(base, { 0: { machine: 'large' } }).messages, base.messages)
})

test('invalid headers, track boundaries, VLQs, data bytes and port counts fail cleanly', () => {
  const valid = file(0, 480, track(on, off, end()))
  for (let n = 0; n < valid.length; n++) assert.throws(() => readMidi(valid.subarray(0, n)), /MIDI/)
  const badTrack = (...bytes: number[]) => file(0, 480, track(bytes))
  const bad: [Uint8Array, RegExp][] = [
    [Uint8Array.from(ascii('RIFFxxxxRMID')), /ends unexpectedly/],
    [Uint8Array.from(ascii('OggS')), /Standard MIDI/],
    [file(3, 480, track(on)), /header/],
    [file(0, 480), /header/],
    [file(0, 480, track(on), track(on)), /header/],
    [file(0, 0, track(on)), /division/],
    [file(0, 0xe700, track(on)), /division/],
    [file(0, 0xe610, track(on)), /SMPTE/],
    [badTrack(0, 60, 80), /running status/],
    [badTrack(0, 0x90, 60), /event data/],
    [badTrack(0, 0x90, 60, 128), /Malformed/],
    [badTrack(0, 0xc0, 0x90), /Malformed/],
    [badTrack(0, 0xf1, 1), /system message/],
    [badTrack(128, 128, 128, 128, 0, ...on), /event length/],
    [badTrack(0, 0xff, 3, 128, 128, 128, 128, 0), /event length/],
    [badTrack(0, 0xff, 0x51, 2, 0, 1), /tempo/],
    [badTrack(...tempo(0, 0), ...on), /tempo/],
    [badTrack(0, 0xff, 0x21, 0, ...on), /port/],
    [badTrack(0, 0xff, 0x2f, 1, 0), /end of track/],
    [badTrack(0, 0xf0, 80, 0xf7), /ends unexpectedly/],
    [badTrack(...on, ...gm, 0, 60, 0), /running status/],
    [badTrack(...end(), ...on), /no notes/],
    [badTrack(0, 0x90, 60, 0, ...off), /no notes/],
    [badTrack(...Array.from({ length: 17 }, (_, i) => at(0, 0xff, 0x21, 1, i)).flat(), ...on), /ports/],
  ]
  for (const [bytes, error] of bad) assert.throws(() => readMidi(bytes), error)
})

function checkScore(score: Score) {
  assert.ok(score.notes.length > 0)
  let previous = 0,
    ordinal = 0
  for (const { time, port, bytes } of score.messages) {
    assert.ok(time >= previous && time <= score.duration)
    previous = time
    if (bytes[0] >> 4 !== 9 || !bytes[2]) continue
    const n = score.notes[ordinal++]
    assert.equal(n.time, time)
    assert.equal(n.channel, port * 16 + (bytes[0] & 15))
    assert.equal(n.pitch, bytes[1])
    assert.equal(n.velocity, bytes[2] / 127)
    assert.ok(n.duration > 0 && n.time + n.duration <= score.duration)
    assert.ok(machineIds.includes(n.machine))
  }
  assert.equal(ordinal, score.notes.length)
}

test('all six GeneralUser demos retain their timing, note counts, channel assignments and mix alignment', () => {
  const directory = new URL('../node_modules/generaluser/demo-MIDIs/', import.meta.url)
  const expected: Record<string, [number, number, number]> = {
    'All Night Long.mid': [10978, 14, 366.200986125],
    'Take 5 - by Paul Desmond.mid': [5437, 6, 202.933132],
    'The Christmas Song.mid': [11520, 9, 271.160374233],
    'To Make the End of Battle.mid': [4134, 14, 95.4],
    'earthday.mid': [2972, 16, 156.106921875],
    'majicalljarr.mid': [8512, 9, 284.489658177],
  }
  assert.deepEqual(
    readdirSync(directory)
      .filter((name) => name.endsWith('.mid'))
      .sort(),
    Object.keys(expected).sort(),
  )
  for (const [name, [count, parts, duration]] of Object.entries(expected)) {
    const score = readMidi(readFileSync(new URL(name, directory)), name)
    assert.equal(score.notes.length, count, name)
    assert.equal(score.parts.length, parts, name)
    assert.equal(
      score.parts.reduce((a, b) => a + b.count, 0),
      count,
    )
    close(score.duration, duration)
    checkScore(score)
    checkScore(applyMix(score, { 0: { muted: true }, 1: { program: 19, level: 0.333 }, 9: { program: 25 } }))
    if (name.startsWith('Take 5')) {
      assert.deepEqual(
        score.parts.filter((p) => p.drums).map((p) => p.channel),
        [9, 10],
      )
      assert.ok(score.notes.filter((n) => n.channel === 10).every((n) => n.machine === 'kit'))
      assert.equal(score.parts[3].name, 'Alto sax')
    }
  }
  assert.equal(programs.length, 128)
  for (let program = 0; program < 128; program++) {
    assert.ok(programs[program])
    assert.ok(machineIds.includes(instrument(program, 60, false)))
    assert.equal(instrument(program, 60, true), 'kit')
  }
})
