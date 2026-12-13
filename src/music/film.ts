import cues from './film.json'
import type { Score, Strike } from './score'

// Machine, MIDI channel, GM program and estimated visual hold in seconds.
// The original recording supplies the sound for the film.
const voices = [
  ['large', 0, 34, 0.72],
  ['small', 1, 25, 0.72],
  ['kit', 9, 0, 0.12],
  ['marimba', 2, 11, 0.58],
  ['bells', 3, 14, 1.8],
  ['rail', 4, 13, 0.17],
] as const

const assignments = new Map<number, string>(voices.map(([machine, channel]) => [channel, machine]))
const launchCount = voices.reduce((count, [machine]) => count + cues[machine].length, 0)

// Preserve the camera and mechanical choreography for direct comparisons.
// If the mixer moves a part or leaves a station silent, follow the new score.
export function usesFilmEdit(score: Score) {
  return (
    score.kind === 'film' ||
    (!!score.reconstructContacts &&
      score.notes.length === launchCount &&
      score.notes.every(
        (n) => n.machine === assignments.get(n.channel) && !(n.machine === 'marimba' && n.program < 6),
      ))
  )
}

export function filmScore(): Score {
  const notes: Strike[] = []
  for (const [machine, channel, program, duration] of voices) {
    // Each row gives the first contact in soundtrack milliseconds, MIDI key
    // and attack strength. On a triple the same bearing plays the second
    // string and drum. The rig times those rebounds from the first contact.
    for (const [ms, pitch, strength] of cues[machine]) {
      notes.push({ time: ms / 1000, pitch, velocity: strength / 127, machine, channel, program, duration })
    }
  }
  notes.sort((a, b) => a.time - b.time)
  return {
    kind: 'film',
    title: 'Pipe Dream',
    artist: 'Animusic',
    duration: 203.04,
    // The main pulse is steady. Absolute times preserve the spaced opening,
    // tom triplets and the rail's accelerating and decelerating notes.
    tempos: [{ time: 0, bpm: 148 }],
    notes,
    messages: [],
    parts: [],
  }
}
