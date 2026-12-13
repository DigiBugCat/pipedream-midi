import { LiveSession, kitKeys } from '../live'
import { programSelect } from './mixer'
import { wheelForProgram, wheelNames } from '../scene/motion'
import { machines, instrument, type Machine, type Strike } from '../music/score'
import { $, action, node, failure, icon, notify } from './dom'

const letters = 'AWSEDFTGYHUJK'
export class Keyboard {
  private keys: HTMLButtonElement[] = []
  private pointers = new Map<number, number>()
  private session: LiveSession
  private root = $('live-strip')
  private disposed = false
  private select = programSelect(11)
  constructor(strike: (n: Strike) => void, look: (name: Machine | 'overview') => void, leave: () => void) {
    this.session = new LiveSession(
      (n) => {
        strike(n)
        if (n.channel === 0) this.flash(n.pitch)
        if (n.channel === 9) this.flash(60 + kitKeys.indexOf(n.pitch))
      },
      (e) => {
        failure(e)
        leave()
      },
    )
    const info = node('div', 'live-controls')
    const piano = node('div', 'piano')
    const connect = action(
      'Connect MIDI',
      'midi',
      async () => {
        try {
          const devices = await this.session.connectMIDI()
          if (this.disposed) return
          look('overview')
          notify(
            devices.length
              ? 'Listening to ' + devices.join(', ')
              : 'No MIDI device yet. Connect a keyboard to play.',
          )
          connect.replaceChildren(
            icon('midi'),
            node('span', '', devices.length ? 'MIDI connected' : 'Listening'),
          )
        } catch (e) {
          if (!this.disposed) failure(e)
        }
      },
      'pill glass',
    )
    this.select.add(new Option('Drum kit', 'kit'), 0)
    this.select.onchange = () => {
      const drums = this.select.value === 'kit'
      this.session.setDrums(drums)
      document.getElementById('artist')!.textContent = drums
        ? 'Tap a drum or use your keys'
        : 'Tap an instrument or use your keys'
      if (drums) {
        look('kit')
        notify('Drum kit', 1200)
        this.select.blur()
        return
      }
      this.session.setProgram(+this.select.value)
      const station = instrument(+this.select.value, 64, false)
      look(station)
      notify(station === 'marimba' ? wheelNames[wheelForProgram(this.program)] : machines[station], 1200)
      this.select.blur()
    }
    const exit = action('Done', 'close', leave, 'pill primary')
    info.append(this.select, connect, exit)
    let white = 0
    for (let k = 0; k < letters.length; k++) {
      const black = [1, 3, 6, 8, 10].includes(k)
      const key = node('button', black ? 'sharp' : 'natural', letters[k])
      key.ariaLabel =
        ['C', 'C sharp', 'D', 'D sharp', 'E', 'F', 'F sharp', 'G', 'G sharp', 'A', 'A sharp', 'B', 'C'][k] +
        (k === 12 ? '5' : '4')
      key.dataset.note = String(k + 60)
      key.style.left = white * 12.5 - (black ? 3.85 : 0) + '%'
      if (!black) white++
      key.onclick = (e) => {
        if (e.detail === 0) {
          this.session.noteOn(60 + k)
          window.setTimeout(() => this.session.noteOff(60 + k), 250)
        }
      }
      this.keys.push(key)
      piano.append(key)
    }
    const release = (id: number) => {
      const n = this.pointers.get(id)
      if (n === undefined) return
      this.pointers.delete(id)
      if (![...this.pointers.values()].includes(n)) {
        this.session.noteOff(n)
        this.keys[n - 60].classList.remove('pressed')
      }
    }
    const pianoMove = (e: PointerEvent) => {
      const hovered = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      const n = Number(hovered?.dataset.note)
      if (n === this.pointers.get(e.pointerId)) return
      release(e.pointerId)
      if (!this.keys[n - 60]) return
      this.pointers.set(e.pointerId, n)
      this.session.noteOn(n)
      this.keys[n - 60].classList.add('pressed')
    }
    piano.onpointerdown = (e) => {
      e.preventDefault()
      piano.setPointerCapture(e.pointerId)
      pianoMove(e)
    }
    piano.onpointermove = (e) => {
      if (piano.hasPointerCapture(e.pointerId)) pianoMove(e)
    }
    piano.onlostpointercapture = (e) => release(e.pointerId)
    this.root.replaceChildren(piano, info)
    this.root.hidden = false
    this.root.classList.add('warming')
    this.session.setProgram(+this.select.value)
    void this.session
      .start()
      .then(() => {
        if (!this.disposed) {
          this.root.classList.remove('warming')
          look('marimba')
        }
      })
      .catch((e) => {
        if (!this.disposed) {
          failure(e)
          leave()
        }
      })
  }
  get program() {
    return +this.select.value
  }
  get piano() {
    return +this.select.value < 6
  }
  tap(machine: Machine, pitch: number) {
    this.session.tap(machine, pitch)
  }
  setVolume(v: number) {
    this.session.setVolume(v)
  }
  get time() {
    return this.session.time
  }
  private flash(pitch: number) {
    const el = this.keys[pitch - 60]
    if (!el) return
    el.classList.add('strike')
    setTimeout(() => el.classList.remove('strike'), 163)
  }
  dispose() {
    this.disposed = true
    this.root.hidden = true
    this.root.replaceChildren()
    this.session.dispose()
  }
}
