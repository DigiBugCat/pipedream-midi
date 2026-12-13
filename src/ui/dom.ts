import {
  AudioLines,
  AudioWaveform,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  createElement,
  Download,
  Ellipsis,
  FileMusic,
  FolderOpen,
  Focus,
  Gauge,
  Headphones,
  Info,
  Keyboard,
  LoaderCircle,
  Maximize,
  Minimize,
  Music2,
  Orbit,
  Pause,
  Piano,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  Video,
  X,
  Cable,
  Plus,
  ScanLine,
  Search,
  Save,
  Film,
  Box,
  ListMusic,
  MonitorCog,
  Camera,
} from 'lucide'

const icons = {
  prev: SkipBack,
  next: SkipForward,
  play: Play,
  pause: Pause,
  loading: LoaderCircle,
  back: RotateCcw,
  ahead: RotateCw,
  more: Ellipsis,
  close: X,
  down: ChevronDown,
  right: ChevronRight,
  check: Check,
  orbit: Orbit,
  camera: Video,
  home: Focus,
  keys: Piano,
  mix: SlidersHorizontal,
  levels: AudioLines,
  sound: Volume2,
  low: Volume1,
  mute: VolumeX,
  repeat: Repeat,
  export: Clapperboard,
  movie: Film,
  help: CircleHelp,
  info: Info,
  expand: Maximize,
  collapse: Minimize,
  controls: Keyboard,
  speed: Gauge,
  open: FolderOpen,
  download: Download,
  file: FileMusic,
  song: Music2,
  monitor: Headphones,
  bank: AudioWaveform,
  midi: Cable,
  plus: Plus,
  capture: ScanLine,
  search: Search,
  save: Save,
  cube: Box,
  playlist: ListMusic,
  quality: MonitorCog,
  photo: Camera,
}
export type Icon = keyof typeof icons
export function icon(name: Icon) {
  return createElement(icons[name], { 'aria-hidden': 'true', 'data-name': name, 'stroke-width': 1.85 })
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const input = (id: string) => $<HTMLInputElement>(id)
export const button = (id: string) => $<HTMLButtonElement>(id)
export const setIcon = (btn: HTMLElement, name: Icon) => btn.replaceChildren(icon(name))
export function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (text !== undefined) el.textContent = text
  return el
}
export const clock = (t: number) => {
  const sec = Math.floor(Math.max(0, t))
  return (
    (sec >= 3600 ? Math.floor(sec / 3600) + ':' : '') +
    String(Math.floor(sec / 60) % 60).padStart(sec >= 3600 ? 2 : 1, '0') +
    ':' +
    String(sec % 60).padStart(2, '0')
  )
}
export function slider(value: number, label: string, onInput: (v: number) => void) {
  const el = node('input', 'level-control')
  el.type = 'range'
  el.min = '0'
  el.max = '1'
  el.step = '.01'
  el.value = String(value)
  el.ariaLabel = label
  el.style.setProperty('--value', value * 100 + '%')
  el.oninput = () => {
    el.style.setProperty('--value', +el.value * 100 + '%')
    onInput(+el.value)
  }
  return el
}
export function action(name: string, symbol: Icon, click: () => void, cls = 'menu-action') {
  const el = node('button', cls)
  el.append(icon(symbol), node('span', '', name))
  el.onclick = click
  return el
}
export function notify(message: string, ms = 3200) {
  clearTimeout(toastTimer)
  const el = $('toast')
  el.textContent = message
  el.hidden = false
  toastTimer = window.setTimeout(() => (el.hidden = true), ms)
}
let toastTimer = 0
export function failure(err: unknown) {
  console.error(err)
  notify((err as Error)?.message || 'Could not load this performance.', 5400)
}
export function saveBlob(blob: Blob, file: string) {
  const url = URL.createObjectURL(blob)
  const a = node('a')
  a.href = url
  a.download = file
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 45000)
}
export function initIcons() {
  document
    .querySelectorAll<HTMLElement>('[data-icon]')
    .forEach((el) => el.replaceWith(icon(el.dataset.icon as Icon)))
}
