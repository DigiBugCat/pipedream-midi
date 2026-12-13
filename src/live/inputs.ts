import type { Input } from './engine'

function keyPitch(event: KeyboardEvent) {
  const key = event.code ? event.code.replace(/^Key/, '') : event.key.toUpperCase()
  const index = key.length === 1 ? 'AWSEDFTGYHUJK'.indexOf(key) : -1
  return index < 0 ? undefined : 60 + index
}

function editing(event: KeyboardEvent) {
  return event
    .composedPath()
    .some(
      (el) =>
        el instanceof HTMLElement &&
        (el.isContentEditable || el.matches('input, textarea, select, [role="textbox"], [role="combobox"]')),
    )
}

export class LiveInputs {
  private pressed = new Set<number>()
  private ports = new Map<MIDIInput, number>()
  private access?: MIDIAccess

  constructor(private send: (event: Input) => void) {
    window.addEventListener('keydown', this.down)
    window.addEventListener('keyup', this.up)
    window.addEventListener('blur', this.release)
  }

  private down = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    )
      return
    const pitch = keyPitch(event)
    if (pitch === undefined || this.pressed.has(pitch) || editing(event)) return
    this.pressed.add(pitch)
    event.preventDefault()
    this.send({ port: 0, bytes: [0x90, pitch, 100] })
  }

  private up = (event: KeyboardEvent) => {
    // Focus or modifiers can change while a note is held.
    const pitch = keyPitch(event)
    if (pitch !== undefined && this.pressed.delete(pitch)) this.send({ port: 0, bytes: [0x80, pitch, 0] })
  }

  private release = () => {
    this.pressed.clear()
    this.send({ port: 0, bytes: [0xb0, 123, 0] })
  }

  private midi = (event: MIDIMessageEvent) => {
    const port = this.ports.get(event.currentTarget as MIDIInput)
    const bytes = event.data
    if (!port || !bytes || (bytes[0] >= 0xf0 && bytes[0] !== 0xff)) return
    this.send({ port, bytes })
  }

  connect(access: MIDIAccess) {
    this.access = access
    access.addEventListener('statechange', this.refresh)
    return this.refresh()
  }

  private remove(input: MIDIInput) {
    this.ports.delete(input)
    input.removeEventListener('midimessage', this.midi)
    void input.close().catch(() => {}) // A physically unplugged device may already be gone.
  }

  private refresh = () => {
    const connected = Array.from(this.access!.inputs.values()).filter((input) => input.state === 'connected')
    for (const [input, port] of this.ports) {
      if (connected.includes(input)) continue
      this.remove(input)
      this.send({ port, bytes: [0xff] })
    }
    const used = new Set(this.ports.values())
    for (const input of connected) {
      if (this.ports.has(input)) continue
      let port = 1
      while (used.has(port)) port++
      used.add(port)
      this.ports.set(input, port)
      // Web MIDI opens the input when its first listener is attached.
      input.addEventListener('midimessage', this.midi)
    }
    return connected.map((input) => input.name?.trim() || 'MIDI input')
  }

  dispose() {
    window.removeEventListener('keydown', this.down)
    window.removeEventListener('keyup', this.up)
    window.removeEventListener('blur', this.release)
    this.access?.removeEventListener('statechange', this.refresh)
    for (const input of this.ports.keys()) this.remove(input)
  }
}
