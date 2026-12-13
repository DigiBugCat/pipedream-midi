import { readMidi } from './midi'
import type { Score, Mix } from './score'
import { filmScore } from './film'
import { midiCues } from './cues'

declare const __PERFORMANCE_URL__: string
declare const __COMPOSITION_URL__: string
export const filmURL = __PERFORMANCE_URL__
export const demoURL = __COMPOSITION_URL__

export type Track = { score: Score; mix: Mix }
export function cueTrack(): Track {
  const film = filmScore()
  const score = readMidi(midiCues(film), 'Pipe Dream.mid')
  score.duration = film.duration
  score.reconstructContacts = true
  score.artist = 'MIDI reconstruction · 6 parts'
  return { score, mix: {} }
}
export async function library(): Promise<Track[]> {
  const tracks: Track[] = []
  if (filmURL) tracks.push({ score: filmScore(), mix: {} })
  const demo = await fetch(demoURL)
  if (!demo.ok) throw Error('Could not open the sample MIDI.')
  const score = readMidi(new Uint8Array(await demo.arrayBuffer()), 'Clockwork Overture.mid')
  score.artist = 'Original MIDI demo · 7 parts'
  tracks.push({ score, mix: {} })
  if (!filmURL) tracks.push(cueTrack())
  return tracks
}
export async function importMidi(file: File): Promise<Track> {
  const data = new Uint8Array(await file.arrayBuffer())
  const score = readMidi(data, file.name)
  if (score.artist === score.title) score.artist = 'MIDI file'
  return { score, mix: {} }
}
