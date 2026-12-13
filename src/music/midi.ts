import {
  defaultBank,
  instrument,
  preRoll,
  programs,
  systemReset,
  type Message,
  type MidiSystem,
  type Part,
  type Score,
  type Strike,
} from './score'

class Reader {
  position = 0
  constructor(private data: Uint8Array) {}
  get remaining() {
    return this.data.length - this.position
  }
  read(n = 1) {
    if (n > this.remaining) throw Error('This MIDI file ends unexpectedly.')
    const start = this.position
    this.position += n
    return this.data.subarray(start, this.position)
  }
  byte() {
    if (!this.remaining) throw Error('Missing MIDI event data.')
    return this.data[this.position++]
  }
  uint(n: number, little = false) {
    const data = this.read(n)
    let value = 0
    for (let i = 0; i < n; i++) value = value * 256 + data[little ? n - 1 - i : i]
    return value
  }
  id() {
    return String.fromCharCode(...this.read(4))
  }
  variable() {
    let value = 0
    for (let i = 0; i < 4; i++) {
      const b = this.byte()
      value = value * 128 + (b & 127)
      if (b < 128) return value
    }
    throw Error('Invalid MIDI time or event length.')
  }
}

function unwrap(data: Uint8Array) {
  const file = new Reader(data)
  const id = file.id()
  if (id === 'MThd') return file
  if (id === 'RIFF') {
    const riff = new Reader(file.read(file.uint(4, true)))
    if (riff.id() === 'RMID') {
      while (riff.remaining >= 8) {
        const tag = riff.id(),
          len = riff.uint(4, true)
        const chunk = new Reader(riff.read(len))
        if (tag === 'data') {
          if (chunk.id() === 'MThd') return chunk
          break
        }
        if (len & 1) riff.read(1)
      }
    }
  }
  throw Error('Choose a Standard MIDI file (.mid, .midi, .kar or .rmi).')
}

type Raw = { tick: number; port: number; track: number; data?: number[]; tempo?: number }
function trackData(
  r: Reader,
  track: number,
  ports: Map<number, number>,
  names: string[],
  budget: { left: number },
) {
  const raw: Raw[] = []
  let tick = 0,
    running = 0,
    port = 0
  let sysex: number[] | undefined
  while (r.remaining) {
    if (--budget.left < 0) throw Error('This score has too many events for the browser.')
    tick += r.variable()
    let status = r.byte()
    if (status < 128) {
      if (!running) throw Error('Invalid running status in MIDI track.')
      status = running
      r.position--
    }
    if (status === 255) {
      const type = r.byte(),
        bytes = r.read(r.variable())
      if (type === 47) {
        if (bytes.length) throw Error('Invalid MIDI end of track.')
        break
      }
      if (type === 81) {
        if (bytes.length !== 3) throw Error('Invalid MIDI tempo.')
        const tempo = bytes[0] * 65536 + bytes[1] * 256 + bytes[2]
        if (!tempo) throw Error('Invalid MIDI tempo.')
        raw.push({ tick, port, track, tempo })
      }
      if (type === 3 && !names[track]) {
        const text = new TextDecoder()
          .decode(bytes.subarray(0, 240))
          .replace(/[\x00-\x1F]/g, '')
          .trim()
        if (text && !text.includes('�')) names[track] = text
      }
      if (type === 33) {
        if (bytes.length !== 1) throw Error('Invalid MIDI port.')
        if (!ports.has(bytes[0])) ports.set(bytes[0], ports.size)
        if (ports.size > 16) throw Error('This score needs more than 16 MIDI ports.')
        port = ports.get(bytes[0])!
      }
    } else if (status === 240 || status === 247) {
      const block = r.read(r.variable())
      running = 0
      // F7 continues an earlier F0 packet. Ignore unframed escapes and large
      // bulk dumps. A live-input port select (F5) must not reroute a file.
      if (status === 240) sysex = [240]
      if (!sysex) continue
      if (sysex.length + block.length > 65537) {
        sysex = undefined
        continue
      }
      for (const byte of block) {
        if (byte >= 128) {
          if (byte === 247 && sysex.length > 1) raw.push({ tick, port, track, data: [...sysex, 247] })
          sysex = undefined
          break
        }
        sysex.push(byte)
      }
    } else if (status < 240) {
      running = status
      const code = status >> 4
      const data = [status, r.byte()]
      if (code !== 12 && code !== 13) data.push(r.byte())
      if (data[1] > 127 || data[2] > 127) throw Error('Malformed MIDI channel message.')
      raw.push({ tick, track, port, data })
    } else throw Error('Unsupported system message in MIDI file.')
  }
  return { raw, tick }
}

function timedEvents(raw: Raw[], division: number) {
  let tempo = 500000,
    tick = 0,
    time = 0
  const smpte = division & 32768
  let frames = 256 - (division >> 8)
  if (smpte && ![24, 25, 29, 30].includes(frames)) throw Error('Invalid MIDI SMPTE frame rate.')
  if (frames === 29) frames = 30000 / 1001
  if (!division || (smpte && !(division & 255))) throw Error('The MIDI time division is zero.')
  return raw.map((e) => {
    const secondsPerTick = smpte ? 1 / (frames * (division & 255)) : tempo / (division * 1e6)
    time += (e.tick - tick) * secondsPerTick
    tick = e.tick
    if (e.tempo) tempo = e.tempo
    return Object.assign(e, { time })
  })
}

type Key = { ordinal: number; on: number; off?: number }
type ChannelKeys = {
  down: Map<number, { keys: Key[]; head: number }>
  held: Key[]
  pedal: boolean
  mono: boolean
}

// Pair overlapping notes FIFO. The same state machine supplies visual note
// lengths on import and the precise note-on/off messages to replay on seek.
export function activeNotes(
  messages: Message[],
  count: number,
  ended?: (ordinal: number, time: number) => void,
) {
  const channels = new Map<number, ChannelKeys>()
  let ordinal = 0
  function releasePedal(state: ChannelKeys, time: number) {
    for (const key of state.held) ended?.(key.ordinal, time)
    state.held.length = 0
  }
  function releaseKeys(state: ChannelKeys, time: number, force = false) {
    if (force) releasePedal(state, time)
    for (const { keys, head } of state.down.values()) {
      for (let i = head; i < keys.length; i++) {
        if (!force && state.pedal && !state.mono) state.held.push(keys[i])
        else ended?.(keys[i].ordinal, time)
      }
    }
    state.down.clear()
  }
  for (let i = 0; i < count; i++) {
    const { time, port, bytes } = messages[i]
    const [status, pitch, value] = bytes,
      code = status >> 4
    if (code === 15 && systemReset(bytes)) {
      for (const state of channels.values()) releaseKeys(state, time, true)
      channels.clear()
      continue
    }
    if (code !== 9 && code !== 8 && code !== 11) continue
    const channel = port * 16 + (status & 15)
    let state = channels.get(channel)
    if (!state) {
      state = { down: new Map(), held: [], pedal: false, mono: false }
      channels.set(channel, state)
    }
    if (code === 11) {
      if (pitch === 64 || pitch === 121) {
        state.pedal = pitch === 64 && value >= 64
        if (!state.pedal) releasePedal(state, time)
      }
      // All Sound Off is immediate. All Notes Off and mode changes still
      // honor the damper pedal and release only the keys that are down.
      if (pitch === 120 || pitch >= 123) releaseKeys(state, time, pitch === 120)
      if (pitch === 126 || pitch === 127) state.mono = pitch === 126
      continue
    }
    let queue = state.down.get(pitch)
    if (code === 9 && value > 0) {
      if (!queue) {
        queue = { keys: [], head: 0 }
        state.down.set(pitch, queue)
      }
      queue.keys.push({ ordinal: ordinal++, on: i })
    } else if (queue) {
      const note = queue.keys[queue.head++]
      if (queue.head === queue.keys.length) state.down.delete(pitch)
      if (state.pedal && !state.mono) {
        note.off = i
        state.held.push(note)
      } else ended?.(note.ordinal, time)
    }
  }
  const active: Key[] = []
  for (const { down, held } of channels.values()) {
    for (const key of held) active.push(key)
    for (const { keys, head } of down.values()) for (let i = head; i < keys.length; i++) active.push(keys[i])
  }
  return active
}

type Patch = { program: number; drums: boolean; bank: number }

class Patches {
  private channels = new Map<number, Patch>()
  private system: MidiSystem = 'gs'

  get(channel: number) {
    let patch = this.channels.get(channel)
    if (!patch) {
      const drums = channel % 16 === 9
      const bank = defaultBank(this.system, drums)
      patch = { program: 0, drums, bank }
      this.channels.set(channel, patch)
    }
    return patch
  }
  change(channel: number, program: number) {
    const patch = this.get(channel)
    patch.program = program
    if (this.system === 'xg' || this.system === 'gm2') {
      patch.drums = patch.bank === 120 || patch.bank === 127 || (this.system === 'xg' && channel % 16 === 9)
    }
  }
  exclusive(port: number, b: number[]) {
    const system = systemReset(b)
    if (system) {
      this.system = system
      this.channels.clear()
      return
    }
    if (this.system === 'gm') return
    // Roland GS part 0 is channel 10, parts 1–9 are channels 1–9.
    if (
      b[1] === 0x41 &&
      b[3] === 0x42 &&
      b[4] === 0x12 &&
      (b[5] === 0x40 || b[5] === 0x50) &&
      b[6] >> 4 === 1
    ) {
      const part = b[6] & 15
      const channel = port * 16 + (b[5] === 0x50 ? 16 : 0) + (part === 0 ? 9 : part <= 9 ? part - 1 : part)
      const patch = this.get(channel)
      if (b[7] === 0x15 && b[8] < 128) {
        patch.drums = b[8] !== 0
        patch.program = 0
      }
      if (b[7] === 0 && b[8] < 128 && b[9] < 128) {
        patch.bank = b[8]
        this.change(channel, b[9])
      }
    }
    if (b[1] === 0x43 && b[3] === 0x4c && b[4] === 8 && b[7] < 128) {
      const channel = port * 16 + b[5],
        patch = this.get(channel)
      if (b[6] === 1) patch.bank = b[7]
      if (b[6] === 3) this.change(channel, b[7])
      if (b[6] === 7) {
        patch.drums = b[7] !== 0 || (this.system === 'xg' && channel % 16 === 9)
        patch.bank = defaultBank(this.system, patch.drums)
        if (patch.drums) patch.program = 0
      }
    }
  }
}

export function readMidi(bytes: Uint8Array, filename = 'Untitled.mid'): Score {
  const reader = unwrap(bytes)
  const header = new Reader(reader.read(reader.uint(4)))
  const format = header.uint(2),
    tracks = header.uint(2),
    division = header.uint(2)
  if (format > 2 || !tracks || (format === 0 && tracks !== 1)) throw Error('Unsupported MIDI file header.')
  const names: string[] = [],
    ports = new Map([[0, 0]])
  const events: Raw[] = [],
    budget = { left: 1_000_000 }
  let playedTicks = 0
  for (let i = 0; i < tracks;) {
    const id = reader.id()
    const track = new Reader(reader.read(reader.uint(4)))
    if (id !== 'MTrk') continue
    const { raw, tick } = trackData(track, i++, ports, names, budget)
    // Type 2 tracks are independent patterns. Play them one after another.
    if (format === 2) {
      events.push({ tick: playedTicks, track: i - 1, port: 0, tempo: 500000 })
      if (i > 1) events.push({ tick: playedTicks, track: i - 1, port: 0, data: [240, 126, 127, 9, 1, 247] })
      for (const event of raw) event.tick += playedTicks
      playedTicks += tick
    } else playedTicks = Math.max(playedTicks, tick)
    for (const event of raw) events.push(event)
  }
  events.sort((a, b) => a.tick - b.tick)
  events.push({ tick: playedTicks, track: 0, port: 0 })
  const timed = timedEvents(events, division)
  const first = timed.find((e) => e.data && e.data[0] >> 4 === 9 && e.data[2])
  if (!first) throw Error('This MIDI file contains no notes.')
  const offset = Math.max(0, preRoll - first.time)
  const tempos = [{ time: 0, bpm: 120 }]
  const notes: Strike[] = [],
    messages: Message[] = [],
    parts = new Map<number, Part>()
  const patches = new Patches()
  for (const { time: t, tempo, track, port, data } of timed) {
    const time = t + offset
    if (tempo) {
      const change = { time: t === 0 ? 0 : time, bpm: 6e7 / tempo }
      if (tempos.at(-1)!.time === change.time) tempos[tempos.length - 1] = change
      else tempos.push(change)
    }
    if (!data) continue
    messages.push({ time, port, bytes: data })
    const [status, d1, d2] = data,
      code = status >> 4
    const channel = port * 16 + (status & 15)
    if (code === 15) patches.exclusive(port, data)
    if (code === 11 && d1 === 0) patches.get(channel).bank = d2
    if (code === 12) patches.change(channel, d1)
    if (code !== 9 || !d2) continue
    const { program, drums } = patches.get(channel)
    const note: Strike = {
      time,
      velocity: d2 / 127,
      pitch: d1,
      channel,
      program,
      machine: instrument(program, d1, drums),
      duration: 0.15,
    }
    if (drums !== (channel % 16 === 9)) note.drums = drums
    notes.push(note)
    let part = parts.get(channel)
    if (!part) {
      const name = names[track] || (drums ? 'Drum kit' : programs[program])
      part = { channel, name, program, count: 0, drums }
      parts.set(channel, part)
    }
    part.count++
  }
  const last = notes.at(-1)!
  const finish = Math.max(last.time + 0.12, timed.at(-1)!.time + offset)
  for (const part of parts.values()) {
    const { channel } = part
    // In a multichannel format-0 file, the sole track name is the song title.
    if (tracks === 1 && parts.size > 1) part.name = part.drums ? 'Drum kit' : programs[part.program]
    for (const cc of [64, 123])
      messages.push({ time: finish, port: channel >> 4, bytes: [176 + (channel % 16), cc, 0] })
  }
  activeNotes(messages, messages.length, (ordinal, time) => {
    const note = notes[ordinal]
    note.duration = Math.max(0.018, time - note.time)
  })
  return {
    kind: 'midi',
    title:
      filename
        .replace(/\.(midi?|kar|rmi)$/i, '')
        .replace(/[_]+/g, ' ')
        .trim() || 'Untitled',
    artist:
      names[0] && tracks > 1 && !/^(conductor|tempo|track|untitled)/i.test(names[0]) ? names[0] : 'MIDI file',
    duration: finish + 1.6,
    notes,
    messages,
    parts: [...parts.values()].sort((a, b) => a.channel - b.channel),
    tempos,
  }
}
