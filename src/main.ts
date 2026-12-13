import './ui/player.css'
import './ui/panels.css'
import { Stage } from './scene/stage'
import { Camera, cameraNames, labels, type CameraName } from './scene/camera'
import { Transport, type SoundChoice } from './music/audio'
import { midiCues } from './music/cues'
import { filmScore } from './music/film'
import { scoreWheel, wheelNames, wheelForProgram } from './scene/motion'
import { applyMix, clamp, mod, type Score } from './music/score'
import { filmURL, demoURL, importMidi, library, cueTrack, type Track } from './music/library'
import {
  initIcons,
  saveBlob,
  $,
  button,
  input,
  icon,
  action,
  node,
  setIcon,
  clock,
  notify,
  failure,
} from './ui/dom'
import { isArchive, midiCollection, type MidiFile } from './music/collection'
import { chooseTracks } from './ui/collection'
import { Panels } from './ui/panels'
import { Timeline } from './ui/timeline'
import { buildMix } from './ui/mixer'
import { help } from './ui/help'
import { exportPanel } from './ui/movie'
import { Keyboard } from './ui/instrument'

const thumbs = import.meta.glob<string>('./assets/cameras/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})
const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]
const root = $('player'),
  canvas = $<HTMLCanvasElement>('stage')
const play = button('play')
initIcons()

// Show only the opening string rack before the first gesture. The rest
// of the machine is revealed by the music, one entrance at a time.
const coverTime = 21.665

async function start() {
  const [tracks, stage] = await Promise.all([library(), Stage.create(canvas)])
  let current = 0,
    cover = true,
    dirty = true,
    hideTimer = 0
  let board: Keyboard | undefined
  let dismissal = false
  let fontName = 'Workshop',
    quality: 'auto' | 'high' | 'fast' = 'auto'
  let lastFrame = 0,
    adaptive = 1,
    slow = 0,
    dragDepth = 0
  const track = () => tracks[current]
  const transport = new Transport(track().score, filmURL)
  const camera = new Camera(canvas, transport.score)
  document.addEventListener(
    'pointerdown',
    (e) => {
      dismissal = e.target === canvas && panels.active
    },
    true,
  )
  const panels = new Panels(wake)
  const timeline = new Timeline(transport, exitCover)
  const liveScore: Score = {
    kind: 'midi',
    title: 'Live',
    artist: '',
    duration: 1,
    notes: [],
    messages: [],
    tempos: [],
    parts: [],
  }
  function wake() {
    root.classList.remove('quiet')
    clearTimeout(hideTimer)
    if (transport.playing && !panels.active) {
      hideTimer = window.setTimeout(() => {
        if (
          !panels.active &&
          transport.playing &&
          !document.querySelector('.hud input:hover,.hud button:focus-visible,.hud input:focus-visible')
        )
          root.classList.add('quiet')
      }, 2950)
    }
  }
  const quiet = () => {
    if (!panels.active && !board) root.classList.toggle('quiet')
  }
  function resize() {
    if (panels.locked) return
    const { clientWidth: w, clientHeight: h } = root
    if (!w || !h) return
    const budget = quality === 'high' ? 8_300_000 : quality === 'fast' ? 1_100_000 : 3_100_000 * adaptive
    const scale = Math.min(window.devicePixelRatio || 1, Math.sqrt(budget / (w * h)))
    stage.cinematic = quality === 'high' || (quality === 'auto' && adaptive > 0.34)
    stage.resize(w * scale, h * scale)
    dirty = true
  }
  function exitCover() {
    if (!cover) return
    cover = false
    stage.load(transport.score)
    dirty = true
  }
  function render() {
    requestAnimationFrame(render)
    if (panels.locked || document.hidden) return
    if (!dirty && !transport.playing && !board && !camera.transitioning) {
      lastFrame = 0
      return
    }
    const now = performance.now()
    if (quality === 'auto' && lastFrame && now - lastFrame < 200 && transport.playing) {
      if (now - lastFrame > 39) slow++
      else slow = Math.max(0, slow - 1)
      if (slow > 40 && adaptive > 0.34) {
        adaptive *= 0.68
        resize()
        slow = 0
      }
    }
    lastFrame = now
    const time = board?.time ?? transport.time
    const pose = camera.pose(time, stage.camera.aspect, cover)
    stage.draw(cover ? coverTime : time, pose)
    timeline.update()
    dirty = false
  }
  function reflect() {
    const playing = transport.playing
    play.title = playing ? 'Pause (Space)' : 'Play (Space)'
    play.ariaLabel = playing ? 'Pause' : 'Play'
    setIcon(play, transport.loading ? 'loading' : playing ? 'pause' : 'play')
    button('repeat').ariaPressed = String(transport.loop)
    $('rate').textContent = transport.rate + '×'
    const vol = transport.muted ? 0 : transport.volume
    setIcon($('mute'), vol === 0 ? 'mute' : vol < 0.48 ? 'low' : 'sound')
    $('mute').title = vol === 0 ? 'Unmute (M)' : 'Mute (M)'
    $('mute').ariaLabel = vol === 0 ? 'Unmute' : 'Mute'
    input('volume').value = String(vol)
    input('volume').style.setProperty('--value', vol * 100 + '%')
    board?.setVolume(vol)
    if (playing) exitCover()
    dirty = true
    wake()
  }
  function title() {
    const score = track().score
    $('song').textContent = score.title
    $('artist').textContent = score.artist
    $('library').title = score.title + ' · Choose music'
    $('mixer').hidden = score.kind !== 'midi'
    document.title = score.title === 'Pipe Dream' ? 'Pipe Dream' : score.title + ' · Pipe Dream'
  }
  function switchTo(index: number, autoplay = true, compare = false) {
    if (panels.locked) return
    leaveKeyboard()
    panels.close()
    const at = compare ? transport.time : 0
    current = mod(index, tracks.length)
    cover = compare && cover
    const song = applyMix(track().score, track().mix)
    stage.load(song)
    transport.replace(song, at, autoplay)
    camera.load(song)
    if (compare) camera.onChange()
    else camera.select('auto', false)
    title()
    timeline.load()
    dirty = true
  }
  function compareSound(openMixer = false) {
    const recording = transport.score.kind === 'film'
    if (!filmURL || (!recording && !track().score.reconstructContacts)) return
    let index = tracks.findIndex((t) => (recording ? t.score.reconstructContacts : t.score.kind === 'film'))
    if (index < 0) index = tracks.push(cueTrack()) - 1
    switchTo(index, transport.playing, true)
    if (openMixer && recording) mix()
    notify(
      recording
        ? 'MIDI remix · ' + fontName + ' · B for the recording'
        : 'Original recording · B for the MIDI remix',
      3000,
    )
  }
  let importId=0
  async function load(files: File[]) {
    if (!files.length || panels.locked) return
    const id=++importId
    if (files.length === 1 && /\.(sf2|sf3|dls)$/i.test(files[0].name)) {
      await loadBank(files[0])
      return
    }
    if (!files.some(isArchive)) {
      await addTracks(files.map(file=>({ name:file.name, folder:'', open:()=>file })), id)
      return
    }
    panels.close()
    const {songs,skipped}=await midiCollection(files)
    if(id!==importId || panels.locked)return
    if(skipped.length)notify(skipped[0],4700)
    if(!songs.length)return
    panels.open('open','center','Choose MIDI tracks','collection',body=>{
      chooseTracks(body,songs,selected=>{
        panels.close()
        void addTracks(selected,id)
      })
    })
  }
  async function addTracks(songs:MidiFile[],id:number){
    const incoming: Track[] = []
    const errors:string[]=[]
    for (const song of songs) {
      if(id!==importId || panels.locked)return
      try {
        incoming.push(await importMidi(song.open()))
      } catch (e) {
        errors.push(song.name+' · '+(e as Error).message)
      }
    }
    if(id!==importId || panels.locked)return
    if (incoming.length) {
      const first=tracks.length
      tracks.push(...incoming)
      switchTo(first)
      if (incoming.length > 1) notify('Added ' + incoming.length + ' tracks')
    }
    if (errors.length) notify(errors.length===1?errors[0]:'Skipped '+errors.length+' unreadable MIDI files.', 4600)
  }
  function choose() {
    panels.open('library', 'nw', 'Music', 'library-panel', (body) => {
      tracks.forEach(({ score }, index) => {
        const item = node('button', 'library-item' + (current === index ? ' selected' : ''))
        const text = node('span')
        text.append(
          node('strong', '', score.title),
          node('small', '', score.artist + ' · ' + clock(score.duration)),
        )
        item.append(icon(score.kind === 'film' ? 'movie' : 'song'), text)
        if (current === index) item.append(icon('check'))
        item.onclick = () => {
          const comparing =
            (track().score.kind === 'film' && score.reconstructContacts) ||
            (track().score.reconstructContacts && score.kind === 'film')
          if (comparing) compareSound()
          else switchTo(index)
        }
        body.append(item)
      })
      body.append(node('hr'), action('Open MIDI files or ZIP', 'plus', openFile, 'text-button'))
      const download = node('a', 'text-button', 'Save example MIDI')
      download.href = demoURL
      download.download = 'Clockwork Overture.mid'
      body.append(download)
    })
  }
  function openFile() {
    panels.close()
    input('file').click()
  }
  function mix() {
    if (track().score.kind !== 'midi') return
    panels.open('mixer', 'ne', 'Channel mixer', 'mix-panel', (body) => {
      buildMix(body, track().score, track().mix, (mix, visual) => {
        const item = track()
        item.mix = mix
        const mixed = applyMix(item.score, mix)
        exitCover()
        stage.load(mixed)
        camera.load(mixed)
        if (visual) transport.score = mixed
        else transport.replace(mixed, transport.time, transport.playing)
        $('view-label').textContent = viewName(camera.name)
        timeline.load()
        dirty = true
      })
    })
  }
  function wheel() {
    return board ? wheelForProgram(board.program) : scoreWheel(transport.score)
  }
  function viewName(name: CameraName | 'free') {
    return name === 'marimba' ? wheelNames[wheel()] : labels[name]
  }
  function view() {
    panels.open(board ? 'live' : 'view', board ? 'ne' : 'sw', 'Camera', 'cameras', (body) => {
      const select = (name: CameraName) => {
        panels.close()
        camera.select(name)
      }
      for (const [i, name] of cameraNames.entries()) {
        const auto = name === 'auto'
        const item = action(
          viewName(name),
          auto ? 'movie' : 'camera',
          () => select(name),
          auto ? 'menu-action' : 'camera',
        )
        if (!auto) {
          const poster = node('img')
          poster.alt = ''
          poster.src = thumbs['./assets/cameras/' + (name === 'marimba' ? wheel() : name) + '.webp']
          item.firstElementChild!.replaceWith(poster)
        }
        if (camera.name === name) {
          item.classList.add('selected')
          item.append(icon('check'))
        } else item.append(node('kbd', '', auto ? 'C' : String(i)))
        body.append(item)
      }
    })
  }
  function speed() {
    panels.open('rate', 'se', 'Speed', 'speed-select', (body) => {
      for (const n of speeds) {
        const btn = node('button', 'menu-action', n === 1 ? 'Normal' : n + '×')
        if (transport.rate === n) {
          btn.classList.add('selected')
          btn.append(icon('check'))
        }
        btn.onclick = () => {
          transport.rate = n
          panels.close()
        }
        body.append(btn)
      }
    })
  }
  async function loadBank(file: SoundChoice = 'workshop') {
    if (panels.locked) return
    panels.close()
    leaveKeyboard()
    const previous = transport.score
    const resume = transport.playing && previous.kind === 'midi'
    if (resume) transport.pause()
    notify('Loading instruments…', 12000)
    try {
      await transport.synth.changeBank(file)
      fontName = typeof file === 'string' ? (file === 'workshop' ? 'Workshop' : 'General MIDI') : file.name
      notify('MIDI bank · ' + fontName)
    } catch {
      notify('Could not read this sound bank. Choose an SF2, SF3 or DLS file.', 4800)
    }
    if (resume && previous === transport.score && !board) void transport.play()
  }
  function options() {
    panels.open('settings', 'ne', 'Options', 'options', (body) => {
      const row = (label: string, symbol: Parameters<typeof action>[1], fn: () => void, detail = '') => {
        const btn = action(label, symbol, fn)
        if (detail) btn.append(node('small', '', detail))
        body.append(btn)
      }
      if (!board && matchMedia('(max-width:640px)').matches) {
        row('Playback speed', 'speed', speed, transport.rate + '×')
        row(
          'Repeat',
          'repeat',
          () => {
            toggleLoop()
            panels.close()
          },
          transport.loop ? 'On' : 'Off',
        )
        if (transport.score.kind === 'midi') row('Channel mixer', 'mix', mix)
        if (innerWidth <= 350) row('Play live', 'keys', enterKeyboard)
        body.append(node('hr'))
      }
      if (!board)
        row('Export video', 'export', () => {
          leaveKeyboard()
          exitCover()
          exportPanel(panels, transport, filmURL, camera, stage, resize, viewName(camera.name))
        })
      if (!board && transport.score.kind === 'film')
        row('Remix as MIDI', 'mix', () => compareSound(true), 'B')
      if (!board && filmURL && track().score.reconstructContacts)
        row('Return to recording', 'movie', () => compareSound(), 'B')
      if (!board && (transport.score.kind === 'film' || track().score.reconstructContacts))
        row('Save MIDI cues', 'download', () => {
          saveBlob(new Blob([midiCues(filmScore())], { type: 'audio/midi' }), 'Pipe Dream - MIDI cues.mid')
          panels.close()
          notify('Saved one note per ball, with estimated pitches and dynamics.', 4700)
        })
      row('Save frame', 'photo', () => {
        panels.close()
        const t = board?.time ?? transport.time
        stage.draw(cover ? coverTime : t, camera.pose(t, stage.camera.aspect, cover))
        canvas.toBlob((blob) => {
          if (blob) {
            const a = node('a')
            a.download = transport.score.title + ' - ' + clock(t).replace(/:/g, '-') + '.png'
            a.href = URL.createObjectURL(blob)
            a.click()
            setTimeout(() => URL.revokeObjectURL(a.href), 16000)
          }
        })
      })
      body.append(node('hr'))
      if (!board)
        row(
          'MIDI sound bank',
          'bank',
          () => {
            panels.open('settings', 'ne', 'MIDI sound bank', 'banks', (area) => {
              for (const [value, label] of [
                ['workshop', 'Workshop'],
                ['general', 'General MIDI'],
              ] as const) {
                const btn = action(label, value === 'workshop' ? 'bank' : 'song', () => void loadBank(value))
                if (label === fontName) {
                  btn.classList.add('selected')
                  btn.append(icon('check'))
                }
                area.append(btn)
              }
              area.append(
                node(
                  'p',
                  'caption',
                  'Workshop adds a gold vibraphone, rosewood marimba, wooden rail, chimes and drum accents. In the Pipe Dream remix, each triple plays both strings and its pad. General MIDI plays the plain score.',
                ),
              )
              area.append(
                node('hr'),
                action('Open SoundFont…', 'open', () => {
                  panels.close()
                  input('bank').click()
                }),
              )
            })
          },
          fontName,
        )
      row(
        'Graphics',
        'quality',
        () => {
          panels.open('settings', 'ne', 'Graphics', 'graphics', (area) => {
            for (const key of ['auto', 'high', 'fast'] as const) {
              const label = { auto: 'Adaptive', high: 'High quality', fast: 'Performance' }[key]
              const btn = action(
                label,
                key === 'auto' ? 'quality' : key === 'high' ? 'capture' : 'speed',
                () => {
                  quality = key
                  adaptive = 1
                  resize()
                  panels.close()
                  notify(label)
                },
              )
              if (quality === key) {
                btn.classList.add('selected')
                btn.append(icon('check'))
              }
              area.append(btn)
            }
            area.append(
              node(
                'p',
                'caption',
                'Adaptive adjusts resolution during playback. Performance turns off lens effects.',
              ),
            )
          })
        },
        { auto: 'Adaptive', high: 'High', fast: 'Performance' }[quality],
      )
      row(
        'Controls & credits',
        'help',
        () =>
          panels.open('settings', 'center', 'Controls & credits', 'help', (body) => help(body, !!filmURL)),
        '?',
      )
    })
  }
  function leaveKeyboard() {
    if (!board) return
    board.dispose()
    board = undefined
    stage.load(transport.score)
    root.classList.remove('live-mode')
    $('live').replaceChildren(icon('keys'), node('span', '', 'Play live'))
    $('live').ariaLabel = 'Play live'
    $('live').title = 'Play an instrument'
    camera.select('auto')
    title()
    dirty = true
  }
  function enterKeyboard() {
    if (board || panels.locked) return
    panels.close()
    transport.pause()
    exitCover()
    stage.load(liveScore)
    board = new Keyboard(
      (note) => stage.motion.strike(note),
      (machine) => {
        stage.motion.setWheel(wheel())
        camera.select(machine)
      },
      leaveKeyboard,
    )
    board.setVolume(transport.muted ? 0 : transport.volume)
    root.classList.add('live-mode')
    $('live').replaceChildren(icon('camera'), node('span', '', 'Camera'))
    $('live').ariaLabel = 'Camera'
    $('live').title = 'Choose camera'
    $('song').textContent = 'Play live'
    $('artist').textContent = 'Tap an instrument or use your keys'
    dirty = true
  }
  const toggleLoop = () => {
    transport.loop = !transport.loop
    reflect()
  }
  const toggleMute = () => {
    if (!transport.volume) {
      transport.volume = 0.78
      transport.muted = false
    } else transport.muted = !transport.muted
  }
  const skip = (dt: number) => {
    exitCover()
    transport.seek(transport.time + dt)
  }
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (root.requestFullscreen) await root.requestFullscreen()
      else quiet()
    } catch {
      notify('Fullscreen is unavailable here.')
    }
  }
  document.onfullscreenchange = () => {
    setIcon($('fullscreen'), document.fullscreenElement ? 'collapse' : 'expand')
    $('fullscreen').ariaLabel = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'
    resize()
  }
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') wake()
  })
  root.addEventListener('focusin', wake)
  input('file').onchange = () => {
    const el = input('file')
    void load(Array.from(el.files ?? []))
    el.value = ''
  }
  input('bank').onchange = () => {
    const el = input('bank')
    if (el.files?.[0]) void loadBank(el.files[0])
    el.value = ''
  }
  root.ondragenter = (e) => {
    if (!e.dataTransfer?.types.includes('Files') || panels.locked) return
    e.preventDefault()
    dragDepth++
    $('drop').hidden = false
  }
  root.ondragover = (e) => {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  }
  root.ondragleave = () => {
    dragDepth = Math.max(0, dragDepth - 1)
    $('drop').hidden = dragDepth === 0
  }
  root.ondrop = (e) => {
    e.preventDefault()
    dragDepth = 0
    $('drop').hidden = true
    void load(Array.from(e.dataTransfer?.files ?? []))
  }
  play.onclick = () => transport.toggle()
  $('next').onclick = () => switchTo(current + 1)
  $('previous').onclick = () => {
    if (transport.time > 3) transport.seek(0)
    else switchTo(current - 1)
  }
  $('ahead').onclick = () => skip(10)
  $('back').onclick = () => skip(-10)
  $('view').onclick = view
  $('recenter').onclick = () => camera.select('auto')
  $('open').onclick = openFile
  $('mixer').onclick = mix
  $('library').onclick = choose
  $('rate').onclick = speed
  $('repeat').onclick = toggleLoop
  $('settings').onclick = options
  $('live').onclick = () => (board ? view() : enterKeyboard())
  $('fullscreen').onclick = fullscreen
  $('mute').onclick = toggleMute
  input('volume').oninput = () => {
    transport.volume = +input('volume').value
    transport.muted = false
  }
  camera.onChange = () => {
    const name = camera.name
    stage.focus = name === 'auto' || name === 'free' || name === 'overview' ? undefined : name
    $('view-label').textContent = viewName(name)
    $('recenter').hidden = camera.name === 'auto'
    dirty = true
    wake()
  }
  camera.onTap = (x, y) => {
    if (panels.active || dismissal) return
    if (board) {
      const pick = stage.pick(x, y, board.piano)
      if (pick) board.tap(pick.machine, pick.pitch)
      return
    }
    if (matchMedia('(pointer:coarse)').matches && transport.playing) {
      quiet()
      return
    }
    if (root.classList.contains('quiet')) wake()
    transport.toggle()
  }
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || panels.locked) return
    if (e.key === 'Escape') {
      if (board) leaveKeyboard()
      else if (camera.name !== 'auto') camera.select('auto')
      else wake()
      return
    }
    if (board && /^[1-8]$/.test(e.key) && !panels.active) {
      camera.select(cameraNames[+e.key])
      e.preventDefault()
      return
    }
    if (board || panels.active || e.target instanceof HTMLSelectElement) return
    if (e.target instanceof HTMLInputElement && e.target !== input('scrub') && e.key.startsWith('Arrow'))
      return
    const key = e.key.toLowerCase()
    if (e.repeat && !key.startsWith('arrow')) return
    if (
      (key === ' ' || key === 'enter') &&
      e.target instanceof HTMLButtonElement &&
      e.target.matches(':focus-visible')
    )
      return
    switch (key) {
      case ' ':
        transport.toggle()
        break
      case 'arrowleft':
        skip(-10)
        break
      case 'arrowright':
        skip(10)
        break
      case 'arrowdown':
      case 'arrowup':
        transport.volume = transport.volume + (key === 'arrowup' ? 0.05 : -0.05)
        transport.muted = false
        break
      case 'f':
      case 'enter':
        void fullscreen()
        break
      case 'b':
        if (!e.repeat) compareSound()
        break
      case 'r':
        exitCover()
        transport.seek(0)
        break
      case 'o':
        openFile()
        break
      case 'l':
        toggleLoop()
        break
      case 'm':
        toggleMute()
        break
      case 'h':
        quiet()
        return
      case 'c':
      case '0':
        camera.select('auto')
        break
      case '[':
      case ']':
        transport.rate =
          speeds[clamp(speeds.indexOf(transport.rate) + (key === ']' ? 1 : -1), 0, speeds.length - 1)]
        notify(transport.rate + '×', 950)
        break
      case '?':
        panels.open('settings', 'center', 'Controls & credits', 'help', (body) => help(body, !!filmURL))
        break
      default:
        if (/^[1-8]$/.test(key)) camera.select(cameraNames[+key])
        else return
    }
    e.preventDefault()
    wake()
  })
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    transport.pause()
    notify('Graphics paused. Waiting for the GPU…', 12000)
  })
  canvas.addEventListener('webglcontextrestored', () => {
    dirty = true
    notify('Graphics restored.')
  })
  transport.onError = failure
  transport.onChange = reflect
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', () => {
    dirty = true
  })
  new ResizeObserver(resize).observe(root)
  resize()
  stage.load(transport.score.kind === 'film' ? transport.score : filmScore())
  reflect()
  title()
  render()
  play.disabled = false
  $('loading').classList.add('done')
  setTimeout(() => ($('loading').hidden = true), 410)
}
start().catch((e) => {
  console.error(e)
  $('loading').classList.add('failed')
  $('loading').querySelector('span')!.textContent = String(
    e?.message || 'This browser could not start the WebGL player.',
  )
})
