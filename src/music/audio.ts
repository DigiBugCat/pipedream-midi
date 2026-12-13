import SoundWorker from './synth.worker?worker&inline'
import type { RenderPlan } from './synth'
import { clamp, type Score } from './score'
import bankURLs from 'virtual:general-user'
import tunedURL from '../assets/Foundry.sf2?url'
import type { VoiceBanks } from './bank'

const rate = 44100
export type SoundChoice = 'workshop' | 'general' | File
let choice: SoundChoice = 'workshop'
async function readBank(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw Error('Could not open this sound bank.')
  return response.arrayBuffer()
}
async function generalBank() {
  if (bankURLs.length === 1) return readBank(bankURLs[0])
  const parts = await Promise.all(bankURLs.map(readBank))
  return new Blob(parts).arrayBuffer()
}

export async function bankBytes(selected = choice): Promise<VoiceBanks> {
  if (typeof selected !== 'string') return { data: await selected.arrayBuffer() }
  const [data, workshopData] = await Promise.all([
    generalBank(),
    selected === 'workshop' ? readBank(tunedURL) : undefined,
  ])
  return { data, workshopData }
}

export type Chunk = { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> }
type Reply = (({ type: 'chunk' } & Chunk) | { type: 'error'; error: string } | { type: 'end' | 'bank' }) & {
  id: number
}

export class SoundEngine {
  private worker?: Worker
  private sequence = 0
  private requests = new Map<number, { resolve: (reply: Reply) => void; reject: (error: Error) => void }>()
  private initialized?: Promise<void>
  private send(payload: object, id: number, transfer: Transferable[] = []) {
    const worker = this.worker!
    return new Promise<Reply>((resolve, reject) => {
      this.requests.set(id, { resolve, reject })
      worker.postMessage({ ...payload, id }, transfer)
    })
  }
  private fail(error: Error) {
    for (const request of this.requests.values()) request.reject(error)
    this.requests.clear()
  }
  dispose() {
    this.worker?.terminate()
    this.worker = undefined
    this.initialized = undefined
    this.fail(Error('Audio rendering stopped.'))
  }
  async setup(selected = choice) {
    if (!this.worker) {
      this.worker = new SoundWorker()
      this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        const request = this.requests.get(data.id)
        this.requests.delete(data.id)
        if (data.type === 'error') request?.reject(Error(data.error))
        else request?.resolve(data)
      }
      this.worker.onerror = (e) => this.fail(Error(e.message || 'Audio worker failed.'))
    }
    const { data, workshopData } = await bankBytes(selected)
    if (!this.worker) throw Error('Audio rendering stopped.')
    await this.send(
      { type: 'bank', data, workshopData },
      ++this.sequence,
      workshopData ? [data, workshopData] : [data],
    )
  }
  async changeBank(selected: SoundChoice) {
    try {
      this.initialized = this.setup(selected)
      await this.initialized
      choice = selected
    } catch (error) {
      this.initialized = undefined
      throw error
    }
  }
  async *chunks(plan: RenderPlan) {
    this.initialized ??= this.setup().catch((e) => {
      this.initialized = undefined
      throw e
    })
    await this.initialized
    const id = ++this.sequence
    let result = await this.send({ type: 'start', plan }, id)
    while (result.type === 'chunk') {
      yield result as Chunk
      if (id !== this.sequence) return
      result = await this.send({ type: 'next' }, id)
    }
  }
}

// Audio is the master clock. Rendering can skip frames without accumulating
// drift. A short queue bounds memory even for hour-long MIDI performances.
export class Transport {
  readonly synth = new SoundEngine()
  private audio = new Audio()
  private context?: AudioContext
  private output?: GainNode
  private playingNodes = new Set<AudioBufferSourceNode>()
  private timer = 0
  private revision = 0
  private position = 0
  private anchor = 0
  private until = 0
  private gain = 0.78
  private speed = 1
  private paused = true
  private waiting = false
  private isMuted = false
  private filmURL = ''
  score: Score
  onChange = () => {}
  onError = (_e: unknown) => {}
  constructor(score: Score, filmURL: string) {
    this.score = score
    this.filmURL = filmURL
    this.audio.preload = 'auto'
    if (filmURL) this.audio.src = filmURL
    this.audio.volume = this.gain
    this.audio.preservesPitch = true
    this.audio.addEventListener('ended', () => {
      if (this.film && !this.paused) this.complete()
    })
  }
  private get film() {
    return this.score.kind === 'film'
  }
  get playing() {
    return !this.paused
  }
  get loading() {
    return this.waiting
  }
  get volume() {
    return this.gain
  }
  get muted() {
    return this.isMuted
  }
  set volume(v: number) {
    this.gain = clamp(v)
    this.updateVolume()
  }
  set muted(v: boolean) {
    this.isMuted = v
    this.updateVolume()
  }
  private updateVolume() {
    this.audio.volume = this.gain
    this.audio.muted = this.isMuted
    if (this.context)
      this.output!.gain.setTargetAtTime(this.isMuted ? 0 : this.gain, this.context.currentTime, 0.014)
    this.onChange()
  }
  get rate() {
    return this.speed
  }
  set rate(v: number) {
    if (this.film) {
      this.speed = v
      this.audio.playbackRate = v
    } else {
      const was = this.playing
      this.pause()
      this.speed = v
      if (was) void this.play()
    }
    this.onChange()
  }
  get time() {
    if (this.paused || this.waiting) return this.position
    if (this.film) return Math.min(this.score.duration, this.audio.currentTime)
    const ctx = this.context!
    const clock = ctx.getOutputTimestamp?.().contextTime || ctx.currentTime - (ctx.outputLatency || 0)
    return clamp(
      this.position + Math.max(0, Math.min(clock, this.until) - this.anchor) * this.speed,
      0,
      this.score.duration,
    )
  }
  replace(score: Score, time = 0, resume = false) {
    this.pause()
    this.score = score
    this.seek(time)
    if (resume) void this.play()
  }
  seek(t: number) {
    const playing = this.playing
    if (playing && !this.film) this.pause()
    this.position = clamp(t, 0, this.score.duration)
    if (this.film) this.audio.currentTime = this.position
    else if (playing) void this.play()
    this.onChange()
  }
  toggle() {
    if (this.playing) this.pause()
    else void this.play()
  }
  pause() {
    this.position = this.time
    this.paused = true
    this.waiting = false
    this.revision++
    this.audio.pause()
    for (const node of this.playingNodes) {
      node.onended = null
      node.stop()
      node.disconnect()
    }
    this.playingNodes.clear()
    clearTimeout(this.timer)
    this.onChange()
  }
  loop = false
  private complete() {
    this.pause()
    this.position = this.score.duration
    if (this.loop) {
      this.seek(0)
      void this.play()
    }
    this.onChange()
  }
  async play() {
    if (this.playing) return
    if (this.position >= this.score.duration - 0.005) this.position = 0
    const rev = ++this.revision
    this.waiting = true
    this.paused = false
    this.onChange()
    try {
      if (this.film) {
        if (!this.filmURL) throw Error('The local soundtrack is unavailable.')
        this.audio.playbackRate = this.speed
        this.audio.currentTime = this.position
        await this.audio.play()
        if (rev === this.revision) {
          this.waiting = false
          this.onChange()
        }
        return
      }
      if (!this.context) {
        this.context = new AudioContext({ latencyHint: 'interactive' })
        this.output = this.context.createGain()
        this.output.connect(this.context.destination)
        this.updateVolume()
      }
      const ctx = this.context
      await ctx.resume()
      if (rev !== this.revision) return
      const { notes, messages, duration } = this.score
      const chunks = this.synth.chunks({
        notes,
        messages,
        duration,
        reconstructContacts: this.score.reconstructContacts,
        start: this.position,
        speed: this.speed,
      })
      let last: AudioBufferSourceNode | undefined
      const schedule = async () => {
        if (rev !== this.revision) return
        try {
          const next = await chunks.next()
          if (rev !== this.revision) return
          if (next.done) {
            if (!last || !this.playingNodes.has(last)) this.complete()
            else
              last.addEventListener(
                'ended',
                () => {
                  if (this.revision === rev) this.complete()
                },
                { once: true },
              )
            return
          }
          const { left, right } = next.value
          const wave = ctx.createBuffer(2, left.length, rate)
          wave.copyToChannel(left, 0)
          wave.copyToChannel(right, 1)
          const source = ctx.createBufferSource()
          source.buffer = wave
          source.connect(this.output!)
          this.playingNodes.add(source)
          source.onended = () => {
            this.playingNodes.delete(source)
            source.disconnect()
          }
          if (this.waiting) {
            this.anchor = this.until = ctx.currentTime + 0.045
            this.waiting = false
            this.onChange()
          } else if (this.until < ctx.currentTime) {
            const delay = ctx.currentTime + 0.03 - this.until
            this.until += delay
            this.anchor += delay
          }
          source.start(this.until)
          this.until += wave.duration
          last = source
          this.timer = window.setTimeout(schedule, Math.max(0, (this.until - ctx.currentTime - 5) * 1000))
        } catch (error) {
          if (this.revision === rev) {
            this.pause()
            this.onError(error)
          }
        }
      }
      await schedule()
    } catch (error) {
      if (rev === this.revision) {
        this.pause()
        this.onError(error)
      }
    }
  }
}
