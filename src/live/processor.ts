import type { VoiceBanks } from '../music/bank'
import { LiveSynth, type Input, type Reply } from './engine'

// TypeScript's DOM library only defines the main-thread side of Web Audio.
declare const currentTime: number
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class PipeDreamProcessor extends AudioWorkletProcessor {
  private synth?: LiveSynth

  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<VoiceBanks>) => {
      this.load(data).catch((error) => this.fail(error))
    }
  }

  private fail(error: unknown) {
    this.send({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }

  private send(reply: Reply) {
    this.port.postMessage(reply)
  }

  private async load({ data, workshopData }: VoiceBanks) {
    const synth = new LiveSynth(sampleRate, data, workshopData)
    await synth.ready
    this.synth = synth
    this.port.onmessage = ({ data }: MessageEvent<Input>) => {
      // In this scope currentTime is the context time of the next quantum.
      // No main-thread timer or extra look-ahead is needed for live notes.
      try {
        const note = synth.receive(data, currentTime)
        if (note) this.send({ type: 'strike', note })
      } catch (error) {
        this.fail(error)
      }
    }
    this.send({ type: 'ready' })
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    this.synth?.render(outputs[0][0], outputs[0][1])
    return true
  }
}

registerProcessor('pipe-dream-live', PipeDreamProcessor)
