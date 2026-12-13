// Pitch stays in MIDI space. Folding keys to a physical lane is a visual operation only.
export const machines = {
  large: 'Large triple',
  small: 'Small triple',
  kit: 'Drum kit',
  marimba: 'Vibraphone / marimba',
  bells: 'Tubular bells',
  rail: 'Monorail',
  organ: 'Pipe organ',
} as const
export type Machine = keyof typeof machines
export const machineIds = Object.keys(machines) as Machine[]

export const programs = [
  'Grand piano',
  'Bright piano',
  'Electric grand',
  'Honky-tonk piano',
  'Electric piano 1',
  'Electric piano 2',
  'Harpsichord',
  'Clavinet',
  'Celesta',
  'Glockenspiel',
  'Music box',
  'Vibraphone',
  'Marimba',
  'Xylophone',
  'Tubular bells',
  'Dulcimer',
  'Drawbar organ',
  'Percussive organ',
  'Rock organ',
  'Church organ',
  'Reed organ',
  'Accordion',
  'Harmonica',
  'Tango accordion',
  'Nylon guitar',
  'Steel guitar',
  'Jazz guitar',
  'Clean guitar',
  'Muted guitar',
  'Overdrive guitar',
  'Distortion guitar',
  'Guitar harmonics',
  'Acoustic bass',
  'Fingered bass',
  'Picked bass',
  'Fretless bass',
  'Slap bass 1',
  'Slap bass 2',
  'Synth bass 1',
  'Synth bass 2',
  'Violin',
  'Viola',
  'Cello',
  'Contrabass',
  'Tremolo strings',
  'Pizzicato strings',
  'Harp',
  'Timpani',
  'Strings 1',
  'Strings 2',
  'Synth strings 1',
  'Synth strings 2',
  'Choir',
  'Voice oohs',
  'Synth voice',
  'Orchestra hit',
  'Trumpet',
  'Trombone',
  'Tuba',
  'Muted trumpet',
  'French horn',
  'Brass section',
  'Synth brass 1',
  'Synth brass 2',
  'Soprano sax',
  'Alto sax',
  'Tenor sax',
  'Baritone sax',
  'Oboe',
  'English horn',
  'Bassoon',
  'Clarinet',
  'Piccolo',
  'Flute',
  'Recorder',
  'Pan flute',
  'Blown bottle',
  'Shakuhachi',
  'Whistle',
  'Ocarina',
  'Square lead',
  'Saw lead',
  'Calliope',
  'Chiff lead',
  'Charang',
  'Voice lead',
  'Fifths lead',
  'Bass & lead',
  'New age',
  'Warm pad',
  'Polysynth',
  'Choir pad',
  'Bowed pad',
  'Metallic pad',
  'Halo pad',
  'Sweep pad',
  'Rain',
  'Soundtrack',
  'Crystal',
  'Atmosphere',
  'Brightness',
  'Goblins',
  'Echoes',
  'Sci-fi',
  'Sitar',
  'Banjo',
  'Shamisen',
  'Koto',
  'Kalimba',
  'Bagpipe',
  'Fiddle',
  'Shanai',
  'Tinkle bell',
  'Agogô',
  'Steel drums',
  'Woodblock',
  'Taiko',
  'Melodic tom',
  'Synth drum',
  'Reverse cymbal',
  'Fret noise',
  'Breath',
  'Seashore',
  'Birdsong',
  'Telephone',
  'Helicopter',
  'Applause',
  'Gunshot',
]

export interface Strike {
  time: number
  duration: number
  pitch: number
  velocity: number
  channel: number
  program: number
  machine: Machine
  // Explicit GS/XG rhythm parts can override the usual channel 10 convention.
  drums?: boolean
}
export interface Message {
  time: number
  port: number
  bytes: number[]
}
export interface Part {
  channel: number
  name: string
  program: number
  count: number
  drums: boolean
}
export interface Score {
  title: string
  artist: string
  kind: 'midi' | 'film'
  reconstructContacts?: boolean
  duration: number
  notes: Strike[]
  messages: Message[]
  parts: Part[]
  tempos: { time: number; bpm: number }[]
}
export type PartSetting = {
  program?: number
  machine?: Machine
  muted?: boolean
  solo?: boolean
  level?: number
}
export type Mix = Record<number, PartSetting>
export const preRoll = 1.12
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const mod = (x: number, n: number) => ((x % n) + n) % n

export function instrument(program: number, pitch: number, drums: boolean): Machine {
  if (drums) return 'kit'
  if (program <= 7) return program === 6 || program === 7 ? 'rail' : 'marimba'
  if (program <= 15)
    return [8, 9, 10, 14].includes(program) ? 'bells' : [13, 15].includes(program) ? 'rail' : 'marimba'
  if (program <= 23) return 'organ'
  if (program <= 31) return 'small'
  if (program <= 39) return 'large'
  if (program <= 46) return program === 42 || program === 43 || pitch < 50 ? 'large' : 'small'
  if (program === 47) return 'kit'
  if (program <= 51) return pitch < 55 ? 'large' : 'small'
  if (program <= 79) return 'organ'
  if (program <= 87) return program === 87 ? 'large' : 'rail'
  if (program <= 103) return [89, 90, 91, 92, 95].includes(program) ? 'organ' : 'bells'
  if (program <= 111) return [109, 111].includes(program) ? 'organ' : program === 108 ? 'marimba' : 'small'
  if (program <= 115) return program === 112 ? 'bells' : program === 115 ? 'rail' : 'marimba'
  return 'kit'
}

export type MidiSystem = 'gm' | 'gm2' | 'gs' | 'xg'

// Same whole-synth resets as the SoundFont processor, including when a reset
// is sent on a port other than the first.
export function systemReset(b: number[]): MidiSystem | undefined {
  if (b[0] !== 0xf0) return
  if (b[1] === 0x7e && b[3] === 9) {
    if (b[4] === 1) return 'gm'
    if (b[4] === 2) return 'gs'
    if (b[4] === 3) return 'gm2'
  }
  if (b.length >= 11 && b[1] === 0x41 && b[3] === 0x42 && b[4] === 0x12 && b[6] === 0 && b[7] === 127) {
    if (b[5] === 0 && (b[8] === 0 || b[8] === 1)) return 'gs'
    if (b[5] === 0x40 || b[5] === 0x50) {
      if (b[8] === 0) return 'gs'
      if (b[8] === 127) return 'gm'
    }
  }
  if (
    b.length >= 9 &&
    b[1] === 0x43 &&
    b[3] === 0x4c &&
    b[4] === 0 &&
    b[5] === 0 &&
    (b[6] === 126 || b[6] === 127)
  )
    return 'xg'
}

// XG and GM2 choose rhythm parts with bank MSB. Keep this choice when a
// user overrides the program and discards the file's variation bank.
export function defaultBank(system: MidiSystem, drums: boolean) {
  if (system === 'gm2') return drums ? 120 : 121
  return system === 'xg' && drums ? 127 : 0
}

export function applyMix(base: Score, mix: Mix): Score {
  if (!Object.keys(mix).length) return base
  const settings: Record<number, PartSetting & { level: number }> = {}
  for (const [channel, part] of Object.entries(mix)) {
    const { program, level } = part
    settings[Number(channel)] = {
      ...part,
      program:
        program !== undefined && Number.isFinite(program) ? clamp(Math.round(program), 0, 127) : undefined,
      level: level !== undefined && Number.isFinite(level) ? Math.max(0, level) : 1,
    }
  }
  const solo = Object.values(settings).some((p) => p.solo)
  const silence = (c: number) =>
    settings[c]?.muted || (solo && !settings[c]?.solo) || settings[c]?.level === 0
  const scaleVelocity = (velocity: number, level: number) => clamp(Math.round(velocity * level), 1, 127)
  const notes: Strike[] = []
  for (const n of base.notes) {
    if (silence(n.channel)) continue
    const p = settings[n.channel]
    if (!p) {
      notes.push(n)
      continue
    }
    const program = p.program ?? n.program
    const velocity = p.level === 1 ? n.velocity : scaleVelocity(n.velocity * 127, p.level) / 127
    const drums = n.drums ?? n.channel % 16 === 9
    notes.push({
      ...n,
      program,
      velocity,
      machine: p.machine ?? (p.program === undefined ? n.machine : instrument(program, n.pitch, drums)),
    })
  }
  const messages: Message[] = []
  // Inject a patch immediately before the first note, including after GM resets.
  const patched = new Map<number, boolean>()
  let system: MidiSystem = 'gs',
    ordinal = 0
  for (const e of base.messages) {
    const [status, pitch, velocity] = e.bytes
    const c = e.port * 16 + (status & 15),
      type = status & 240
    if (type === 240) {
      system = systemReset(e.bytes) ?? system
      patched.clear()
      messages.push(e)
      continue
    }
    const p = settings[c]
    const noteOn = type === 144 && velocity > 0
    const note = noteOn ? base.notes[ordinal++] : undefined
    if (noteOn && silence(c)) continue
    if (p?.program !== undefined) {
      if (type === 192 || (type === 176 && (pitch === 0 || pitch === 32))) continue
      const drums = note?.drums ?? c % 16 === 9
      if (noteOn && patched.get(c) !== drums) {
        if (system === 'gm2' || system === 'xg') {
          messages.push({ ...e, bytes: [176 + (c % 16), 0, defaultBank(system, drums)] })
        }
        messages.push({ ...e, bytes: [192 + (c % 16), p.program] })
        patched.set(c, drums)
      }
    }
    messages.push(
      p && p.level !== 1 && noteOn ? { ...e, bytes: [status, pitch, scaleVelocity(velocity, p.level)] } : e,
    )
  }
  return { ...base, notes, messages }
}

export function lowerBound<T extends { time: number }>(notes: T[], time: number): number {
  let a = 0,
    b = notes.length
  while (a < b) {
    const mid = (a + b) >>> 1
    if (notes[mid].time < time) a = mid + 1
    else b = mid
  }
  return a
}
