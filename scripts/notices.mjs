import { readFileSync, writeFileSync } from 'node:fs'
const sources = [
  'three',
  'lucide',
  'mediabunny',
  'spessasynth_core',
  'stb-vorbis',
  'fflate',
  'generaluser',
  '@fontsource-variable/space-grotesk',
  '@fontsource-variable/manrope',
  '@fontsource/ibm-plex-mono',
]
const summary = [
  'Pipe Dream · Browser player',
  'Original music, animation and art © 2001 Animusic. This independent browser interpretation includes reconstructed MIDI cues and stage movement. The original recording and video are not included.',
  'Clockwork Overture is an original MIDI performance composed with AI for this player. Synthesized audio uses GeneralUser GS, created by S. Christian Collins, unless a custom sound bank is loaded.',
  'These third-party notices cover bundled dependencies and fonts. They do not grant rights to distribute the original soundtrack or video.',
]
for (const name of sources) {
  const dir = 'node_modules/' + name + '/'
  const meta = JSON.parse(readFileSync(dir + 'package.json', 'utf8'))
  const text = readFileSync(dir + (name === 'generaluser' ? 'LICENSE.txt' : 'LICENSE'), 'utf8')
  summary.push(name + ' ' + meta.version + '\n' + (meta.homepage ?? '') + '\n\n' + text.trim())
}
writeFileSync('public/NOTICES.txt', summary.join('\n\n' + '-'.repeat(68) + '\n\n') + '\n')
