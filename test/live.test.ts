import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { LiveSynth, type Input } from '../src/live/engine'
import { LiveInputs } from '../src/live/inputs'

test('live SoundFont renders stereo and follows sustain, patches and percussion on independent ports', async () => {
  const file = await readFile(new URL(import.meta.resolve('generaluser/GeneralUser.sf2')))
  const synth = new LiveSynth(48000, file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  await synth.ready
  const play = (port: number, ...bytes: number[]) =>
    synth.receive({ port, bytes: Uint8Array.from(bytes) }, 1.25)
  const peak = (frames = 4800) => {
    const left = new Float32Array(frames),
      right = new Float32Array(frames)
    synth.render(left, right)
    const level = (samples: Float32Array) => samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
    return Math.min(level(left), level(right))
  }

  assert.equal(peak(), 0)
  assert.equal(play(0, 0xc0, 14), undefined)
  assert.equal(play(1, 0xc0, 19), undefined)
  assert.equal(play(1, 0xb0, 64, 127), undefined)
  const note = play(1, 0x90, 60, 110)!
  assert.equal(note.time, 1.25)
  assert.equal(note.pitch, 60)
  assert.equal(note.program, 19)
  assert.equal(note.machine, 'organ')
  assert.equal(note.velocity, 110 / 127)
  assert.equal(note.channel, 16)
  assert.ok(peak() > 0.01)
  assert.equal(play(1, 0x90, 60, 0), undefined)
  peak(24000)
  assert.ok(peak() > 0.01, 'pedal holds a released organ note')
  play(1, 0xb0, 64, 0)
  peak(72000)
  assert.ok(peak() < 0.003, 'the organ fades when the pedal is released')

  const kick = play(1, 0x99, 36, 110)
  assert.equal(kick?.machine, 'kit')
  assert.equal(kick?.drums, true)
  assert.ok(peak() > 0.01)
  assert.equal(play(1, 0x89, 36, 0), undefined)
  assert.equal(play(1, 0xff), undefined)
  assert.equal(play(1, 0x90, 60, 100)?.program, 0)
  assert.equal(play(0, 0x90, 60, 100)?.machine, 'bells')
  for (const packet of [[0x90, 60], [0x90, 255, 80], [0x90, 60, 200], [0xf8], []]) {
    assert.equal(play(1, ...packet), undefined)
  }
  for (let pitch = 40; pitch < 88; pitch++) play(2, 0x90, pitch, 127)
  const left = new Float32Array(8192)
  const right = new Float32Array(8192)
  synth.render(left, right)
  assert.ok(left.every((sample) => Math.abs(sample) <= 1) && right.every((sample) => Math.abs(sample) <= 1))
})

test('computer keys cover C4 through C5, ignore typing and shortcuts, and release on focus loss', (t) => {
  class Field extends EventTarget {
    isContentEditable = false
    matches() {
      return false
    }
  }
  const target = new Field()
  Object.defineProperty(globalThis, 'window', { value: target, configurable: true })
  Object.defineProperty(globalThis, 'HTMLElement', { value: Field, configurable: true })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'HTMLElement')
  })
  const received: Input[] = []
  const inputs = new LiveInputs((event) => received.push(event))
  const key = (code: string, properties: KeyboardEventInit = {}, type = 'keydown') =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, ...properties }))

  target.isContentEditable = true
  assert.ok(key('KeyA'))
  target.isContentEditable = false
  for (const modifier of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey', 'isComposing', 'repeat']) {
    assert.ok(key('KeyA', { [modifier]: true }))
  }
  for (const code of ['Tab', 'ArrowLeft', 'Space', 'Escape', 'PageDown']) assert.ok(key(code))
  for (const letter of 'AWSEDFTGYHUJK') assert.equal(key('Key' + letter), false)
  assert.deepEqual(
    received.map((event) => event.bytes[1]),
    Array.from({ length: 13 }, (_, i) => i + 60),
  )
  key('KeyA', { metaKey: true }, 'keyup')
  assert.deepEqual(received.at(-1), { port: 0, bytes: [0x80, 60, 0] })
  target.dispatchEvent(new Event('blur'))
  assert.deepEqual(received.at(-1), { port: 0, bytes: [0xb0, 123, 0] })
  inputs.dispose()
  assert.ok(key('KeyA'))
  assert.equal(received.length, 15)
})

test('MIDI attaches only on connect and follows hot-plug without duplicating messages', (t) => {
  const target = new EventTarget()
  Object.defineProperty(globalThis, 'window', { value: target, configurable: true })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window')
  })
  const received: Input[] = []
  const inputs = new LiveInputs((event) => received.push(event))
  const device = Object.assign(new EventTarget(), {
    name: 'Test pianist',
    state: 'connected',
    close: async () => {},
  })
  const access = Object.assign(new EventTarget(), { inputs: new Map([['one', device]]) })
  const emit = (...bytes: number[]) =>
    device.dispatchEvent(Object.assign(new Event('midimessage'), { data: Uint8Array.from(bytes) }))

  emit(0x90, 66, 70)
  assert.equal(received.length, 0)
  assert.deepEqual(inputs.connect(access as unknown as MIDIAccess), ['Test pianist'])
  access.dispatchEvent(new Event('statechange'))
  emit(0xf8)
  emit(0x90, 66, 70)
  device.state = 'disconnected'
  access.dispatchEvent(new Event('statechange'))
  emit(0x90, 66, 70)
  device.state = 'connected'
  access.dispatchEvent(new Event('statechange'))
  emit(0xe0, 0, 64)
  inputs.dispose()
  emit(0x90, 66, 70)
  assert.deepEqual(received, [
    { port: 1, bytes: Uint8Array.of(0x90, 66, 70) },
    { port: 1, bytes: [0xff] },
    { port: 1, bytes: Uint8Array.of(0xe0, 0, 64) },
  ])
})
