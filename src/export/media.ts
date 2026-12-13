import { StreamTarget, type AudioSample, type StreamTargetChunk } from 'mediabunny'

// A type-only reference checks the worker rate without bundling the synth on the main thread.
export const synthRate: typeof import('../music/synth').sampleRate = 44100

// Some browser operations and the SoundFont loader have no AbortSignal parameter. Detach
// promptly so the caller can tear down the worker and the encoders even during setup.
export async function abortable<T>(signal: AbortSignal, run: () => Promise<T>) {
  signal.throwIfAborted()
  let cancel!: () => void
  const aborted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await Promise.race([run(), aborted])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export function movieTiming(start: number, end: number, fps: number, scoreDuration: number) {
  if (!Number.isFinite(fps) || fps <= 0) throw Error('Choose a positive frame rate.')
  if (![start, end, scoreDuration].every(Number.isFinite) || start < 0 || end <= start || end > scoreDuration)
    throw Error('Choose a non-empty time range within the performance.')

  const duration = end - start
  const frames = duration * fps
  // Subtracting nearby score times can leave an exact frame boundary just above an integer.
  const nearest = Math.round(frames)
  const aligned = Math.abs(frames - nearest) <= 4 * Number.EPSILON * Math.max(1, end * fps)
  const count = aligned ? nearest : Math.ceil(frames)
  if (!Number.isSafeInteger(count) || count < 1 || Math.round(duration * synthRate) < 1)
    throw Error('Choose a time range long enough to contain audio and video.')

  return {
    duration,
    count,
    // A track frame rate snaps durations to whole frames. Leave it unset for a partial last frame.
    frameRate: aligned ? fps : undefined,
    frameDuration: (index: number) => (index + 1 === count ? duration - index / fps : 1 / fps),
  }
}

// Decode boundaries rarely coincide with trim points. Work in whole PCM frames, preserving the
// source time of every packet relative to the first requested sample, even on a long seek.
export function clipAudio(sample: AudioSample, start: number, duration: number) {
  const rate = sample.sampleRate
  const offset = Math.round(sample.timestamp * rate) - Math.round(start * rate)
  const from = Math.max(0, -offset)
  const to = Math.min(sample.numberOfFrames, Math.round(duration * rate) - offset)
  if (from >= to) return

  const result = from === 0 && to === sample.numberOfFrames ? sample : sample.trim(from, to)
  result.setTimestamp((offset + from) / rate)
  return result
}

// Let the browser back the movie with immutable Blob parts as it grows. MP4 and seekable WebM
// both patch earlier headers, so appending every write would corrupt longer exports.
export function movieFile() {
  const parts: Blob[] = []
  let size = 0
  const stream = new WritableStream<StreamTargetChunk>({
    write({ position, data }) {
      if (position === size) {
        parts.push(new Blob([data]))
      } else {
        const file = new Blob(parts)
        parts.length = 0
        parts.push(file.slice(0, position), new Blob([data]), file.slice(position + data.byteLength))
      }
      size = Math.max(size, position + data.byteLength)
    },
  })
  return {
    target: new StreamTarget(stream, { chunked: true, chunkSize: 4 * 1024 * 1024 }),
    blob: (type: string) => new Blob(parts, { type }),
  }
}
