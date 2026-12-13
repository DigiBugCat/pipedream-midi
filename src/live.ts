import { bankBytes } from './music/audio'
import { clamp, instrument, type Machine, type Strike } from './music/score'
import type { Input, Reply } from './live/engine'
import { LiveInputs } from './live/inputs'
import processorURL from './live/processor?worker&url'

export const kitKeys = [36, 42, 38, 46, 41, 43, 45, 47, 48, 50, 49, 51, 56]
const sounds: Record<Machine, [number, number]> = {
  large: [1, 34],
  small: [2, 25],
  kit: [9, 0],
  bells: [3, 14],
  marimba: [4, 11],
  rail: [5, 13],
  organ: [6, 19],
}

export class LiveSession {
  private context?: AudioContext
  private processor?: AudioWorkletNode
  private output?: GainNode
  private inputs?: LiveInputs
  private midiAccess?: Promise<MIDIAccess>
  private starting?: Promise<void>
  private rejectSetup?: (error: Error) => void
  private disposed = false
  private volume = 1
  private program = 0
  private kit = false
  private releases = new Map<number, number>()

  constructor(
    private onStrike: (n: Strike) => void,
    private onError: (err: unknown) => void,
  ) {}

  // Use the time at the speakers, in the same seconds as Strike.time.
  get time() {
    const ctx = this.context
    if (!ctx) return 0
    const stamp = ctx.getOutputTimestamp?.()
    if (stamp?.contextTime && stamp.performanceTime) {
      const elapsed = (performance.now() - stamp.performanceTime) / 1000
      return clamp(stamp.contextTime + elapsed, 0, ctx.currentTime)
    }
    return Math.max(0, ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0))
  }

  private ensureOpen() {
    if (this.disposed) throw new DOMException('Live session ended.', 'AbortError')
  }

  async start(): Promise<void> {
    this.ensureOpen()
    if (this.inputs && this.context && this.context.state !== 'running') return this.context.resume()
    this.starting ??= this.setup().catch((error) => {
      this.closeAudio()
      this.starting = undefined
      throw error
    })
    return this.starting
  }

  private async setup() {
    // Keep the whole handshake cancellable, including a slow bank download.
    await new Promise<void>((resolve, reject) => {
      this.rejectSetup = reject
      this.loadProcessor(resolve).catch(reject)
    })
    this.ensureOpen()
    this.rejectSetup = undefined
    this.inputs = new LiveInputs((event) => this.send(event))
    this.setProgram(this.program)
  }

  private async loadProcessor(ready: () => void) {
    if (typeof AudioContext === 'undefined') throw Error('Live playing requires Web Audio.')
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    this.context = ctx
    if (!ctx.audioWorklet) throw Error('Live playing requires AudioWorklet on HTTPS or localhost.')
    const [bank] = await Promise.all([bankBytes(), ctx.audioWorklet.addModule(processorURL), ctx.resume()])
    this.ensureOpen()
    const processor = new AudioWorkletNode(ctx, 'pipe-dream-live', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    this.processor = processor
    this.output = ctx.createGain()
    this.output.gain.value = this.volume
    processor.connect(this.output).connect(ctx.destination)
    processor.onprocessorerror = () => this.fail(Error('Live audio processing failed.'))
    processor.port.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.type === 'ready') ready()
      else if (data.type === 'strike') this.onStrike(data.note)
      else this.fail(Error(data.message))
    }
    processor.port.postMessage(bank, bank.workshopData ? [bank.data, bank.workshopData] : [bank.data])
  }

  private fail(error: Error) {
    if (this.rejectSetup) this.rejectSetup(error)
    else if (!this.disposed) {
      this.dispose()
      this.onError(error)
    }
  }

  async connectMIDI(): Promise<string[]> {
    this.ensureOpen()
    if (!navigator.requestMIDIAccess)
      throw Error(
        'Web MIDI is unavailable here. Try Chrome on HTTPS or localhost, or use the computer keyboard.',
      )
    // Request only on the explicit Connect action, still in the user gesture.
    this.midiAccess ??= navigator.requestMIDIAccess({ sysex: false }).catch((error) => {
      this.midiAccess = undefined
      throw error
    })
    const [access] = await Promise.all([this.midiAccess, this.start()])
    this.ensureOpen()
    return this.inputs!.connect(access)
  }

  private send(message: Input) {
    const [status, pitch, v] = message.bytes
    if (this.kit && message.port === 0 && (status === 144 || status === 128 || status === 176)) {
      message = { port: 0, bytes: [status + 9, status === 176 ? pitch : (kitKeys[pitch - 60] ?? pitch), v] }
    }
    this.processor?.port.postMessage(message)
  }

  tap(machine: Machine, pitch: number) {
    if (!this.inputs) return
    const [channel, stock] = sounds[machine]
    const match = !this.kit && instrument(this.program, pitch, false) === machine
    const program = machine !== 'kit' && match ? this.program : stock
    this.send({ port: 0, bytes: [192 + channel, program] })
    this.send({ port: 0, bytes: [144 + channel, pitch, 109] })
    const id = channel * 128 + pitch
    clearTimeout(this.releases.get(id))
    const timer = window.setTimeout(
      () => {
        this.send({ port: 0, bytes: [128 + channel, pitch, 0] })
        this.releases.delete(id)
      },
      machine === 'bells' ? 1210 : 365,
    )
    this.releases.set(id, timer)
  }
  setDrums(enabled: boolean) {
    this.send({ port: 0, bytes: [176, 123, 0] })
    this.kit = enabled
  }
  setProgram(program: number) {
    if (!Number.isFinite(program)) return
    this.program = clamp(Math.round(program), 0, 127)
    if (this.inputs) this.send({ port: 0, bytes: [0xc0, this.program] })
  }

  setVolume(v: number) {
    if (!Number.isFinite(v)) return
    this.volume = clamp(v)
    if (this.output) this.output.gain.setTargetAtTime(this.volume, this.output.context.currentTime, 0.006)
  }

  /** Accept normalized velocity or a MIDI velocity greater than 1. */
  noteOn(pitch: number, velocity = 100) {
    if (!this.inputs || !Number.isInteger(pitch) || pitch < 0 || pitch > 127 || !Number.isFinite(velocity))
      return
    if (velocity <= 0) return this.noteOff(pitch)
    const value = clamp(Math.round(velocity <= 1 ? velocity * 127 : velocity), 1, 127)
    this.send({ port: 0, bytes: [0x90, pitch, value] })
  }

  noteOff(pitch: number) {
    if (!this.inputs || !Number.isInteger(pitch) || pitch < 0 || pitch > 127) return
    this.send({ port: 0, bytes: [0x80, pitch, 0] })
  }

  private closeAudio() {
    if (this.processor) {
      this.processor.onprocessorerror = null
      this.processor.port.onmessage = null
      this.processor.port.close()
      this.processor.disconnect()
    }
    this.output?.disconnect()
    if (this.context && this.context.state !== 'closed') void this.context.close()
    this.processor = undefined
    this.output = undefined
    this.context = undefined
    this.rejectSetup = undefined
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const timer of this.releases.values()) clearTimeout(timer)
    this.releases.clear()
    this.inputs?.dispose()
    this.inputs = undefined
    this.midiAccess = undefined
    this.rejectSetup?.(new DOMException('Live session ended.', 'AbortError'))
    this.closeAudio()
  }
}
