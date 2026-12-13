import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  Input,
  MP4,
  Mp4OutputFormat,
  NullTarget,
  Output,
  WAVE,
  type EncodedPacket,
  type Quality,
} from 'mediabunny'
import type { RenderMovieOptions } from '../export'
import { SoundEngine } from '../music/audio'
import { abortable, clipAudio, synthRate } from './media'

async function* midiSamples(engine: SoundEngine, { score, start, end, signal }: RenderMovieOptions) {
  const { messages, notes } = score
  // chunks() loads the active SoundFont through bankBytes() in a separate playback worker.
  const chunks = engine.chunks({
    messages,
    notes,
    start,
    duration: end,
    speed: 1,
    reconstructContacts: score.reconstructContacts,
  })
  let frames = 0
  while (true) {
    const chunk = await abortable(signal, () => chunks.next())
    if (chunk.done) return
    const { left, right } = chunk.value
    const data = new Float32Array(left.length * 2)
    data.set(left)
    data.set(right, left.length)
    yield new AudioSample({
      data,
      format: 'f32-planar',
      numberOfChannels: 2,
      sampleRate: synthRate,
      timestamp: frames / synthRate,
    })
    frames += left.length
  }
}

export async function openAudio(options: RenderMovieOptions) {
  const { score, filmURL, start, end, signal } = options
  if (score.kind === 'midi') {
    const engine = new SoundEngine()
    return {
      sampleRate: synthRate,
      channels: 2,
      samples: midiSamples(engine, options),
      dispose: () => engine.dispose(),
    }
  }

  if (!filmURL) throw Error('The local film soundtrack is unavailable.')
  const response = await fetch(filmURL, { signal }).catch((cause) => {
    signal.throwIfAborted()
    throw Error('Could not open the local film soundtrack.', { cause })
  })
  if (!response.ok) throw Error('Could not open the local film soundtrack.')
  const input = new Input({ source: new BlobSource(await response.blob()), formats: [MP4, WAVE] })
  try {
    const track = await input.getPrimaryAudioTrack().catch((cause) => {
      throw Error('The local film soundtrack is missing or unreadable.', { cause })
    })
    if (!track || !(await track.canDecode()))
      throw Error(
        'This browser cannot decode the film soundtrack. Try a current version of Chrome with AAC support.',
      )
    const sink = new AudioSampleSink(track)
    async function* samples() {
      // Include the packet straddling the cut. The sink also handles codec-specific decoder preroll.
      for await (const sample of sink.samples(Math.max(0, start - 0.05), end)) {
        try {
          const clipped = clipAudio(sample, start, end - start)
          if (clipped) yield clipped
        } finally {
          sample.close()
        }
      }
    }
    return {
      sampleRate: await track.getSampleRate(),
      channels: await track.getNumberOfChannels(),
      samples: samples(),
      dispose: () => input.dispose(),
    }
  } catch (error) {
    input.dispose()
    throw error
  }
}

type AudioConfig = {
  audio: 'aac' | 'opus'
  sampleRate: number
  audioQuality: Quality
}

export async function* encodeAudio(
  sound: Awaited<ReturnType<typeof openAudio>>,
  config: AudioConfig,
  duration: number,
  signal: AbortSignal,
) {
  // WebCodecs can flush one or more complete AAC/Opus packets beyond the cut. Keep
  // Mediabunny's encoder-delay correction, but strip trailing padding before muxing.
  const packets: { packet: EncodedPacket; metadata?: EncodedAudioChunkMetadata }[] = []
  const encoder = new AudioSampleSource({
    codec: config.audio,
    quality: config.audioQuality,
    transform:
      sound.sampleRate === config.sampleRate && sound.channels === 2
        ? undefined
        : { sampleRate: config.sampleRate, numberOfChannels: 2 },
    onEncodedPacket(packet, metadata) {
      const remaining = duration - packet.timestamp
      if (remaining <= 0) return
      if (packet.duration > remaining) packet = packet.clone({ duration: remaining })
      packets.push({ packet, metadata })
    },
  })
  // NullTarget drives the encoder without retaining an intermediate audio file.
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'fragmented' }),
    target: new NullTarget(),
  })
  output.addAudioTrack(encoder)
  try {
    await output.start()
    for await (const sample of sound.samples) {
      try {
        signal.throwIfAborted()
        await encoder.add(sample)
      } finally {
        sample.close()
      }
      yield* packets.splice(0)
    }
    signal.throwIfAborted()
    await output.finalize()
    yield* packets
  } finally {
    if (output.state !== 'finalized') await output.cancel()
  }
}
