import assert from 'node:assert/strict'
import test from 'node:test'
import { AudioSample, AudioSampleSource, Output, WavOutputFormat } from 'mediabunny'
import { abortable, clipAudio, movieFile, movieTiming } from '../src/export/media'

test('abort interrupts setup, preserves the reason and skips work on a pre-aborted signal', async () => {
  const controller = new AbortController()
  const reason = new DOMException('Export cancelled', 'AbortError')
  const pending = abortable(controller.signal, () => new Promise(() => {}))
  controller.abort(reason)
  await assert.rejects(pending, (error) => error === reason)
  await assert.rejects(
    abortable(controller.signal, () => assert.fail('unexpected setup')),
    (error) => error === reason,
  )
})

test('trims at frame boundaries do not render an extra frame after a long seek', () => {
  const start = 3600.2
  const timing = movieTiming(start, start + 0.1, 30, 7200)
  assert.equal(timing.count, 3)
  assert.equal(timing.frameRate, 30)
  assert.ok(Math.abs(timing.frameDuration(2) - 1 / 30) < 1e-12)
})

test('fractional frame rates and partial last frames cover exactly the requested duration', () => {
  const fps = 30000 / 1001
  const { count, frameDuration, duration, frameRate } = movieTiming(0.75, 203.023688, fps, 203.023688)
  assert.equal(count, 6063)
  assert.equal(frameRate, undefined)
  assert.equal(frameDuration(0), 1 / fps)
  assert.ok(frameDuration(count - 1) > 0 && frameDuration(count - 1) < 1 / fps)
  assert.equal((count - 1) / fps + frameDuration(count - 1), duration)
  assert.equal(movieTiming(0, 0.001, 60, 1).frameDuration(0), 0.001)
})

test('invalid intervals and frame rates are rejected before rendering', () => {
  for (const [start, end] of [
    [-1, 2],
    [1, 1],
    [2, 1],
    [0, 11],
    [NaN, 1],
    [1, Infinity],
  ])
    assert.throws(() => movieTiming(start, end, 30, 10), /range/)
  for (const fps of [0, -30, Infinity, NaN]) assert.throws(() => movieTiming(0, 10, fps, 10), /frame rate/)
})

test('a film trim keeps whole PCM frames, rebases the cut, and removes decoder preroll', () => {
  const rate = 48000
  const start = 123.45 + 2 / rate
  const samples: number[] = []
  const timestamps: number[] = []
  for (const offset of [-4, 0, 4, 8, 12]) {
    const packet = new AudioSample({
      format: 'f32-planar',
      numberOfChannels: 1,
      sampleRate: rate,
      timestamp: 123.45 + offset / rate,
      data: new Float32Array([offset, offset + 1, offset + 2, offset + 3]),
    })
    const trimmed = clipAudio(packet, start, 7 / rate)
    if (trimmed) {
      timestamps.push(trimmed.timestamp)
      const data = new Float32Array(trimmed.numberOfFrames)
      trimmed.copyTo(data, { planeIndex: 0 })
      samples.push(...data)
      trimmed.close()
    }
    packet.close()
  }
  assert.deepEqual(timestamps, [0, 2 / rate, 6 / rate])
  assert.deepEqual(samples, [2, 3, 4, 5, 6, 7, 8])
})

test('the export target honors seek-back header writes after several megabytes of media', async () => {
  const file = movieFile()
  const output = new Output({ target: file.target, format: new WavOutputFormat() })
  const audio = new AudioSampleSource({ codec: 'pcm-s16' })
  output.addAudioTrack(audio)
  await output.start()
  const data = new Int16Array(48000 * 2)
  data[0] = 1234
  data[data.length - 1] = -1234
  for (let i = 0; i < 24; i++) {
    const packet = new AudioSample({
      format: 's16',
      numberOfChannels: 2,
      sampleRate: 48000,
      timestamp: i,
      data,
    })
    try {
      await audio.add(packet)
    } finally {
      packet.close()
    }
  }
  await output.finalize()
  const movie = file.blob('audio/wav')
  const header = new DataView(await movie.slice(0, 12).arrayBuffer())
  assert.equal(header.getUint32(4, true), movie.size - 8)
  const audioSize = data.byteLength * 24
  const dataHeader = new DataView(await movie.slice(-audioSize - 4, -audioSize + 2).arrayBuffer())
  assert.equal(dataHeader.getUint32(0, true), audioSize)
  assert.equal(dataHeader.getInt16(4, true), 1234)
  const last = new DataView(await movie.slice(-2).arrayBuffer())
  assert.equal(last.getInt16(0, true), -1234)
})
