import type { SpessaSynthProcessor } from 'spessasynth_core'
import { synthesizer, outputLevel } from './bank'
import { activeNotes } from './midi'
import { lowerBound, type Message, type Strike } from './score'

export const sampleRate = 44100
export type RenderPlan = {
  reconstructContacts?: boolean
  messages: Message[]
  notes: Strike[]
  duration: number
  start: number
  speed: number
}

export function createSynth(data: ArrayBuffer, workshopData?: ArrayBuffer) {
  return synthesizer(sampleRate, { data, workshopData })
}

// The worker operates in score seconds. At a slower tempo the synth renders
// more samples between events, leaving pitches, attack transients and FX intact.
export class SynthStream {
  private index = 0
  private frames = 0

  constructor(
    private synth: SpessaSynthProcessor,
    private plan: RenderPlan,
  ) {
    const { messages, start, speed, duration } = plan
    if (!Number.isFinite(speed) || speed <= 0) throw Error('Invalid playback speed.')
    if (
      !Number.isFinite(start) ||
      start < 0 ||
      !Number.isFinite(duration) ||
      duration < 0 ||
      (Math.max(duration, start) * sampleRate) / speed > Number.MAX_SAFE_INTEGER
    )
      throw Error('Invalid playback time.')

    let port = 0,
      previous = 0
    for (const e of messages) {
      if (!Number.isInteger(e.port) || e.port < 0 || e.port >= 16) throw Error('Invalid MIDI port.')
      if (!Number.isFinite(e.time) || e.time < previous) throw Error('Invalid MIDI message time.')
      previous = e.time
      port = Math.max(port, e.port)
    }
    // Some callers supply only future messages and keep the held notes in
    // the score. Those notes may be the only reference to a given port.
    for (const note of plan.notes) {
      if (note.time >= start) break
      if (!Number.isInteger(note.channel) || note.channel < 0 || note.channel >= 256)
        throw Error('Invalid MIDI channel.')
      port = Math.max(port, note.channel >> 4)
    }
    while (synth.midiChannels.length < 16 * (1 + port)) synth.createMIDIChannel()
    synth.stopAll(true)
    synth.reset()

    // Render a bounded lead-in to settle envelopes and effects on seeks.
    // Frame 0 is always the exact requested start, including at fractional speeds.
    // A/B switches in the remix need the entire bell decay and previous
    // triple contacts. Leave the small seek budget on arbitrary MIDI files.
    const preroll = plan.reconstructContacts ? 4 : 0.45
    const warmup = Math.min(Math.round(preroll * sampleRate), Math.round((start * sampleRate) / speed))
    this.frames = -warmup
    if (start > preroll * speed) this.restore(this.time)
    if (warmup) this.render(warmup)
  }

  private restore(origin: number) {
    const { messages, notes } = this.plan
    this.index = lowerBound(messages, origin)
    const replay = new Set<number>()
    for (const { ordinal, on, off } of activeNotes(messages, this.index)) {
      const note = notes[ordinal]
      if (note && note.time + note.duration <= origin) continue
      if (note?.drums ?? (messages[on].bytes[0] & 15) === 9) continue
      replay.add(on)
      if (off !== undefined) replay.add(off)
    }
    // Preserve order relative to bank and program changes. A held key also
    // needs its original note-off while CC64 is down, or it will stick.
    let hasNoteHistory = false
    for (let i = 0; i < this.index; i++) {
      const { bytes, port } = messages[i]
      const code = bytes[0] >> 4
      if (code === 9 && bytes[2]) hasNoteHistory = true
      if ((code !== 8 && code !== 9) || replay.has(i)) this.synth.processMessage(bytes, port * 16)
    }
    if (!hasNoteHistory) {
      for (const note of notes) {
        if (note.time >= origin) break
        if (note.time + note.duration > origin && !(note.drums ?? note.channel % 16 === 9)) {
          this.synth.noteOn(note.channel, note.pitch, Math.max(1, Math.round(note.velocity * 127)))
        }
      }
    }
  }

  get time() {
    return this.plan.start + (this.frames * this.plan.speed) / sampleRate
  }

  render(count: number) {
    if (!Number.isSafeInteger(count) || count < 0) throw Error('Invalid audio frame count.')
    const left = new Float32Array(count),
      right = new Float32Array(count)
    const { messages, speed, start } = this.plan
    let offset = 0
    while (offset < count) {
      let n = Math.min(128, count - offset)
      while (this.index < messages.length) {
        const e = messages[this.index]
        const untilEvent = Math.round(((e.time - start) * sampleRate) / speed) - this.frames
        if (untilEvent > 0) {
          n = Math.min(n, untilEvent)
          break
        }
        this.synth.processMessage(e.bytes, 16 * e.port)
        this.index++
      }
      this.synth.process(left, right, offset, n)
      this.frames += n
      offset += n
    }
    // A soft knee leaves quiet passages untouched and protects against very dense chords.
    for (let i = 0; i < count; i++) {
      left[i] = outputLevel(left[i])
      right[i] = outputLevel(right[i])
    }
    return { left, right }
  }
}
