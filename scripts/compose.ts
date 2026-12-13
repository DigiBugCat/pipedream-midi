// npx tsx scripts/compose.ts
// Clockwork Overture — a miniature for seven machines, in D.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ppq = 480
const step = ppq / 4
const lastBar = 42
type Event = { tick: number; data: number[] }
type Part = { channel: number; delay: number; strum: number; events: Event[] }

function bytes(value: number, count: number) {
  return Array.from({ length: count }, (_, i) => (value >>> (8 * (count - i - 1))) & 255)
}

function variable(value: number) {
  const result = [value & 127]
  while ((value >>>= 7)) result.unshift((value & 127) | 128)
  return result
}

function meta(tick: number, type: number, value: string | number[]): Event {
  const data = typeof value === 'string' ? [...Buffer.from(value)] : value
  return { tick, data: [0xff, type, ...variable(data.length), ...data] }
}

function chunk(id: string, data: number[]) {
  return [...Buffer.from(id), ...bytes(data.length, 4), ...data]
}

// The unaccompanied rail steals half a beat. The bells slow to a waltz.
// The coda revisits both meters before the last downbeat.
const meters = [
  [1, 4, 4],
  [13, 7, 8],
  [17, 4, 4],
  [19, 3, 4],
  [23, 4, 4],
  [40, 3, 4],
  [41, 7, 8],
  [42, 4, 4],
]
// Bar numbers start at one. Include the downbeat just past the score
// so every track has the same end tick, even after a long rest.
const downbeats = [0, 0]
for (let bar = 1; bar <= lastBar; bar++) {
  const [, beats, unit] = meters.findLast(([start]) => start <= bar)!
  downbeats.push(downbeats[bar] + (beats * 4 * ppq) / unit)
}
const at = (bar: number, pos = 0) => downbeats[bar] + Math.round(pos * step)

function conductor() {
  const events = [meta(0, 3, 'Clockwork Overture'), meta(0, 0x59, [2, 0])]
  for (const [bar, beats, unit] of meters) {
    events.push(meta(at(bar), 0x58, [beats, Math.log2(unit), 96 / unit, 8]))
  }
  events.push(meta(at(19), 0x59, [2, 1]), meta(at(29), 0x59, [2, 0]))
  for (const [bar, label] of [
    [1, 'Wind the spring'],
    [5, 'Two turns and a leap'],
    [13, 'The missing eighth'],
    [17, 'Six toms'],
    [19, 'After the hour'],
    [23, 'Air in the pipes'],
    [31, 'All wheels turning'],
    [39, 'One last tooth'],
  ] as const)
    events.push(meta(at(bar), 6, label))
  // Quarter-note tempi. Ease into the chorale, wind back up, then
  // broaden the last exchange on the way into the final chord.
  for (const [bar, bpm, pos] of [
    [1, 109],
    [2, 112],
    [3, 116],
    [5, 120],
    [9, 122],
    [13, 126],
    [17, 124],
    [18, 116, 8],
    [18, 103, 12],
    [19, 96],
    [21, 99],
    [22, 104],
    [23, 108],
    [25, 111],
    [27, 115],
    [28, 118],
    [29, 121],
    [30, 124],
    [31, 126],
    [35, 128],
    [39, 120],
    [40, 111],
    [41, 107],
    [41, 98, 6],
    [41, 87, 10],
    [42, 103],
    [42, 91, 8],
  ])
    events.push(meta(at(bar, pos), 0x51, bytes(Math.round(60_000_000 / bpm), 3)))
  return events
}

function part(
  name: string,
  channel: number,
  patch: number,
  volume: number,
  pan: number,
  room: number,
  delay: number,
  strum = 0,
): Part {
  const events = [meta(0, 3, name), { tick: 0, data: [0xc0 + channel, patch] }]
  for (const [cc, value] of [
    [7, volume],
    [10, pan],
    [91, room],
    [93, 0],
  ]) {
    events.push({ tick: 0, data: [0xb0 + channel, cc, value] })
  }
  return { channel, delay, strum, events }
}

// Shape a sustained phrase with the expression pedal. Send each intermediate
// CC11 value once, even when the notes under the swell change.
type PedalPoint = [bar: number, pos: number, level: number]
function expression({ channel, events }: Part, [bar, pos, level]: PedalPoint, ...points: PedalPoint[]) {
  const send = (tick: number, value: number) => events.push({ tick, data: [0xb0 + channel, 11, value] })
  let tick = at(bar, pos)
  send(tick, level)
  for (const [bar, pos, target] of points) {
    const end = at(bar, pos)
    const steps = Math.abs(target - level)
    const direction = Math.sign(target - level)
    for (let i = 1; i <= steps; i++) {
      send(tick + Math.round(((end - tick) * i) / steps), level + direction * i)
    }
    tick = end
    level = target
  }
}

const drums: Record<string, number> = {
  kick: 36,
  rim: 37,
  snare: 38,
  floor: 41,
  low: 43,
  mid: 45,
  high: 47,
  rack: 48,
  top: 50,
  hat: 42,
  foot: 44,
  open: 46,
  crash: 49,
  ride: 51,
  splash: 55,
  cow: 56,
  tick: 76,
  tock: 77,
}

const naturals: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

function pitch(name: string) {
  const match = /^([A-G])([#b]?)(\d)$/.exec(name)
  if (!match) throw Error(`Unknown pitch: ${name}`)
  const [, letter, accidental, octave] = match
  const alter = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0
  return (Number(octave) + 1) * 12 + naturals[letter] + alter
}

// Each line is a measure. Each entry is "start pitch length velocity",
// in sixteenths measured from zero. Drums may omit length. A + joins a
// chord, in picking order for the guitar and together for the pipes.
function play({ channel, events, delay, strum }: Part, firstBar: number, ...lines: string[]) {
  lines.forEach((line, i) => {
    const bar = firstBar + i
    if (!line) return
    // Swing the inner sixteenths of the common-time groove. Keep the 7/8
    // groups, waltz and triplets straight, and lay the backbeat just behind.
    const groove = at(bar + 1) - at(bar) === 4 * ppq
    const pulse = (pos: number) => at(bar, pos) + (groove && pos % 2 === 1 ? 16 : 0)
    for (const note of line.split(',')) {
      const [start, tones, a, b] = note.trim().split(/\s+/)
      const pos = Number(start)
      const shortHit = channel === 9 && b === undefined
      const length = shortHit ? 0.8 : Number(a)
      const finish = pulse(pos + length) - 7
      const backbeat = tones === 'snare' || tones === 'rim' ? 8 : 0
      const chord = tones.split('+')
      for (const [j, name] of chord.entries()) {
        const key = channel === 9 ? drums[name] : pitch(name)
        const tick = pulse(pos) + delay + backbeat + j * strum
        const velocity = Number(shortHit ? a : b) - (strum ? 6 * (chord.length - 1 - j) : 0)
        if (!(
          key >= 0 &&
          key <= 127 &&
          velocity > 0 &&
          velocity <= 127 &&
          pos >= 0 &&
          tick < finish &&
          finish <= at(bar + 1)
        ))
          throw Error(`Bad note in bar ${bar}: ${note}`)
        events.push({ tick, data: [0x90 + channel, key, velocity] })
        events.push({ tick: finish, data: [0x80 + channel, key, 64] })
      }
    }
  })
}

function score() {
  // GM programs are zero-based. The mallet tune stays near the middle,
  // between the dry nylon strums on the left and the short, high rail on the right.
  const bass = part('Bass strings', 0, 32, 101, 64, 10, 0)
  const pluck = part('Nylon strings', 1, 24, 116, 36, 22, 4, 16)
  const marimba = part('Gold vibraphone', 2, 11, 109, 59, 35, 2)
  const bells = part('Tubular bells', 3, 14, 99, 46, 58, 0)
  const rail = part('Rail xylophone', 4, 13, 109, 91, 20, 3)
  const organ = part('Pipe organ', 5, 19, 96, 82, 46, 0)
  const kit = part('Drum kit', 9, 0, 107, 65, 19, 0)

  // I. The two string banks each get a bar to themselves. The bass
  // rhythm (3 + 3 + 4 + 2 + 3 + 1) returns with its short C# grace note
  // in the reprise. The guitar leaves the open D ringing under its octave.
  play(
    bass,
    1,
    '0 D2 2.75 110, 3 A2 0.75 62, 5.5 C#3 0.5 54, 6 D3 3.5 104, 10 C#3 1.25 75, 12 B2 2.75 93, 15 A2 1 65',
  )
  play(
    pluck,
    2,
    '0 F#3 5 94, 3 A3 2.75 75, 6 D3 6 72, 6.25 D4 4.25 112, 10 E4 1.5 75, 12 F#4 4 106, 14 A4 2 97',
  )
  play(marimba, 3, '0 B4 4 109, 3 B3 0.75 51, 6 A4 1.5 78, 8 F#4 2 96, 10 D4 1.25 67, 12 B3 2 81, 14 A3 1 58')
  play(bass, 3, '12 G2 3.5 81', '0 A1 5 96, 7 E2 1 64, 10 A2 2.5 85')
  play(bells, 4, '0 E4 7 81, 6 A4 4 66')
  play(rail, 4, '7 C#5 1 75, 8 E5 1.5 96, 10 A5 2 104')
  play(kit, 4, '3 tick 61, 6 tock 82, 10 rim 76, 11 high 72, 12 floor 97')
  const pickup = '13 A3 0.75 55, 14 D4 1 77, 15 E4 1 91'
  play(marimba, 4, pickup)

  // II. The same question at two dynamic levels. At the end of the
  // second answer the others step out for a fingerpicked turnaround.
  const question = '0 F#4 2.75 104, 3 A4 1.25 76, 6 B4 4 111, 10 A4 1.5 71, 12 E5 3 115, 15 D5 1 82'
  play(
    marimba,
    5,
    question,
    '0 C#5 5 101, 6 A4 2.5 81, 10 E4 1.5 64',
    '0 F#4 2 85, 3 A4 1 61, 6 B4 3 95, 10 D5 2 89, 12 C#5 2 78, 15 A4 1 56',
    '0 B4 4 85, 6 G4 1.5 67',
    '0 E4 3 107, 3 G4 1 73, 6 A4 4 112, 10 G4 1.5 79, 12 D5 3 118, 15 C#5 1 81',
    '0 A#4 4 103, 5 F#4 1 66, 6 C#4 2 80, 9 E4 1 63, 10 F#4 2.5 96',
    '0 B4 3 111, 3 F#4 1 74, 6 D4 2 95, 10 E4 1.25 76, 12 G4 2 106, 15 A4 1 86',
    '0 D5 4 114, 6 C#5 2 103, 10 A4 1 91',
  )
  play(
    bass,
    5,
    '0 D2 5.5 102, 6 A2 1 70, 9 D2 3.75 92, 14 E2 1.5 69',
    '0 C#2 5 91, 7 E2 0.75 58, 8 A2 3 81, 14 C#2 1.5 69',
    '0 B1 6.5 87, 9 F#2 0.75 61, 11 A2 2 73, 14 F#2 1.5 56',
    '0 G2 5 84, 6 D3 1.5 69',
    '0 E2 4.5 105, 6 B1 1.5 75, 9 E2 3.5 98, 14 G2 1 72, 15 E#2 1 63',
    '0 F#2 5 98, 6 C#3 1 72, 8 E2 2.5 84, 12 F#2 1.5 97, 14 A#2 2 83',
    '0 B1 5 105, 6 F#2 1.5 73, 8 G2 5 101, 14 G#2 2 74',
    '0 A2 3 104, 3 E2 1 65, 6 A1 2.75 108, 10 A2 1.5 93',
  )
  play(
    pluck,
    5,
    '3 D3+A3 1 78, 8 F#3+B3 1.25 89, 14 E4+A3 0.75 65',
    '2 E3+A3 1.25 74, 8 E3+C#4 2 67',
    '2 F#3+D4 1.5 72, 8 A3+D4 1 64, 13 F#3 2 69',
    '2 B3+D4 3 66, 8 A3 3.5 68, 10 B3 3 82, 12 D4 3 94, 13 F#4 2 79, 15 A4 1 108',
    '3 G3+D4 1 85, 8 B3+D4 1.5 95, 13 E4+G3 1 78',
    '2 A#3+E4 2 84, 7 F#3+C#4 1 69, 12 G4 1.5 98, 14 F#4 2 108',
    '2 D3+A3 2 79, 7 D4 1 62, 9 G3+B3 2 91, 14 D4+B3 1 78',
    '2 G3+D4 1 80, 6 A3+E4 1.5 94, 10 G3+C#4 1 99',
  )
  expression(pluck, [5, 0, 119], [7, 8, 109], [8, 12, 127], [9, 0, 117], [12, 10, 124])
  expression(organ, [6, 0, 93], [6, 5, 107], [6, 8, 85])
  expression(organ, [10, 0, 98], [10, 6, 112], [12, 0, 108], [12, 9, 122])
  play(organ, 6, '0 E3+A3 7 66')
  play(organ, 10, '0 A#3+E4 8 71')
  play(organ, 12, '0 G3+D4 6 82, 6 G3+C#4 5 73')
  play(rail, 6, '12 E5 1 88, 13 F#5 0.75 68, 14 A5 1.5 107')
  play(rail, 12, '7 E5 0.75 84, 8 C#5 1 98, 9 A4 1 82, 10 G4 1 109')
  play(bells, 5, '0 D4 7 77')
  play(bells, 9, '0 E4 7 91')
  play(bells, 11, '8 G4 6 80')
  // The rim marks two and four. Thin the groove to a foot tap in bar
  // eight, then open the hats and bring the snare in for the cadence.
  play(
    kit,
    5,
    '0 kick 101, 2 hat 85, 4 rim 91, 6 kick 72, 7 hat 55, 10 hat 96, 11 kick 79, 12 rim 99, 14 hat 77',
    '0 kick 88, 2 hat 79, 4 rim 86, 6 hat 60, 7 snare 41, 8 kick 79, 10 open 1.5 69, 11.5 foot 98, 12 rim 89',
    '0 kick 84, 2 hat 75, 4 rim 71, 7 hat 58, 10 hat 82, 11 kick 62, 12 rim 80, 14 foot 85',
    '0 kick 83, 4 foot 93, 6 rim 73',
    '0 kick 106, 0 splash 73, 2 hat 100, 4 rim 96, 6 kick 80, 7 snare 46, 9 kick 88, 10 hat 97, 12 rim 103, 14 hat 81, 15 hat 50',
    '0 kick 96, 2 hat 93, 4 rim 90, 6 hat 72, 8 kick 91, 10 open 1.5 83, 11.5 foot 107, 12 rim 101, 15 snare 49',
    '0 kick 102, 2 open 2 77, 4 foot 102, 4 snare 94, 6 kick 73, 7 snare 44, 8 kick 97, 10 hat 90, 12 snare 101, 14 hat 103',
    '0 kick 98, 0 splash 74, 4 snare 99, 5 snare 48, 6 kick 95, 7 rack 75, 8 high 98, 9 mid 81, 10 floor 112',
  )

  // III. Seven eighths, grouped 3 + 2 + 2. The rail tosses the last
  // group up an octave. The bass and blocks mark the accents underneath.
  play(
    rail,
    13,
    '0 D4 1.5 114, 2 E4 1 75, 4 F#4 1 88, 6 A4 2.5 118, 10 B5 1 115, 11 A5 0.75 77, 12 F#5 1.5 99',
    '0 D5 1.5 113, 2 F#4 1 71, 4 A4 1 86, 6 B4 2 119, 9 A4 0.75 63, 10 F#4 1.5 102, 12 D4 1 78',
    '0 B3 1 92, 1 D4 0.75 64, 2 G4 2 103, 4 F#4 1 71, 6 E4 2 105, 8 D4 1 77, 10 B3 1 96, 12 A3 1 69',
    '0 G3 1 87, 2 A3 1 65, 4 C#4 1 90, 6 E4 1 109, 7 G4 0.75 78, 8 A4 1 99, 10 C#5 1.5 109, 12 E5 1 120',
  )
  play(
    bass,
    14,
    '0 B1 5 89, 6 F#2 1.5 79, 10 B2 1.5 89',
    '0 G2 3 96, 5 D3 0.75 62, 6 G2 3 85, 10 D2 2.5 90',
    '0 A1 5.5 106, 6 E2 1.25 82, 9 G2 1 65, 10 A2 2.75 102',
  )
  play(pluck, 15, '3 B3+D4 1 74, 8 G3+B3 1 67', '3 G3+C#4 1 80, 8 E3+A3 1 94')
  play(
    kit,
    14,
    '0 kick 81, 0 cow 96, 6 tick 73, 10 tock 86',
    '0 kick 94, 4 foot 89, 6 rim 97, 9 snare 43, 10 kick 90, 12 hat 83',
    '0 kick 99, 2 hat 89, 4 hat 63, 6 snare 98, 8 kick 84, 10 snare 104, 12 open 2 92',
  )

  // After six descending toms, the rotating stand answers alone with
  // cowbell, two blocks, closed hat, open hat and a pedal choke.
  // The toms climb back up in triplets, then the whole room stops.
  play(
    kit,
    17,
    '0 kick 110, 0 crash 82, 0 foot 101, 1 top 119, 2 rack 82, 3 high 91, 4 mid 109, 6 low 85, 8 floor 116, 10 cow 112, 13 tick 83, 15 tock 98',
    '0 hat 114, 2 open 1.5 97, 3.5 foot 118, 4 floor 93, 5.33 mid 82, 6.67 rack 112, 7.5 snare 0.4 48, 8 snare 108, 10 kick 103, 10 splash 77',
  )

  // IV. A clock chimes in B minor. A quiet second stroke dies away
  // before the organ's moving inner voice, then the swell box opens.
  play(bells, 19, '0 B3 7 91, 6 F#4 4 78, 10 E4 2 56', '0 D4 6 82, 6 B3 4.5 61')
  expression(
    organ,
    [21, 0, 83],
    [21, 6, 108],
    [21, 11, 93],
    [22, 0, 97],
    [22, 7, 121],
    [22, 11, 103],
    [23, 0, 101],
    [23, 11, 123],
    [24, 8, 104],
    [24, 15, 95],
    [25, 0, 99],
    [25, 12, 117],
    [26, 4, 127],
    [26, 14, 97],
    [27, 0, 109],
    [27, 5, 116],
    [27, 14, 101],
    [28, 2, 113],
    [28, 12, 119],
    [29, 0, 113],
    [29, 12, 125],
    [30, 10, 117],
  )
  play(
    organ,
    21,
    '0 G3+D4 6 70, 0 B3 3 81, 3 A3 3 68, 6 G3+B3+E4 4 78, 10 D4 2 64',
    '0 F#3+A#3 11 72, 0 C#4 4 76, 4 E4 2 81, 6 F#4 3 93, 9 G4 1 66, 10 F#4 2 79',
    '0 B3 6 89, 6 D4 2 78, 8 F#4 8 98',
    '0 E4 4 88, 4 C#4 2 75, 6 A3 5 85, 12 C#4 3 72',
    '0 D4 6 87, 6 E4 2 73, 8 F#4 4 92, 12 G4 4 89',
    '0 A4 8 103, 8 F#4 4 91, 12 D4 2.5 72',
    '0 G4 6 95, 6 F#4 2 76, 8 E4 6 86, 14 C#4 2 68',
    '0 F#4 4 92, 4 B3 2 77, 6 C#4 2 81, 8 D4 7 96',
    '0 B3 3 91, 3 D4 2 72, 6 E4 4 97, 10 D4 2 74, 12 A4 3 104, 15 G#4 1 77',
    '0 A3+E4 4 87, 6 G3+D4 4 96, 10 G3+C#4 1.5 98',
  )
  // Long descending roots. Let the guitar's thumb hold its low string
  // while the upper notes answer the organ at the ends of the phrases.
  play(
    bass,
    23,
    '0 B1 9 78, 12 F#2 2.5 59',
    '0 A1 8 74, 10 E2 2 61, 14 F#2 2 67',
    '0 G2 6 84, 8 D2 4 62, 14 G2 1.5 66',
    '0 F#2 7 91, 9 A2 2.5 69, 12 F#2 2.5 77',
    '0 E2 5 91, 6 B1 1 71, 9 E2 3.5 86, 14 C#2 1.5 64',
    '0 D2 5 97, 6 F#2 1 67, 8 B1 4 91, 12 A1 2.5 78',
    '0 G2 4 101, 6 B2 1.5 74, 8 E2 4.5 99, 14 G#2 2 79',
    '0 A2 4 101, 6 E2 2 83, 10 A1 1.5 108',
  )
  play(
    pluck,
    23,
    '2 F#3 7 65, 4 A4 2.5 98, 7 F#4 1 71, 10 D4 4 88, 14 C#4 2 64',
    '0 C#4 4 73, 3 A3 5 60, 7 E4 3 77, 10 F#4 4 84, 12 A4 3 109',
    '0 B3 4 71, 2 D4 4 66, 4 B4 3.5 110, 8 A4 2 82, 12 D4 3 77',
    '2 D4 4 85, 5 F#4 1.5 66, 7 E4 1 79, 8 D4 4 96, 12 A3 3 65, 14 F#4 2 84',
    '2 G3+B3 2.5 76, 7 D4 1 64, 8 B4 3 109, 11 A4 1 69, 12 G4 3 99',
    '0 D4 3 86, 3 F#4 1 72, 6 A4 2 93, 9 B4 2 110, 12 F#4 2 82, 14 D4 1 73',
    '2 G3+D4 1 80, 8 G3+B3 1.5 90, 14 B3+E4 1 87',
    '2 E3+A3 1 89, 7 E3+A3 1 78, 9 E4 1 77',
  )
  expression(pluck, [23, 0, 108], [24, 12, 119], [26, 0, 106], [27, 12, 116], [30, 10, 125])
  // Low alternating mallets grow into the first half of a run that
  // continues on the rail. All the other parts cut off before the pickup.
  play(
    marimba,
    25,
    '0 G3 3 63, 3 D4 1 47, 6 B3 2 57, 10 G3 2 53',
    '0 F#3 3 69, 4 A3 1 54, 6 D4 2 71, 10 A3 1.5 56',
    '0 E3 3 78, 3 G3 1 58, 6 B3 2.5 87, 11 G3 1 64',
    '8 D3 1.5 69, 10 F#3 1.5 73, 12 B3 2.5 86',
    '0 G3 1.5 81, 2 B3 1.5 73, 4 D4 1.5 89, 6 G4 2 102',
    pickup,
  )
  play(bells, 25, '0 D4 8 63')
  play(bells, 29, '0 G4 5 79', '0 A4 6 86')
  play(
    rail,
    27,
    '10 E5 1 84, 14 F#5 1 69',
    '2 A5 1 97, 6 F#5 1 81',
    '8 B4 1.5 96, 10 D5 1.5 104, 12 G5 1.5 116, 14 E5 1 88',
    '0 A5 2 109, 4 E5 1 86, 6 G5 1.5 112, 10 C#5 1 102',
  )
  play(
    kit,
    25,
    '4 tick 60, 12 tock 69',
    '2 foot 80, 4 rim 71, 10 foot 72, 12 rim 82',
    '0 kick 84, 2 hat 79, 4 rim 82, 7 snare 39, 9 kick 75, 10 hat 88, 12 rim 90, 14 foot 94',
    '0 kick 89, 2 hat 86, 4 rim 91, 6 hat 60, 8 kick 88, 10 open 1.5 81, 11.5 foot 96, 12 rim 94, 15 snare 52',
    '0 kick 101, 2 hat 87, 4 snare 92, 6 kick 75, 7 hat 59, 8 kick 92, 10 hat 98, 12 snare 99, 14 hat 84, 15 snare 56',
    '0 kick 104, 0 splash 76, 4 snare 97, 6 kick 90, 7 high 79, 8 mid 94, 9 low 86, 10 floor 111',
  )

  // V. The first tune returns against a slower line moving the other way.
  // Exchange the upright for fingered electric bass during the break, then
  // switch back in the last rest. Both patches use the same string bank.
  bass.events.push(
    { tick: at(30, 12), data: [0xc0 + bass.channel, 33] },
    { tick: at(38, 15), data: [0xc0 + bass.channel, 32] },
  )
  expression(bass, [30, 12, 113], [32, 12, 110], [34, 6, 114], [37, 8, 120], [38, 15, 127])
  play(
    bass,
    31,
    '0 D2 3 108, 3 A2 0.75 65, 5.5 C#3 0.5 55, 6 D3 3 104, 10 C#3 1.5 78, 12 B2 2.5 96, 15 A2 1 69',
    '0 C#2 5 93, 6 E2 1 66, 8 A2 3 86, 14 C#2 1 62',
    '0 B1 4 101, 5 F#2 1 68, 6 B2 2 95, 9 D3 1 82, 11 A2 1 65, 12 F#2 2 91, 15 A2 1 71',
    '0 G2 3 108, 6 D2 1.5 94, 14 F#2 1.5 80',
    '0 E2 3 103, 3 B2 1 70, 6 E3 3 109, 10 D3 1 85, 12 B2 2 97, 15 G2 1 76',
    '0 F#2 4.5 103, 6 C#3 1 77, 8 F#2 2 91, 11 E2 1 66, 12 C#2 1.5 92, 14 A#1 2 77',
    '0 B1 4 108, 5 B2 1 78, 6 F#2 1 69, 8 G2 4 106, 12 B2 1.5 87, 14 G#2 2 81',
    '0 A2 3 107, 3 E2 1 73, 6 A1 2.75 108, 10 A2 1.5 99, 12 C#3 1 82, 13 E3 1 94',
  )
  play(
    marimba,
    31,
    question,
    '0 C#5 4 106, 6 A4 1.5 85, 8 E4 1.5 69',
    '0 F#4 2.5 101, 3 A4 1 73, 6 B4 3 112, 10 D5 1.5 97, 12 C#5 2 105, 14 A4 1 76, 15 F#4 1 90',
    '0 B4 3 112, 6 G4 1.5 99, 12 D4 1 66, 13 F#4 1 75, 14 G4 1 87, 15 B4 1 96',
    '0 E4 2.5 106, 3 G4 1 75, 6 A4 3.5 114, 10 G4 1 79, 12 D5 3 117, 15 E5 1 95',
    // An octave roll on F# at the crest of the phrase.
    '0 F#5 1 120, 1 F#4 0.75 73, 2 F#5 0.75 103, 3 F#4 0.75 61, 4 E5 2 96, 6 C#5 3.5 112, 10 A#4 3 98, 14 F#4 1 77',
    '0 B4 3 113, 3 F#4 1 73, 6 D4 2 94, 10 E4 1.5 78, 12 G4 2 108, 15 A4 1 86',
    '0 D5 4.5 116, 6 C#5 2 105, 10 A4 1.5 99',
  )
  expression(organ, [31, 0, 109], [32, 8, 96], [33, 12, 113], [34, 6, 104])
  expression(organ, [35, 0, 106], [36, 11, 118], [37, 6, 109], [38, 10, 121])
  play(
    organ,
    31,
    '0 D4 6 83, 6 A3 6 78, 12 F#3 4 71',
    '0 E3 4 73, 4 A3 4 79, 8 C#4 6 87',
    '0 D4 6 85, 6 B3 5 77, 12 F#3 4 81',
    '0 G3+D4 3 82, 6 B3+D4 1.5 79',
    '0 B3 6 89, 6 G3 5 82, 12 E3 4 85',
    '0 F#3 6 79, 6 A#3 4 89, 10 C#4 4 94, 14 E4 2 82',
    '0 D4 6 89, 6 F#4 2 79, 8 B3+D4 6 87',
    '0 A3+D4 5 90, 6 G3+C#4 3 95, 10 E3+A3 1.5 93',
  )
  play(
    pluck,
    31,
    '2 F#3+A3 1.25 91, 7 A3 1 67, 8 B3+D4 1.5 99, 14 F#4+D4 1 82',
    '2 E3+A3 1.25 77, 6 E3+C#4 1.5 84',
    '2 F#3 1.5 87, 4 A3 1 71, 8 D4 2 98, 11 A3 1 67, 14 C#4+F#3 1.25 93',
    '0 B3 2 77, 6 G3+D4 1 81, 9 G3 2 69, 11 B3 2 89, 13 D4 2 98, 15 G4 1 109',
    '2 G3 1 92, 4 B3 1 74, 7 G3 1 63, 8 D4 2 103, 11 B3 1 72, 14 E4 1 95',
    '2 A#3+E4 1 87, 8 F#3+C#4 1 97, 13 E4+A#3 1 79',
    '2 D3+A3 1.25 93, 7 A3 1 72, 8 D3+B3 2 98, 14 B3+D4 1 82',
    '2 E3+D4 1.25 86, 6 A3+E4 1.5 99, 10 E3+A3 1.5 95',
  )
  expression(pluck, [31, 0, 119], [32, 8, 108], [34, 15, 125], [35, 2, 117], [38, 10, 122])
  play(rail, 32, '9 A4 0.75 77, 10 C#5 1 94, 12 E5 1 105, 13 F#5 0.75 75, 14 A5 1 114')
  play(rail, 33, '13 C#5 1 81, 14 F#5 1 98', '0 G5 1 113, 6 D5 1 96')
  play(
    rail,
    36,
    '6 F#4 1 91, 8 A#4 1 82, 12 C#5 1 109, 14 E5 1 96',
    '2 D5 1 95, 5 C#5 0.75 74, 8 B4 1 99, 11 G4 0.75 78, 14 E4 1 91',
    '8 E5 1 99, 10 G5 1 108, 12 A5 1 98, 13 C#6 1 115',
  )
  play(bells, 31, '0 D4 7 89')
  play(bells, 33, '12 F#4 4 76', '0 G4 4 87')
  play(bells, 35, '0 E4 7 86', '0 F#4 7 91', '8 G4 5 80', '0 A4 7 96')
  play(
    kit,
    31,
    '0 kick 100, 0 crash 82, 2 hat 104, 4 snare 99, 6 kick 86, 7 hat 68, 10 open 2 89, 11 kick 82, 12 snare 104, 12 foot 106, 15 snare 45',
    '0 kick 91, 2 ride 103, 4 snare 92, 6 ride 83, 7 snare 41, 8 kick 86, 10 ride 108, 12 snare 94, 14 ride 81',
    '0 kick 103, 2 hat 99, 4 snare 101, 5 snare 44, 6 kick 84, 8 hat 73, 9 kick 83, 10 open 2 86, 12 foot 109, 12 snare 103, 14 tick 85, 15 tock 96',
    '0 kick 103, 0 splash 82, 4 foot 91, 6 kick 98, 6 snare 105, 12 top 116, 13 rack 82, 14 high 94, 15 mid 106',
    '0 kick 107, 0 crash 84, 2 ride 108, 4 snare 103, 6 kick 89, 7 snare 44, 8 ride 88, 10 ride 114, 11 kick 87, 12 snare 106, 14 ride 91',
    '0 kick 108, 2 ride 113, 4 snare 99, 6 ride 90, 7 snare 54, 8 kick 89, 10 ride 104, 11 kick 79, 12 snare 103, 14 open 2 87',
    '0 kick 110, 0 foot 111, 2 hat 104, 4 snare 105, 5 snare 48, 6 kick 78, 7 hat 63, 8 kick 104, 10 open 2 91, 12 snare 108, 12 foot 114, 14 hat 95, 15 snare 49',
    '0 kick 106, 0 crash 86, 4 snare 106, 5 snare 47, 6 kick 92, 8 snare 95, 9 rack 72, 10 high 105, 11 mid 80, 12 low 99, 13 floor 117',
  )

  // VI. A borrowed minor iv, then one rising arpeggio shared between
  // the players. Leave space after the tutti for three tiny clicks.
  play(marimba, 39, '0 D5 5 113, 6 A4 1.5 85, 8 F#4 2.5 93, 12 E4 1 68, 14 D4 1.5 59')
  play(bass, 39, '0 D2 7 105, 8 A2 2.5 74, 12 D3 2 62', '0 G2 7 83, 8 D2 2 61', '0 A1 6 76')
  play(pluck, 39, '2 F#3+A3 3 87, 10 D3+A3 1.5 63', '0 G3 6 79, 3 Bb3 5 93, 6 D4 5 104, 10 E4 2 71')
  expression(pluck, [39, 0, 117], [39, 12, 106], [40, 6, 127], [41, 0, 115])
  expression(organ, [39, 0, 112], [39, 12, 91], [40, 5, 105], [40, 11, 82])
  play(organ, 39, '0 A3+D4 7 85, 8 F#3+A3 6 73', '0 Bb3+D4 6 77, 6 G3+Bb3 5 70')
  play(kit, 39, '0 kick 101, 0 splash 76, 4 rim 77, 10 foot 81', '4 tick 58, 8 tock 65')
  play(pluck, 41, '2 E3 3 71')
  expression(organ, [41, 4, 94], [41, 7, 105], [42, 0, 114], [42, 6, 90])
  play(organ, 41, '4 G3 3 74')
  play(marimba, 41, '6 A3 3 82')
  play(rail, 41, '8 C#4 1.5 94')
  play(bells, 41, '10 E4 2 87')
  play(bass, 42, '0 D2 7 107')
  play(organ, 42, '0 D3+A3 6 86')
  play(marimba, 42, '0 F#4 5 110')
  play(pluck, 42, '0 A3+D4 5 95, 8 A3 1 76')
  play(kit, 42, '0 kick 102, 0 crash 81')
  play(rail, 42, '10 B3 1 68')
  play(bells, 42, '12 D4 2 62')

  return [
    conductor(),
    bass.events,
    pluck.events,
    marimba.events,
    bells.events,
    rail.events,
    organ.events,
    kit.events,
  ]
}

export function compose() {
  const tracks = score()
  const file = chunk('MThd', [0, 1, ...bytes(tracks.length, 2), ...bytes(ppq, 2)])
  for (const track of tracks) {
    const contents: number[] = []
    let last = 0
    for (const { tick, data } of track.sort((a, b) => a.tick - b.tick)) {
      contents.push(...variable(tick - last), ...data)
      last = tick
    }
    contents.push(...variable(at(lastBar + 1) - last), 0xff, 0x2f, 0)
    file.push(...chunk('MTrk', contents))
  }
  return Buffer.from(file)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('../public/Clockwork-Overture.mid', import.meta.url), compose())
}
