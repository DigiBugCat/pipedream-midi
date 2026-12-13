import {
  CanvasSource,
  EncodedAudioPacketSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny'
import { encodeAudio, openAudio } from './export/audio'
import { abortable, movieFile, movieTiming } from './export/media'
import type { Score } from './music/score'

export interface RenderMovieOptions {
  score: Score
  filmURL: string
  canvas: HTMLCanvasElement
  draw: (seconds: number) => void
  fps: number
  start: number
  end: number
  onProgress: (fraction: number) => void
  signal: AbortSignal
}

type Movie = { blob: Blob; extension: 'mp4' | 'webm' }

async function selectCodecs(canvas: HTMLCanvasElement, fps: number, inputRate: number) {
  const { width, height } = canvas
  const audioQuality = new Quality({ bitrate: 192_000 })
  for (const [video, audio, extension] of [
    ['avc', 'aac', 'mp4'],
    ['vp9', 'opus', 'webm'],
  ] as const) {
    const pixels = width * height
    const bitrate = pixels * (video === 'avc' ? 6 : 4) * Math.sqrt(fps / 30)
    const quality = new Quality({ bitrate: Math.max(500_000, Math.round(bitrate)) })
    const hasVideo = await canEncodeVideo(video, {
      width,
      height,
      frameRate: fps,
      quality,
      latencyMode: 'quality',
    })
    if (!hasVideo) continue
    const rates = audio === 'aac' && inputRate !== 48000 ? [inputRate, 48000] : [48000]
    for (const sampleRate of rates) {
      if (await canEncodeAudio(audio, { numberOfChannels: 2, sampleRate, quality: audioQuality }))
        return { video, audio, extension, quality, audioQuality, sampleRate }
    }
  }
  throw Error(
    `This browser cannot encode MP4 or WebM with sound at ${width}×${height} and ${fps} fps. Try a lower resolution or a current version of Chrome.`,
  )
}

/** Render [start, end) at score speed. The caller owns canvas sizing and playback state. */
export async function renderMovie(options: RenderMovieOptions): Promise<Movie> {
  const { score, canvas, fps, draw, start, end, onProgress, signal } = options
  signal.throwIfAborted()
  const timing = movieTiming(start, end, fps, score.duration)
  if (!canvas.width || !canvas.height) throw Error('Choose a non-empty movie size.')
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined')
    throw Error(
      'Movie export requires WebCodecs with audio and video encoding. Open this player in a current version of Chrome on localhost or HTTPS.',
    )

  onProgress(0)
  signal.throwIfAborted()
  const sound = await openAudio(options)
  let output: Output | undefined
  let contextLost = false
  const lost = () => {
    contextLost = true
  }
  const checkActive = () => {
    signal.throwIfAborted()
    if (contextLost) throw Error('The graphics context was lost. Try exporting at a lower resolution.')
  }
  canvas.addEventListener('webglcontextlost', lost)
  try {
    const codecs = await abortable(signal, () => selectCodecs(canvas, fps, sound.sampleRate))
    checkActive()
    const { extension } = codecs
    const file = movieFile()
    const format =
      extension === 'mp4' ? new Mp4OutputFormat({ fastStart: 'reserve' }) : new WebMOutputFormat()
    output = new Output({ format, target: file.target })
    let encodedFrames = 0
    const video = new CanvasSource(canvas, {
      codec: codecs.video,
      quality: codecs.quality,
      latencyMode: 'quality',
      // Supply the encoder's rate hint even when a partial final frame needs variable timing.
      onEncoderConfig: (config) => {
        config.framerate = fps
      },
      onEncodedPacket: () => {
        encodedFrames++
      },
    })
    const audio = new EncodedAudioPacketSource(codecs.audio)
    output.addVideoTrack(video, {
      // WebM needs DefaultDuration so readers can report the correct nominal frame rate.
      frameRate: extension === 'webm' ? fps : timing.frameRate,
      maximumPacketCount: timing.count,
    })
    output.addAudioTrack(audio, { maximumPacketCount: Math.ceil(timing.duration * 100) + 16 })
    await output.start()

    let frame = 0
    let lastYield = performance.now()
    const drawUntil = async (until: number) => {
      while (frame < timing.count && frame / fps < until) {
        checkActive()
        const t = frame / fps
        draw(start + t)
        // Capture synchronously before WebGL can discard a non-preserved drawing buffer.
        await video.add(t, timing.frameDuration(frame))
        checkActive()
        onProgress(++frame / (timing.count + 1))
        // Let the UI paint and process cancellation. Hidden tabs heavily throttle timers.
        if (!document.hidden && performance.now() - lastYield > 50) {
          await new Promise((resolve) => setTimeout(resolve, 0))
          lastYield = performance.now()
        }
      }
    }

    // Advance both tracks together, respecting encoder backpressure and keeping only a short
    // span of decoded audio alive. The number of frames never depends on rendering speed.
    let audioEnd = 0
    const packets = encodeAudio(sound, codecs, timing.duration, signal)
    for await (const { packet, metadata } of packets) {
      signal.throwIfAborted()
      audioEnd = packet.timestamp + packet.duration
      await audio.add(packet, metadata)
      await drawUntil(audioEnd)
    }
    if (audioEnd <= 0) throw Error('The selected interval contains no soundtrack audio.')
    await drawUntil(timing.duration)
    checkActive()
    await output.finalize()
    checkActive()
    if (encodedFrames !== timing.count)
      throw Error('The browser dropped video frames during export. Try a lower resolution.')
    const blob = file.blob(format.mimeType)
    onProgress(1)
    return { blob, extension }
  } catch (error) {
    signal.throwIfAborted()
    throw error
  } finally {
    canvas.removeEventListener('webglcontextlost', lost)
    sound.dispose()
    if (output && output.state !== 'finalized') await output.cancel()
  }
}
