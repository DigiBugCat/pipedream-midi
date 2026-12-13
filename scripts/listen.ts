// Render a matched listening test through the same SoundFont path as the
// player. Only the program and bank change. No audio from the film is used.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createSynth, sampleRate, SynthStream } from '../src/music/synth'
import type { Message } from '../src/music/score'

const gm = new URL(import.meta.resolve('generaluser/GeneralUser.sf2'))
const foundry = new URL('../src/assets/Foundry.sf2', import.meta.url)
const load = (source: URL) => new Uint8Array(readFileSync(source)).buffer
const stock = createSynth(load(gm))
const workshop = createSynth(load(gm), load(foundry))
const phrase = [
  [0.08, 67, 110, 0.5],
  [0.64, 72, 95, 0.315],
  [0.998, 70, 87, 0.28],
  [1.385, 65, 98, 0.155],
  [1.612, 67, 86, 0.227],
  [1.91, 60, 102, 0.91],
]
const takes = [
  ['Previous marimba', stock, 12],
  ['Gold vibraphone', workshop, 11],
  ['Rosewood marimba', workshop, 12],
  ['Rail xylophone', workshop, 13],
  ['Tubular bells', workshop, 14],
] as const

function ffmpeg(input: Float32Array, ...args: string[]) {
  const result = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-nostats',
      '-f',
      'f32le',
      '-ar',
      String(sampleRate),
      '-ac',
      '2',
      '-i',
      '-',
      ...args,
    ],
    { input: new Uint8Array(input.buffer), encoding: 'utf8' },
  )
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(result.stderr)
  return result.stderr
}

try {
  await Promise.all([stock.ready, workshop.ready])
  const length = 4 * sampleRate
  const stereo = new Float32Array(length * 2 * takes.length)
  for (const [i, [name, synth, program]] of takes.entries()) {
    const messages: Message[] = [{ time: 0, bytes: [192, program], port: 0 }]
    for (const [time, key, velocity, duration] of phrase) {
      messages.push(
        { time, port: 0, bytes: [144, key, velocity] },
        { time: time + duration, port: 0, bytes: [128, key, 0] },
      )
    }
    const stream = new SynthStream(synth, { notes: [], messages, start: 0, duration: 4, speed: 1 })
    const { left, right } = stream.render(length)
    const clip = new Float32Array(2 * length)
    for (let j = 0; j < length; j++) {
      // Leave a little silence between the five passes.
      const fade = Math.max(0, Math.min(1, (3.86 - j / sampleRate) / 0.14))
      clip[j * 2] = left[j] * fade
      clip[j * 2 + 1] = right[j] * fade
    }
    const log = ffmpeg(clip, '-af', 'ebur128=framelog=verbose', '-f', 'null', '-')
    const lufs = Number(log.match(/I:\s+(-?[\d.]+) LUFS/)?.[1])
    if (!Number.isFinite(lufs)) throw Error('Could not measure the loudness of ' + name)
    const gain = 10 ** ((-17 - lufs) / 20)
    let peak = 0
    for (let j = 0; j < clip.length; j++) {
      clip[j] *= gain
      peak = Math.max(peak, Math.abs(clip[j]))
    }
    if (peak > 0.95) throw Error('Not enough headroom for ' + name)
    stereo.set(clip, i * length * 2)
    console.log(i * 4 + 's', name, '·', lufs, 'LUFS before matching')
  }
  mkdirSync('dist/performances', { recursive: true })
  ffmpeg(stereo, '-y', '-c:a', 'pcm_s16le', 'dist/performances/Mallets - same notes.wav')
  ffmpeg(
    stereo,
    '-y',
    '-c:a',
    'aac',
    '-b:a',
    '224k',
    '-metadata',
    'title=Five sounds, same six notes',
    '-movflags',
    '+faststart',
    'dist/performances/Mallets - same notes.m4a',
  )
  const embed = (path: string) => readFileSync(path).toString('base64')
  const card = readFileSync('scripts/listening-card.html', 'utf8')
    .replace('__SOUND__', embed('dist/performances/Mallets - same notes.m4a'))
    .replace(/__(previous|gold|wood|rail|bells)__/g, (_, name) => embed('assets/listening/' + name + '.webp'))
  writeFileSync('dist/performances/Compare the instruments.html', card)
} finally {
  stock.destroy()
  workshop.destroy()
}
