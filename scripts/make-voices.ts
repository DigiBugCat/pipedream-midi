/**
 * Bake the resonators into a SoundFont shared by live play, the file player
 * and the movie renderer. All PCM is synthesized. Partial frequencies,
 * attack times and decay rates are estimates from the supplied recording.
 */
import { writeFileSync } from 'node:fs'
import {
  BasicSoundBank,
  BasicPreset,
  BasicInstrument,
  BasicSample,
  GeneratorTypes as G,
  Modulator,
  ModulatorSource,
  ModulatorControllerSources,
  ModulatorCurveTypes,
} from 'spessasynth_core'
import { tripleBank } from '../src/music/contacts'

const rate = 32000
const bank = new BasicSoundBank()
bank.soundBankInfo.name = 'Pipe Dream • Workshop'
bank.soundBankInfo.creationDate = new Date('2026-01-01T00:00:00Z')
bank.soundBankInfo.software = 'Pipe Dream'
const tau = Math.PI * 2
const timecents = (seconds: number) => Math.round(1200 * Math.log2(seconds))
const clamp = (x: number) => Math.min(1, Math.max(0, x))
type Mode = [hz: number, amplitude: number, attackMs: number, decayMs: number, phase?: number]
type Instrument = {
  program: number
  name: string
  volume: number
  duration: number
  release: number
  reverb: number
  body: (f: number) => Mode[]
  strike?: Mode[]
  noise: number
  pan?: number
  // The remix's triple responses use a separate variation bank. They
  // shouldn't replace a guitarist's or bassist's ordinary GM instrument.
  triple?: boolean
  roots?: [low: number, high: number, interval: number]
}

const voices: Instrument[] = [
  {
    program: 11,
    name: 'Gold vibraphone',
    volume: 0.43,
    duration: 2.64,
    release: 5.2,
    reverb: 105,
    noise: 0.024,
    pan: 22,
    body: (f) => [
      [f * 1.0012, 1, 44, 345],
      [f * 4.0143, 0.4, 20, 207, 1.3],
      [9.925 * f, 0.27, 13.8, 42, 0.65],
      [15.861 * f, 0.17, 9, 39, 2.51],
      [f * 4.022, 0.046, 49, 328, 0.56],
      [1.003 * f, 0.055, 62, 490, 1.52],
    ],
    strike: [[2841, 0.53, 8, 80, 0.22]],
  },
  {
    program: 12,
    name: 'Rosewood marimba',
    volume: 0.5,
    duration: 1.69,
    release: 2.03,
    reverb: 58,
    noise: 0.112,
    pan: -24,
    body: (f) => [
      [f, 1, 8, 259],
      [f * 4.058, 0.234, 4.1, 77, 0.11],
      [2.04 * f, 0.13, 3, 52],
      [f * 9.62, 0.087, 3.1, 28, 2],
      [f * 0.997, 0.108, 19, 146, 0.81],
    ],
  },
  {
    program: 13,
    name: 'Rail xylophone',
    volume: 0.395,
    duration: 1.94,
    release: 1.94,
    reverb: 36,
    noise: 0.201,
    pan: 39,
    body: (f) => [
      [f, 1, 24, 297],
      [f * 4.0146, 0.698, 14.5, 98, 1.22],
      [9.327 * f, 0.295, 9, 14, 2.65],
      [f * 2.95, 0.11, 2.2, 32, 2],
    ],
    strike: [[2666, 0.56, 7, 12, 1.52]],
  },
  {
    // At G5 the long modes are near 784, 1150 and 1585 Hz. The short
    // metallic attack has two independent resonances near 2049 and 2579.
    program: 14,
    name: 'Suspended chimes',
    volume: 0.288,
    duration: 5.75,
    release: 9.4,
    reverb: 159,
    noise: 0.084,
    roots: [32, 92, 6],
    body: (f) => [
      [f * 0.611, 0.68, 5, 105, 0.58],
      [f * 1.0006, 1, 83, 1060],
      [f * 0.9984, 0.22, 119, 1140, 1.69],
      [f * 1.4665, 0.736, 74, 1040, 2.07],
      [f * 2.0218, 0.541, 20, 731, 0.35],
      [f * 2.644, 0.29, 23, 429, 1.24],
      [f * 3.37, 0.112, 6, 135, 1.83],
    ],
    strike: [
      [1557, 0.727, 10, 128, 1.7],
      [1960, 0.629, 8, 80, 0.14],
    ],
  },
  {
    // The first pluck has a thin, bright pick transient and a set of
    // slightly stretched upper harmonics. The second is much rounder.
    program: 34,
    name: 'Copper course',
    triple: true,
    roots: [25, 55, 3],
    volume: 0.228,
    duration: 1.08,
    release: 1.05,
    reverb: 131,
    noise: 0.518,
    body: (f) => [
      [f, 1.08, 24, 93],
      [2.005 * f, 0.987, 18, 91, 1.4],
      [3.003 * f, 1, 16, 151, 2.67],
      [4.012 * f, 0.884, 19, 149, 1.23],
      [5.014 * f, 0.634, 21, 156, 0.195],
      [6.012 * f, 0.168, 12, 95, 2.1],
      [9.02 * f, 0.27, 8, 105, 0.23],
      [10.043 * f, 0.755, 11, 121, 2.78],
      [13.08 * f, 0.16, 7, 86, 1.38],
      [17.15 * f, 0.192, 4.5, 135, 1.06],
      [18.16 * f, 0.165, 5.5, 56, 2.5],
      [28.7 * f, 0.184, 6, 46, 0.17],
      [40.73 * f, 0.175, 4, 42, 1.54],
      [51.254 * f, 0.192, 4, 56, 0.94],
      [62.066 * f, 0.125, 2, 32, 2.47],
      [71.528 * f, 0.129, 3, 26, 2.15],
      [82.34 * f, 0.092, 3, 24, 2.16],
    ],
  },
  {
    program: 33,
    name: 'Wound return',
    triple: true,
    roots: [25, 55, 3],
    volume: 0.562,
    duration: 1.23,
    release: 1.1,
    reverb: 85,
    noise: 0.071,
    body: (f) => [
      [f * 1.002, 1, 22, 189, 0.9],
      [2.01 * f, 0.737, 18, 176, 1.91],
      [3.015 * f, 0.423, 21, 151, 1.34],
      [4.035 * f, 0.248, 13, 119, 2.85],
      [5.04 * f, 0.083, 8, 85, 0.29],
      [7.044 * f, 0.103, 5, 78, 1.39],
      [8.067 * f, 0.055, 5, 56, 1.87],
      [12.148 * f, 0.066, 4, 43, 0.34],
      [21.587 * f, 0.063, 3, 36, 2.71],
      [32.736 * f, 0.095, 3, 39, 0.96],
      [38.712 * f, 0.055, 4, 32, 1.69],
      [43.728 * f, 0.057, 4, 46, 1.41],
      [51.651 * f, 0.067, 3, 48, 1.72],
      [55.553 * f, 0.063, 3, 37, 0.04],
    ],
  },
  {
    // The tuned skin sounds a cluster around the third partial with
    // brighter, short modes from the rim.
    program: 117,
    name: 'Copper rack skin',
    triple: true,
    roots: [25, 55, 3],
    volume: 0.47,
    duration: 0.63,
    release: 1.12,
    reverb: 103,
    noise: 0.647,
    body: (f) => [
      [f * 3.01, 0.88, 14, 69, 0.31],
      [f * 2.792, 0.76, 25, 53, 2.19],
      [f * 4.104, 0.46, 10, 64, 0.62],
      [f * 2.565, 0.368, 8, 38, 1.9],
      [f * 6.419, 0.143, 5, 28, 1.3],
      [f * 10.23, 0.17, 3, 21, 0.18],
      [f * 15.26, 0.136, 2, 28, 2.41],
      [f * 46.33, 0.069, 3, 29, 2.03],
      [f * 48.062, 0.077, 2, 24, 0.37],
      [f * 55.56, 0.063, 2, 21, 0.64],
    ],
  },
  {
    program: 25,
    name: 'Fine course',
    triple: true,
    roots: [55, 63, 2],
    volume: 0.375,
    duration: 0.88,
    release: 1.3,
    reverb: 88,
    noise: 0.162,
    body: (f) => [
      [f, 1, 9, 112, 0.51],
      [f * 2.008, 0.411, 5, 93, 1.54],
      [f * 3.012, 0.353, 6, 102, 1.36],
      [f * 4.01, 0.205, 7, 86, 0.1],
      [f * 10.032, 0.394, 4, 85, 1.51],
      [f * 16.11, 0.137, 4, 62, 0.75],
      [f * 35.221, 0.163, 4, 52, 1.68],
      [f * 22.207, 0.111, 3, 44, 2.09],
      [f * 25.284, 0.107, 2, 55, 0.61],
      [f * 37.876, 0.089, 3, 52, 1.8],
    ],
  },
  {
    program: 28,
    name: 'Fine return',
    triple: true,
    roots: [55, 63, 2],
    volume: 0.362,
    duration: 0.92,
    release: 1.24,
    reverb: 92,
    noise: 0.046,
    body: (f) => [
      [f * 1.003, 0.96, 13, 118],
      [f * 2.008, 1, 8, 106, 2.1],
      [f * 3.018, 0.443, 7, 114, 1.15],
      [f * 4.023, 0.169, 3, 82, 1.67],
      [f * 7.055, 0.178, 5, 68, 0.48],
    ],
  },
  {
    program: 115,
    name: 'Fine rack skin',
    triple: true,
    roots: [55, 63, 2],
    volume: 0.265,
    duration: 0.54,
    release: 1.03,
    reverb: 63,
    noise: 0.316,
    body: (f) => [
      [f * 2.477, 0.95, 9, 59, 0.84],
      [f * 2.648, 0.72, 13, 64, 2.53],
      [f * 2.266, 0.59, 7, 45, 1.17],
      [f * 3.593, 0.494, 4, 36, 2.03],
      [f * 5.07, 0.339, 2, 27, 0.02],
      [f * 9.74, 0.142, 2, 14, 0.91],
    ],
  },
]

function render(
  modes: Mode[],
  seconds: number,
  noiseLevel: number,
  root: number,
  amp: number,
  rotor: boolean,
) {
  const output = new Float32Array(Math.ceil(seconds * rate))
  for (const [hz, level, ms, decay, phase = 0] of modes) {
    const scaled = level * amp * clamp((0.448 * rate - hz) / 1750)
    if (scaled <= 0) continue
    const peak = ms * 0.001
    const rolloff = 0.001 * decay
    const end = Math.min(output.length, Math.ceil(rate * (peak + rolloff * 9.5)))
    for (let i = 0; i < end; i++) {
      const t = i / rate
      const gain = t < peak ? Math.sin(0.5 * Math.PI * (t / peak) ** 0.72) : Math.exp(-(t - peak) / rolloff)
      output[i] += scaled * gain * Math.sin(tau * t * hz + phase)
    }
  }
  let seed = 741 + root * 123,
    slow = 0,
    fast = 0,
    peak = 0
  for (let i = 0; i < output.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    slow += 0.144 * (noise - slow)
    fast += 0.59 * (noise - fast)
    // The motor changes radiated level, not the pitch of the bar.
    if (rotor) output[i] *= 1 + 0.039 * Math.sin(tau * 3.73 * t + 0.67) * clamp(t * 18)
    output[i] +=
      amp *
      noiseLevel *
      (fast - slow) *
      Math.exp(-t * (noiseLevel > 0.37 ? 72 : noiseLevel > 0.15 ? 144 : 109)) *
      clamp(t * 2050)
    output[i] *= clamp((seconds - t) / 0.043)
    peak = Math.max(peak, Math.abs(output[i]))
  }
  if (peak > 0.98) for (let i = 0; i < output.length; i++) output[i] *= 0.98 / peak
  return output
}

function addZone(
  instrument: BasicInstrument,
  name: string,
  key: number,
  min: number,
  max: number,
  pcm: Float32Array,
  voice: Instrument,
  contact = false,
) {
  const sample = new BasicSample(name, rate, key, 0, 1, 0, 0)
  sample.setAudioData(pcm, rate)
  bank.addSamples(sample)
  const zone = instrument.createZone(sample)
  zone.keyRange = { min, max }
  zone.setGenerator(G.releaseVolEnv, timecents(voice.release))
  zone.setGenerator(G.reverbEffectsSend, voice.reverb)
  zone.setGenerator(G.scaleTuning, contact ? 25 : 100)
  zone.setGenerator(G.pan, contact ? -24 : (voice.pan ?? 0))
  if (contact) {
    // Quieter strokes excite less of the high attack, even after matching
    // loudness. Leave the default GM velocity curve on the resonator.
    const velocity = new ModulatorSource(
      ModulatorControllerSources.noteOnVelocity,
      ModulatorCurveTypes.linear,
      false,
      false,
      true,
    )
    zone.addModulators(new Modulator(velocity, undefined, G.initialAttenuation, 100))
  }
}

for (const v of voices) {
  const preset = new BasicPreset(bank)
  preset.name = v.name
  preset.program = v.program
  if (v.triple) preset.bankMSB = tripleBank
  const instrument = new BasicInstrument()
  instrument.name = v.name
  bank.addPresets(preset)
  bank.addInstruments(instrument)
  preset.createZone(instrument)
  const [lo, hi, step] = v.roots ?? [28, 92, 4]
  for (let key = lo; key <= hi; key += step) {
    const root = 440 * 2 ** ((key - 69) / 12)
    const high = clamp((key - 60) / 34)
    const pcm = render(v.body(root), v.duration, v.noise, key, v.volume * (1 - 0.17 * high), v.program === 11)
    const first = key === lo ? 0 : key - Math.floor(step / 2)
    const last = key === hi ? 127 : key + Math.ceil(step / 2) - 1
    addZone(instrument, 'Body ' + v.program + ' ' + key, key, first, last, pcm, v)
  }
  // The contact resonance rises just three semitones per octave.
  if (v.strike) {
    const length = Math.max(...v.strike.map(([, , ms, decay]) => (ms + decay * 8) / 1000))
    const pcm = render(v.strike, length, 0, 60, v.volume, false)
    addZone(instrument, 'Contact ' + v.program, 60, 0, 127, pcm, v, true)
  }
}
// Keep the GM kit's recorded drumheads, velocity layers and choke groups.
// Add the short resonances where metal meets the stand. The player attaches
// these zones to the standard drum preset. Other kits are left alone.
const stand = new BasicInstrument()
stand.name = 'Percussion stand'
bank.addInstruments(stand)
const rack = new BasicPreset(bank)
rack.name = stand.name
rack.bankMSB = tripleBank
rack.program = 118
bank.addPresets(rack)
rack.createZone(stand)

function accent(key: number, modes: Mode[], level: number, pan: number, hiss = 0, decay = 0.025) {
  const length = Math.max(0.34, decay * 7)
  const pcm = render(modes, length, 0.15, key, level, false)
  if (hiss) {
    let seed = 7019 * key,
      previous = 0
    // Short, band-limited sizzle. Different deterministic sequences keep
    // the snare wires and the open and closed hats from phasing together.
    for (let i = 0; i < pcm.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const t = i / rate
      const white = seed / 2147483648 - 1
      pcm[i] += hiss * (white - previous) * Math.exp(-t / decay) * clamp(t * 600) * clamp((length - t) * 70)
      previous = white
    }
  }
  const sample = new BasicSample('Stand ' + key, rate, key, 0, 1, 0, 0)
  sample.setAudioData(pcm, rate)
  bank.addSamples(sample)
  const zone = stand.createZone(sample)
  zone.keyRange = { min: key, max: key }
  zone.setGenerator(G.releaseVolEnv, timecents(3.3))
  zone.setGenerator(G.reverbEffectsSend, 52)
  zone.setGenerator(G.pan, pan)
  if ([42, 44, 46].includes(key)) zone.setGenerator(G.exclusiveClass, 1)
}
accent(
  56,
  [
    [466, 1, 3, 49],
    [416, 0.78, 6, 38, 0.32],
    [3801, 0.497, 3, 39, 1.97],
    [2363, 0.24, 5, 35, 2.26],
    [4963, 0.18, 3, 27],
  ],
  0.212,
  78,
)
accent(
  76,
  [
    [890, 1, 1.9, 29],
    [801, 0.74, 2.4, 27, 0.7],
    [1957, 0.68, 1.4, 18, 2.1],
    [3246, 0.34, 1, 22, 1.73],
  ],
  0.155,
  27,
)
accent(
  77,
  [
    [737, 1, 1.8, 36],
    [708, 0.69, 2.2, 29, 0.87],
    [1599, 0.8, 1.2, 22, 2.3],
    [3143, 0.425, 1, 22, 1.51],
  ],
  0.173,
  86,
)
accent(
  38,
  [
    [218, 1, 5, 49],
    [318, 0.41, 3, 30, 1.22],
    [4425, 0.23, 5, 32],
    [2915, 0.23, 4, 36, 2.23],
  ],
  0.163,
  9,
  0.061,
  0.061,
)
accent(
  36,
  [
    [83, 1, 12, 114, 0.21],
    [78, 0.58, 18, 108, 0.43],
    [170, 0.26, 6, 51],
  ],
  0.177,
  -126,
  0.031,
  0.013,
)
for (const key of [42, 44, 46]) {
  const open = key === 46
  accent(
    key,
    [
      [7794, 1, 5, open ? 105 : 16],
      [8157, 0.91, 4, open ? 75 : 17, 0.46],
      [8124, 0.65, 2, open ? 62 : 16, 1.53],
      [13539, 0.55, 9, open ? 70 : 22, 2.19],
    ],
    open ? 0.061 : 0.039,
    53,
    open ? 0.098 : 0.073,
    open ? 0.105 : 0.027,
  )
}

writeFileSync('src/assets/Foundry.sf2', new Uint8Array(bank.writeSF2()))
