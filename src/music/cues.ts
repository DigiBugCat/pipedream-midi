import type { Score } from './score'

// This is deliberately a performance cue sheet. The two echoes of each
// triple are calculated by the mechanism, so each bearing gets one note-on.
type Event = { tick: number; data: number[] }
const ppq = 960,
  tempo = 405405
const toTick = (seconds: number) => Math.round((seconds * 1e6 * ppq) / tempo)
function vlq(n: number) {
  const bytes = [n & 127]
  while (n >= 128) {
    n = Math.floor(n / 128)
    bytes.unshift(128 | (n & 127))
  }
  return bytes
}
const ascii = (s: string) => [...new TextEncoder().encode(s)]
function text(type: number, value: string): Event {
  const bytes = ascii(value)
  return { tick: 0, data: [255, type, ...vlq(bytes.length), ...bytes] }
}
function track(events: Event[], finish: number) {
  let last = 0
  const data: number[] = []
  events.push({ tick: finish, data: [255, 47, 0] })
  for (const { tick, data: payload } of events.sort((a, b) => a.tick - b.tick)) {
    data.push(...vlq(tick - last), ...payload)
    last = tick
  }
  const n = data.length
  return [...ascii('MTrk'), n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, ...data]
}
const layout = {
  large: ['Large triple', 87, 108],
  small: ['Small triple', 65, 104],
  kit: ['Drum kit', 56, 98],
  marimba: ['Gold vibraphone', 66, 108],
  bells: ['Tubular bells', 60, 107],
  rail: ['Wooden rail', 69, 104],
  organ: ['Pipe organ', 87, 88],
} as const
export function midiCues(score: Score) {
  if (score.kind !== 'film') throw Error('Only the film has a reconstructed cue sheet.')
  const end = toTick(score.duration)
  const parts = [
    track(
      [
        text(3, 'Animusic - reconstructed cues'),
        text(1, 'Pipe Dream. One event per launch, with estimated pitches and dynamics.'),
        { tick: 0, data: [255, 81, 3, tempo >>> 16, (tempo >>> 8) & 255, tempo & 255] },
        { tick: 0, data: [255, 88, 4, 4, 2, 24, 8] },
      ],
      end,
    ),
  ]
  const voices = [...new Set(score.notes.map((n) => n.channel))]
  for (const channel of voices) {
    const notes = score.notes.filter((n) => n.channel === channel)
    const { machine, program } = notes[0]
    const [name, pan, gain] = layout[machine]
    const notesOff = new Map<number, Event>()
    const events: Event[] = [
      text(3, name),
      { tick: 0, data: [192 + channel, program] },
      { tick: 0, data: [176 + channel, 7, gain] },
      { tick: 0, data: [176 + channel, 10, pan] },
      { tick: 0, data: [176 + channel, 91, 25] },
    ]
    for (const n of notes) {
      const tick = toTick(n.time),
        off = notesOff.get(n.pitch)
      if (off && off.tick >= tick) off.tick = tick - 1
      events.push({ tick, data: [144 + channel, n.pitch, Math.max(1, Math.round(n.velocity * 127))] })
      const release = { tick: Math.min(end, toTick(n.time + n.duration)), data: [128 + channel, n.pitch, 0] }
      notesOff.set(n.pitch, release)
      events.push(release)
    }
    parts.push(track(events, end))
  }
  return new Uint8Array([
    ...ascii('MThd'),
    0,
    0,
    0,
    6,
    0,
    1,
    0,
    parts.length,
    ppq >> 8,
    ppq & 255,
    ...parts.flat(),
  ])
}
