import { clamp, type Message, type Strike } from './score'

export const secondString = 0.399
export const drumPad = 0.592
export const tripleBank = 96

// The editable sheet has one event per bearing. These extra messages
// belong only to the audio renderer of the built-in Workshop remix.
export function addResponses<T extends { notes: Strike[]; messages: Message[] }>(plan: T): T {
  const notes = plan.notes.slice()
  const messages: Message[] = []
  const parts = new Set<number>()
  const releases = new Map<number, { event: Message; hit: Strike }>()
  const selectBank = (channel: number): Message => ({
    time: 0,
    port: 0,
    bytes: [176 + channel, 0, tripleBank],
  })

  // Apply variations only to the two original triple programs. A custom
  // program in the mixer should play the instrument selected by the user.
  const active = new Set(plan.notes.map((n) => n.channel))
  for (const message of plan.messages) {
    const [status, program] = message.bytes
    if (active.has(status & 15) && ((status === 192 && program === 34) || (status === 193 && program === 25)))
      messages.push(selectBank(status & 15))
    messages.push(message)
  }

  function play(
    n: Strike,
    delay: number,
    channel: number,
    program: number,
    ratio: number,
    length: number,
    pan: number,
    volume: number,
  ) {
    if (!parts.has(channel)) {
      messages.push(selectBank(channel), { time: 0, port: 0, bytes: [192 + channel, program] })
      for (const [cc, value] of [
        [7, volume],
        [10, pan],
        [91, 25],
      ])
        messages.push({ time: 0, port: 0, bytes: [176 + channel, cc, value] })
      parts.add(channel)
    }
    const time = n.time + delay,
      key = channel * 128 + n.pitch
    const last = releases.get(key)
    if (last && last.event.time >= time) {
      last.event.time = time - 0.001
      last.hit.duration = last.event.time - last.hit.time
    }
    const velocity = clamp(Math.round(127 * n.velocity * ratio), 1, 127)
    const hit = { ...n, velocity: velocity / 127, time, channel, program, duration: length }
    notes.push(hit)
    const off = { time: time + length, port: 0, bytes: [128 + channel, n.pitch, 0] }
    messages.push({ time, port: 0, bytes: [144 + channel, n.pitch, velocity] }, off)
    releases.set(key, { event: off, hit })
  }

  for (const n of plan.notes) {
    if (n.channel === 0 && n.program === 34) {
      play(n, secondString, 5, 33, 0.98, 0.311, 40, 116)
      play(n, drumPad, 7, 117, 0.96, 0.181, 76, 118)
    } else if (n.channel === 1 && n.program === 25) {
      play(n, secondString, 6, 28, 0.94, 0.224, 52, 103)
      play(n, drumPad, 8, 115, 0.92, 0.137, 61, 98)
    }
  }
  notes.sort((a, b) => a.time - b.time)
  messages.sort((a, b) => a.time - b.time)
  return { ...plan, notes, messages }
}
