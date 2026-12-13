import { unzipSync } from 'fflate'

export type MidiFile = {
  name: string
  folder: string
  open: () => File
}

const midi = /\.(mid|midi|kar|rmi)$/i
const MiB = 1024 * 1024
const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export const isArchive = (file: File) => /\.zip$/i.test(file.name)
export const trackName = (name: string) => name.replace(midi, '').replace(/_+/g, ' ').trim()
export const searchKey = (s: string) =>
  s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// Only recognize titles in files the player was given. Numeric prefixes and
// punctuation vary between MIDI collections. Keep one version of each song.
export function starterTracks(files: MidiFile[]) {
  const picks = new Map<string, MidiFile>()
  for (const item of files) {
    const key = searchKey(trackName(item.name))
      .replace(/^(?:(?:osrs|runescape|oldschoolrunescape|track)|\d+)+/, '')
    if (!picks.has(key)) picks.set(key, item)
  }
  return ['seashanty2', 'harmony', 'scapemain'].flatMap(key => picks.get(key) ?? [])
}

// Read the ZIP directory without unpacking its members. Only chosen MIDI
// entries ever leave the compressed buffer, and nothing is written to disk.
function listArchive(data: Uint8Array, archiveName: string) {
  const songs: MidiFile[] = []
  const seen = new Set<string>()
  let headers = 0
  unzipSync(data, {
    filter(entry) {
      if (++headers > 50_000) throw Error('Too many files in this archive.')
      const {name, size, originalSize, compression} = entry
      if (!midi.test(name) || seen.has(name)) return false
      const parts = name.replaceAll('\\','/').split('/')
      if (parts.some(p => !p || p.startsWith('.') || p === '__MACOSX')) return false
      // Cap the archive's claimed allocation before asking the decoder
      // for a buffer. Ordinary MIDI tracks are generally a few kilobytes.
      if ((compression !== 0 && compression !== 8) || size > 16*MiB || originalSize > 16*MiB) return false
      if (!Number.isSafeInteger(originalSize) || originalSize < 1) return false
      const fileName = parts.pop()!
      seen.add(name)
      songs.push({
        name: fileName,
        folder: [archiveName, ...parts].join(' / '),
        open() {
          let found = false
          const content = unzipSync(data, {
            filter: f => !found && f.name === name && (found = true),
          })[name]
          if (!content || content.length !== originalSize) throw Error('Could not unpack ' + fileName)
          return new File([new Uint8Array(content)], fileName, { type: 'audio/midi' })
        },
      })
      return false
    },
  })
  return songs
}

export async function midiCollection(files: File[]) {
  const songs: MidiFile[] = []
  const skipped: string[] = []
  let bytes = 0
  for (const file of files) {
    if (!isArchive(file)) {
      if (midi.test(file.name)) songs.push({name: file.name,folder: '',open:()=>file})
      continue
    }
    if (bytes + file.size > 192 * MiB) {
      skipped.push(file.name + ' exceeds the 192 MB ZIP limit.')
      continue
    }
    try {
      const data = new Uint8Array(await file.arrayBuffer())
      const entries = listArchive(data, file.name)
      if (!entries.length) {
        skipped.push('No supported MIDI files in ' + file.name + '.')
        continue
      }
      bytes += file.size
      for (const entry of entries) songs.push(entry)
    } catch {
      skipped.push('Could not read ' + file.name + '. Choose a ZIP containing MIDI files.')
    }
  }
  songs.sort((a,b)=>compare.compare(a.name,b.name) || compare.compare(a.folder,b.folder))
  return { songs, skipped }
}
