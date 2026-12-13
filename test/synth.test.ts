import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test, { after, before } from 'node:test'
import { readMidi } from '../src/music/midi'
import { applyMix, programs, type Message } from '../src/music/score'
import { createSynth, SynthStream, sampleRate, type RenderPlan } from '../src/music/synth'

const bankURL = new URL(import.meta.resolve('generaluser/GeneralUser.sf2'))
const bankBytes = () => {
  const bytes = readFileSync(bankURL)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}
let synth: ReturnType<typeof createSynth>
before(async () => {
  synth = createSynth(bankBytes())
  await synth.ready
})
after(() => synth.destroy())

const event = (time: number, ...bytes: number[]): Message => ({ time, port: 0, bytes })
const plan = (messages: Message[], start = 0, speed = 1): RenderPlan => ({
  messages,
  notes: [],
  start,
  speed,
  duration: 20,
})
const stream = (messages: Message[], start = 0, speed = 1) =>
  new SynthStream(synth, plan(messages, start, speed))
const frames = (seconds: number) => Math.round(seconds * sampleRate)
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`)

type Audio = ReturnType<SynthStream['render']>
function stats(samples: Float32Array) {
  let peak = 0,
    power = 0,
    step = 0,
    previous = 0
  for (const x of samples) {
    peak = Math.max(peak, Math.abs(x))
    power += x * x
    step = Math.max(step, Math.abs(x - previous))
    previous = x
  }
  return { peak, step, rms: Math.sqrt(power / samples.length) }
}
function audible({ left, right }: Audio, label: string) {
  assert.equal(left.length, right.length)
  for (const channel of [left, right]) {
    const { peak, rms, step } = stats(channel)
    // Also rejects NaN and Infinity. Individual patches should remain well
    // below full scale and free of single-sample full-scale discontinuities.
    assert.ok(
      peak < 1 && rms > 0.0001 && rms < 0.45 && step < 0.65,
      `${label}: peak ${peak}, RMS ${rms}, step ${step}`,
    )
  }
}
function silent({ left, right }: Audio) {
  assert.equal(stats(left).peak, 0)
  assert.equal(stats(right).peak, 0)
}

test('GeneralUser renders every GM program in stereo on all 15 melodic channels', () => {
  assert.equal(sampleRate, 44100)
  assert.equal(synth.sampleRate, sampleRate)
  const channels = Array.from({ length: 16 }, (_, i) => i).filter((i) => i !== 9)
  for (let program = 0; program < 128; program++) {
    const ch = channels[program % channels.length]
    const audio = stream([event(0, 0xc0 + ch, program), event(0, 0x90 + ch, 60, 112)]).render(frames(0.35))
    const preset = synth.midiChannels[ch].preset
    assert.equal(preset?.program, program, programs[program])
    assert.equal(preset?.isDrum, false)
    audible(audio, programs[program])
  }
})

test('all 11 GeneralUser kits and both GS user kits are audible on the drum channel of either port', () => {
  const kits = synth.soundBankManager.presetList.filter((p) => p.isGMGSDrum)
  assert.deepEqual(
    kits.map((p) => p.program).sort((a, b) => a - b),
    [0, 1, 8, 16, 24, 25, 26, 32, 40, 48, 56, 64, 65],
  )
  for (const { program, name } of kits) {
    for (const port of [0, 1]) {
      // The SFX kit starts at key 39.
      const keys = program === 56 ? [39, 42, 45] : [36, 38, 42]
      const messages = [event(0, 0xc9, program), ...keys.map((key, i) => event(i * 0.08, 0x99, key, 108))]
      const audio = stream(messages.map((m) => ({ ...m, port }))).render(frames(0.35))
      const ch = synth.midiChannels[port * 16 + 9]
      assert.equal(ch.drumChannel, true)
      assert.equal(ch.preset?.program, program, name)
      audible(audio, name)
    }
  }
})

test('a mix override follows a channel switching from drums back to melody in XG and GM2', () => {
  for (const [reset, drum, melody] of [
    [[0x43, 16, 0x4c, 0, 0, 126, 0, 247], 127, 0],
    [[126, 127, 9, 3, 247], 120, 121],
  ] as const) {
    const track = [
      0,
      0xf0,
      reset.length,
      ...reset,
      0,
      0xb4,
      0,
      drum,
      0,
      0xc4,
      8,
      0,
      0x94,
      38,
      110,
      120,
      0x84,
      38,
      0,
      120,
      0xb4,
      0,
      melody,
      0,
      0xc4,
      0,
      0,
      0x94,
      64,
      110,
      120,
      0x84,
      64,
      0,
      0,
      0xff,
      0x2f,
      0,
    ]
    const file = Uint8Array.from([
      ...Buffer.from('MThd'),
      0,
      0,
      0,
      6,
      0,
      0,
      0,
      1,
      0,
      120,
      ...Buffer.from('MTrk'),
      0,
      0,
      0,
      track.length,
      ...track,
    ])
    const mixed = applyMix(readMidi(file), { 4: { program: 25 } })
    for (const [index, note] of mixed.notes.entries()) {
      const player = new SynthStream(synth, { ...mixed, start: note.time, speed: 1 })
      audible(player.render(frames(0.25)), 'bank change')
      assert.equal(synth.midiChannels[4].drumChannel, index === 0)
      assert.equal(synth.midiChannels[4].preset?.program, 25)
      assert.equal(note.machine, index === 0 ? 'kit' : 'small')
    }
  }
})

test('speed scales event spacing and preserves the 440 Hz flute pitch across uneven render blocks', () => {
  for (const speed of [0.5, 1, 1.333, 2]) {
    const player = stream(
      [event(0.2, 0xc0, 73), event(0.2, 0x90, 69, 110), event(1.25, 0xb0, 120, 0)],
      0,
      speed,
    )
    const attack = frames(0.2 / speed)
    silent(player.render(17))
    silent(player.render(attack - 17))
    assert.equal(synth.midiChannels[0].patch.program, 0)
    const audio = player.render(frames(0.35))
    audible(audio, `flute at ${speed}×`)
    assert.equal(synth.midiChannels[0].patch.program, 73)
    // Measure the fundamental over the steady 250 ms after the initial attack.
    let sin = 0,
      cos = 0
    for (let i = frames(0.1); i < audio.left.length; i++) {
      const angle = (2 * Math.PI * 440 * i) / sampleRate
      sin += audio.left[i] * Math.sin(angle)
      cos += audio.left[i] * Math.cos(angle)
    }
    assert.ok(Math.hypot(sin, cos) / frames(0.25) > 0.02)
    player.render(frames(1.25 / speed) - attack - audio.left.length)
    assert.ok(synth.voiceCount > 0)
    player.render(1)
    assert.equal(synth.voiceCount, 0)
    close(player.time, ((frames(1.25 / speed) + 1) * speed) / sampleRate)
  }
})

test('seek restores the original patch and a released key under sustain, then obeys pedal-up', () => {
  for (const release of [
    [0x80, 60, 40],
    [0x90, 60, 0],
    [0xb0, 123, 0],
  ]) {
    const player = stream(
      [
        event(0, 0xc0, 16),
        event(0, 0xb0, 91, 0),
        event(0, 0xb0, 64, 127),
        event(0, 0x90, 60, 110),
        event(0.2, ...release),
        event(0.3, 0xc0, 115),
        event(1, 0xe0, 10, 65),
        event(1.1, 0xd0, 37),
        event(1.2, 0xb0, 11, 100),
        event(3, 0xb0, 64, 0),
      ],
      2.1,
      1.25,
    )
    close(player.time, 2.1)
    const channel = synth.midiChannels[0]
    assert.equal(channel.patch.program, 115)
    assert.equal(channel.midiParameters.pitchWheel, 65 * 128 + 10)
    assert.equal(channel.midiParameters.pressure, 37)
    assert.equal(channel.midiControllers[11] >> 7, 100)
    const held = player.render(frames(0.4))
    // A woodblock (the later patch) would already have decayed by this point.
    assert.ok(stats(held.left).rms > 0.01)
    player.render(frames(2))
    assert.equal(synth.voiceCount, 0)
    assert.ok(stats(player.render(frames(0.25)).left).peak < 0.001)
  }
})

test('seek matches repeated pitches FIFO and does not retrigger ended notes or old drums', () => {
  const player = stream(
    [
      event(0, 0xc0, 16),
      event(0, 0x90, 60, 110),
      event(0.1, 0x90, 60, 112),
      event(0.2, 0x80, 60, 0),
      event(0.25, 0x99, 49, 120),
      event(0.4, 0x92, 62, 110),
      event(0.5, 0x92, 62, 0),
      event(4, 0x90, 60, 0),
    ],
    2.34567891,
    0.85,
  )
  close(player.time, 2.34567891)
  assert.ok(synth.midiChannels[0].voiceCount > 0)
  assert.equal(synth.midiChannels[2].voiceCount, 0)
  assert.equal(synth.midiChannels[9].voiceCount, 0)
  audible(player.render(frames(0.3)), 'held duplicate pitch')
  player.render(frames(3))
  assert.equal(synth.voiceCount, 0)
  const backwards = stream([event(2, 0x90, 60, 110)], 0.1500123, 1.3)
  close(backwards.time, 0.1500123)
  silent(backwards.render(frames(1)))
})

test('legacy seek plans without past note-on messages can restore notes from the score', () => {
  const player = new SynthStream(synth, {
    ...plan([], 2),
    notes: [{ time: 0.5, duration: 3, channel: 32, pitch: 60, program: 0, velocity: 1, machine: 'marimba' }],
  })
  audible(player.render(frames(0.25)), 'legacy piano')
  assert.ok(synth.midiChannels[32].voiceCount > 0)
})

test('reusing the synth clears voices, controllers and reverb across songs, seeks and system modes', () => {
  const systems = [
    [],
    [240, 126, 127, 9, 1, 247],
    [240, 126, 127, 9, 3, 247],
    [240, 67, 16, 76, 0, 0, 126, 0, 247],
  ]
  for (const mode of systems) {
    for (const start of [0, 3.5]) {
      const messages = [
        ...(mode.length ? [event(0, ...mode)] : []),
        event(0, 0xc0, 16),
        ...[64, 91, 93, 94].map((cc) => event(0, 0xb0, cc, 127)),
        event(0, 0xe0, 10, 70),
        event(0, 0x90, 64, 127),
        event(0, 0x90, 67, 127),
        { ...event(0, 0x90, 69, 127), port: 1 },
      ]
      const wet = stream(messages).render(frames(0.7) + 37)
      assert.ok(stats(wet.left).rms > 0.01)
      const empty = stream([event(8, 0x90, 60, 110)], start)
      silent(empty.render(frames(0.8)))
      assert.equal(synth.voiceCount, 0)
      assert.equal(synth.midiParameters.system, 'gs')
      assert.equal(synth.midiChannels[0].patch.program, 0)
      assert.equal(synth.midiChannels[0].midiControllers[64], 0)
      assert.equal(synth.midiChannels[0].midiParameters.pitchWheel, 8192)
    }
  }
})

test('dense chords stay finite and bounded, then a silent replacement stays silent', () => {
  const chord = [
    event(0, 0xc0, 16),
    ...Array.from({ length: 384 }, (_, i) => event(0, 0x90, 36 + (i % 48), 127)),
  ]
  const audio = stream(chord).render(frames(0.2))
  for (const samples of [audio.left, audio.right]) {
    const { peak, rms } = stats(samples)
    assert.ok(peak > 0.8 && peak < 1)
    assert.ok(rms > 0 && rms < 1)
  }
  silent(stream([]).render(frames(0.4)))
})

test('bad clocks, frame counts, ports, event times and invalid banks are rejected', () => {
  assert.throws(() => createSynth(new ArrayBuffer(12)), /RIFF|SoundFont/i)
  for (const speed of [0, -1, NaN, Infinity]) assert.throws(() => stream([], 0, speed), /speed/)
  for (const start of [-0.1, NaN, Infinity]) assert.throws(() => stream([], start), /time/)
  for (const port of [-1, 16, Infinity, 0.5])
    assert.throws(() => stream([{ ...event(0, 0x90, 60, 70), port }]), /port/)
  for (const time of [-1, NaN, Infinity]) assert.throws(() => stream([event(time, 0x90, 60, 70)]), /time/)
  assert.throws(() => stream([event(1, 0x90, 60, 70), event(0.1, 0x80, 60, 0)]), /time/)
  const player = stream([])
  for (const n of [-1, 0.5, NaN, Infinity]) assert.throws(() => player.render(n), /frame/)
  assert.equal(player.render(0).left.length, 0)
})

test('each soloed part of the six GeneralUser demos plays its own patch after seeking', () => {
  const directory = new URL('demo-MIDIs/', bankURL)
  for (const name of readdirSync(directory).filter((n) => n.endsWith('.mid'))) {
    const score = readMidi(readFileSync(new URL(name, directory)), name)
    for (const { channel, drums } of score.parts) {
      const solo = applyMix(score, { [channel]: { solo: true } })
      const strike = solo.notes.reduce((a, b) => (b.velocity > a.velocity ? b : a))
      const player = new SynthStream(synth, { ...solo, start: strike.time - 0.01, speed: 1 })
      const label = `${name} channel ${channel + 1}`
      audible(player.render(frames(0.35)), label)
      assert.equal(synth.midiChannels[channel].patch.program, strike.program, label)
      assert.equal(synth.midiChannels[channel].drumChannel, drums, label)
    }
    const allMuted = applyMix(
      score,
      Object.fromEntries(score.parts.map(({ channel }) => [channel, { muted: true }])),
    )
    silent(new SynthStream(synth, { ...allMuted, start: score.duration / 2, speed: 1 }).render(frames(0.25)))
  }
})

test(
  'worker orders bank and start, returns exact stereo chunks, and settles superseded requests',
  { timeout: 10000 },
  async (t) => {
    type Reply = Partial<Audio> & { id: number; type: string; error?: string }
    const pending: ((reply: Reply) => void)[] = []
    const worker = {
      onmessage: undefined as ((event: { data: object }) => void) | undefined,
      postMessage(reply: Reply, options: { transfer: Transferable[] }) {
        pending.shift()!(structuredClone(reply, options))
      },
    }
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'self')
    Object.defineProperty(globalThis, 'self', { value: worker, configurable: true })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, 'self', previous)
      else Reflect.deleteProperty(globalThis, 'self')
    })
    await import('../src/music/synth.worker')
    const send = (data: object) =>
      new Promise<Reply>((resolve) => {
        pending.push(resolve)
        worker.onmessage!({ data })
      })
    const start = 0.123457,
      speed = 1.333
    const interval = { ...plan([event(start, 0x90, 64, 90)], start, speed), duration: start + 2.157 * speed }
    const bank = send({ id: 1, type: 'bank', data: bankBytes() })
    const first = send({ id: 2, type: 'start', plan: interval })
    assert.deepEqual(await bank, { id: 1, type: 'bank' })
    const chunk = await first
    assert.equal(chunk.id, 2)
    assert.equal(chunk.type, 'chunk')
    assert.equal(chunk.left!.length, frames(2))
    audible({ left: chunk.left!, right: chunk.right! }, 'worker chunk')
    const last = await send({ id: 2, type: 'next' })
    assert.equal(last.left!.length + chunk.left!.length, frames(2.157))
    assert.equal(last.right!.length, last.left!.length)
    assert.deepEqual(await send({ id: 2, type: 'next' }), { id: 2, type: 'end' })
    assert.equal((await send({ id: 3, type: 'start', plan: interval })).type, 'chunk')
    assert.equal((await send({ id: 4, type: 'start', plan: interval })).type, 'chunk')
    assert.deepEqual(await send({ id: 3, type: 'next' }), { id: 3, type: 'end' })
    assert.equal((await send({ id: 4, type: 'next' })).left!.length, last.left!.length)
    const failed = await send({ id: 5, type: 'start', plan: { ...interval, speed: 0 } })
    assert.equal(failed.type, 'error')
    assert.match(failed.error!, /speed/)
    assert.deepEqual(await send({ id: 5, type: 'next' }), { id: 5, type: 'end' })
    // An invalid replacement bank should leave the previous instrument available.
    assert.equal((await send({ id: 6, type: 'bank', data: new ArrayBuffer(16) })).type, 'error')
    assert.equal((await send({ id: 7, type: 'start', plan: interval })).type, 'chunk')
    assert.deepEqual(await send({ id: 8, type: 'start', plan: { ...interval, start: interval.duration } }), {
      id: 8,
      type: 'end',
    })
  },
)
