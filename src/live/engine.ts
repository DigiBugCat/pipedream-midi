import type { SpessaSynthProcessor } from 'spessasynth_core'
import { synthesizer, outputLevel } from '../music/bank'
import { instrument, type Strike } from '../music/score'

export type Input = { port: number; bytes: Uint8Array | number[] }
export type Reply = { type: 'ready' } | { type: 'strike'; note: Strike } | { type: 'error'; message: string }

// Each physical input gets a full GM port. Port zero belongs to the on-screen
// piano and computer keys, so hardware patch and pedal changes can't affect them.
export class LiveSynth {
  private synth: SpessaSynthProcessor

  constructor(rate: number, data: ArrayBuffer, workshopData?: ArrayBuffer) {
    this.synth = synthesizer(rate, { data, workshopData })
  }
  get ready() {
    return this.synth.ready
  }

  receive({ port, bytes }: Input, time: number): Strike | undefined {
    const [status, pitch, velocity] = bytes
    const offset = port * 16
    const synth = this.synth
    if (status === 0xff) {
      // Reset a disconnected device without interrupting the other players.
      for (let c = offset; c < Math.min(offset + 16, synth.midiChannels.length); c++) {
        synth.midiChannels[c].stopAllNotes(true)
        synth.controllerChange(c, 121, 0)
        synth.controllerChange(c, 0, 0)
        synth.controllerChange(c, 32, 0)
        synth.controllerChange(c, 7, 100)
        synth.controllerChange(c, 10, 64)
        synth.programChange(c, 0)
      }
      return
    }
    if (!(status >= 0x80 && status < 0xf0)) return
    const kind = status & 0xf0
    if (bytes.length !== (kind === 0xc0 || kind === 0xd0 ? 2 : 3) || pitch > 127 || velocity > 127) return
    const channel = offset + (status & 15)
    while (synth.midiChannels.length <= channel) synth.createMIDIChannel()
    synth.processMessage(bytes, offset)
    if (kind !== 0x90 || !velocity) return
    const { patch, drumChannel } = synth.midiChannels[channel]
    return {
      time,
      pitch,
      velocity: velocity / 127,
      channel,
      program: patch.program,
      drums: drumChannel,
      machine: instrument(patch.program, pitch, drumChannel),
      // Only the visual bounce has a fixed duration. Note-off and pedal
      // messages drive the actual SoundFont envelopes.
      duration: 0.15,
    }
  }

  render(left: Float32Array, right: Float32Array) {
    // Web Audio zeroes the outputs every quantum. SpessaSynth adds to them
    // in blocks of up to 128 frames, even on hosts with larger quanta.
    for (let i = 0; i < left.length; i += 128) {
      this.synth.process(left, right, i, Math.min(128, left.length - i))
    }
    for (let i = 0; i < left.length; i++) {
      left[i] = outputLevel(left[i])
      right[i] = outputLevel(right[i])
    }
  }
}
