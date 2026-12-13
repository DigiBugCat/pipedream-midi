import { mkdirSync, writeFileSync } from 'node:fs'
import { midiCues } from '../src/music/cues'
import { filmScore } from '../src/music/film'
mkdirSync('dist/performances', { recursive: true })
writeFileSync('dist/performances/Pipe Dream - MIDI cues.mid', midiCues(filmScore()))
