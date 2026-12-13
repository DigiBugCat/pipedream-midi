import { node, action, saveBlob, failure } from './dom'
export function help(body: HTMLElement, hasRecording: boolean) {
  body.append(
    node(
      'p',
      '',
      'Open a MIDI file, or drop a ZIP onto the stage to choose songs from a collection. Files stay on this device.',
    ),
  )
  const list = [
    ['Play or pause', 'Space'],
    ['Seek 10 seconds', '←  →'],
    ['Start over', 'R'],
    ['Choose a MIDI', 'O'],
    ...(hasRecording ? [['Compare recording and MIDI remix', 'B']] : []),
    ['Choose a camera', '1–8'],
    ['Resume auto camera', 'C'],
    ['Orbit and zoom', 'Drag · Scroll'],
    ['Pan', 'Shift + drag'],
    ['Change speed', '[   ]'],
    ['Mute', 'M'],
    ['Repeat', 'L'],
    ['Fullscreen', 'F'],
    ['Show or hide controls', 'H'],
  ]
  for (const [name, key] of list) {
    const row = node('div', 'spread shortcut')
    row.append(node('span', '', name), node('kbd', '', key))
    body.append(row)
  }
  body.append(node('hr'))
  const credits = node('p')
  credits.append(
    node('strong', '', 'Pipe Dream'),
    ' by Wayne Lytle. Music and original animation © 2001 Animusic. The 3D stage is rendered in real time from reconstructed note cues.',
    hasRecording ? ' The featured performance plays the supplied recording.' : '',
  )
  const demo = node('p')
  demo.append(
    node('strong', '', 'Clockwork Overture'),
    ' is an original MIDI demo composed with AI for these seven instruments.',
  )
  const bank = node('p')
  bank.append(
    'MIDI synthesis by SpessaSynth with GeneralUser GS by S. Christian Collins and the Workshop instruments. Switch to General MIDI or open a SoundFont in Options.',
  )
  const links = node('p')
  const source = node('a', '', 'Source and assets on GitHub')
  source.href = 'https://github.com/DigiBugCat/pipedream-midi'
  const home = node('a', '', 'measurement.works')
  home.href = 'https://measurement.works/#links'
  for (const a of [source, home]) {
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
  }
  links.append(source, ' · ', home)
  body.append(credits, demo, bank, links)
  const notices = action(
    'Credits and licenses',
    'file',
    async () => {
      try {
        const local = document.getElementById('notices')
        const text = local?.textContent || (await (await fetch('./NOTICES.txt')).text())
        saveBlob(new Blob([text], { type: 'text/plain' }), 'Pipe Dream - Notices.txt')
      } catch (e) {
        failure(e)
      }
    },
    'text-button',
  )
  body.append(notices)
}
