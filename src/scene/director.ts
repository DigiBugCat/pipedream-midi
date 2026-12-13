import { usesFilmEdit } from '../music/film'
import { Vector3 } from 'three'
import { clamp, machineIds, type Machine, type Score } from '../music/score'

export type CameraName = 'auto' | 'overview' | Machine
export type Shot = { eye: Vector3; target: Vector3; fov: number }

type Subject = Exclude<CameraName, 'auto'>
type View = [x: number, y: number, z: number, aimX: number, aimY: number, aimZ: number, fov: number]
type Key = [seconds: number, ...View]
type Take = { keys: Key[]; gate?: number }

// Each row is a camera mark in stage coordinates, in seconds from the start of the audio.
// Each take starts with a hard cut. The last mark holds until the next cut.
// The 16:9 framing follows the supplied film. Leave the long pauses in the opening intact.
const original: Take[] = [
  // Look down the pink courses, then slide along the top rail to the little gold machine.
  {
    keys: [
      [0, -6.78, 6.24, 9.91, -6.55, 3.07, 1.23, 37.2],
      [25.38, -6.78, 6.24, 9.91, -6.55, 3.07, 1.23, 37.2],
      [29.35, -4.92, 6.45, 7.49, -4.58, 2.95, -2.23, 32.6],
      [33.12, -3.16, 6.71, 5.02, -2.68, 2.81, -5.45, 28.5],
    ],
  },
  // Reveal the drum kit beyond the launchers.
  {
    keys: [
      [37.738, -10.59, 7.13, 4.69, -4.23, 3.17, -2.38, 40.8],
      [38.29, -10.59, 7.13, 4.69, -4.23, 3.17, -2.38, 40.8],
      [41.98, -10.59, 7.73, 5.9, -1.68, 2.67, -1.63, 51.8],
    ],
  },
  // Keep the launch horn at frame right until the rotating stand takes over.
  // Open the lens as the camera passes behind the cymbals.
  {
    gate: 1.71,
    keys: [
      [42.442, 2.07, 5.21, 6.74, 5.72, 2.34, -4.78, 35.52],
      [44.22, 2.07, 5.21, 6.74, 5.72, 2.34, -4.78, 35.52],
      [48.1, 1.39, 5.85, 4.82, 5.21, 2.2, -4.72, 39.45],
      [50.52, 0.76, 6.12, 3.37, 4.86, 2.09, -4.54, 42.0],
      [52.24, 0.16, 5.86, 0.53, 4.35, 2.05, -4.12, 46.3],
      [54.1, -0.52, 5.22, -1.22, 4.09, 2.08, -3.76, 47.02],
    ],
  },
  // Reverse angle. Crane up as the folded marimba comes into the light.
  {
    gate: 1.76,
    keys: [
      [54.755, 10.59, 4.81, 5.05, 2.94, 2.5, -2.76, 45.4],
      [58.83, 10.57, 5.57, 2.85, 2.37, 2.41, -3.06, 47.8],
      [61.83, 10.55, 6.58, -0.11, 1.57, 1.99, -3.14, 51.7],
      [66.42, 10.54, 7.49, -1.58, 1.25, 1.21, -3.27, 57.3],
    ],
  },
  // Hold the near returns through the opening run, then tilt up as the
  // camera descends to catch the high arcs above the far side of the ring.
  {
    gate: 1.62,
    keys: [
      [67.434, 10.5, 8.36, -2.41, -0.04, 2.16, 0.5, 40.4],
      [70.62, 10.5, 8.36, -2.41, -0.04, 2.16, 0.5, 40.4],
      [74.8, 10.06, 8.51, 0.76, 0.24, 2.13, -0.12, 43.7],
      [79.28, 9.68, 8.61, 3.38, 0.52, 1.98, -0.31, 46.2],
      [82.34, 8.7, 8.18, 4.76, 0.35, 1.95, 0.35, 48.6],
      [85.08, 6.21, 7.82, 7.13, -0.06, 2.13, 1.25, 52.3],
      [87.35, 3.31, 6.88, 8.21, -0.28, 2.69, 1.73, 46.8],
      [89.58, 0.38, 6.09, 8.47, -0.12, 2.985, 1.69, 45.5],
      [92.77, -1.75, 5.64, 9.26, 0.18, 2.98, 1.61, 42.2],
    ],
  },
  // A pair of short percussion answers interrupt the second marimba solo.
  {
    keys: [
      [93.193, 8.1, 7.91, 3.73, 0.56, 2.1, -0.14, 50.8],
      [96.263, 7.34, 7.6, 4.08, 0.52, 2.29, -0.15, 51.2],
    ],
  },
  { gate: 1.71, keys: [[96.263, 5.76, 5.01, -0.09, 3.29, 2.12, -3.31, 46.1]] },
  {
    gate: 16 / 9,
    keys: [
      [97.631, 4.13, 6.53, 7.52, -0.12, 2.93, 1.99, 47.3],
      [100.34, 2.21, 6.37, 7.91, -0.55, 2.87, 1.81, 49.1],
      [102.703, 0.03, 5.81, 8.71, -0.37, 2.804, 1.68, 46.45],
    ],
  },
  { gate: 1.7, keys: [[102.703, 3.03, 4.19, 2.92, 3.86, 2.62, -4.87, 42.9]] },
  {
    gate: 1.73,
    keys: [
      [104.104, -1.65, 5.59, 9.17, -0.25, 2.84, 1.61, 43.2],
      [107.44, -0.64, 5.28, 9.66, 0.13, 2.84, 1.56, 43.3],
      [110.51, 0.86, 5.29, 10.88, 0.27, 2.88, 1.54, 42.9],
      [113.48, 1.48, 5.04, 11.46, 0.49, 3.1, 1.54, 43.8],
    ],
  },
  // Pull back for the hoist. Drift left until the chimes give way to the rail.
  {
    keys: [
      [113.48, 1.43, 8.19, 11.51, 0.44, 3.99, -0.72, 52.7],
      [116.52, 1.03, 7.36, 10.56, 0.12, 4.3, -1.38, 43.1],
      [119.94, -0.71, 6.13, 9.72, -0.18, 4.84, -2.37, 33.1],
      [124.13, -2.3, 5.82, 8.94, -0.43, 5.1, -2.72, 29.4],
      [129.73, -3.97, 5.71, 8.19, -0.33, 5.1, -2.72, 29.4],
      [133.8, -4.31, 5.76, 8.14, 0.23, 4.26, -2.26, 34.6],
    ],
  },
  // Follow the carriers, rising over the kit and banking across its long axis.
  {
    keys: [
      [134.301, 1.71, 6.92, 4.65, 5.08, 3.77, -4.93, 35.8],
      [139.42, 1.71, 6.92, 4.65, 5.08, 3.77, -4.93, 35.8],
      [142.47, 2.64, 8.31, 3.38, 5.04, 3.97, -5.03, 38.3],
      [146.25, 5.14, 10.16, 1.19, 5.1, 4.21, -5.06, 42.1],
      [150.41, 7.66, 11.43, -0.52, 5.15, 4.48, -4.89, 45.6],
      [154.78, 8.79, 11.98, -1.98, 5.06, 4.52, -4.81, 48.9],
    ],
  },
  // Ride up the right return, skim above the rail, swing around the fountain,
  // then drop past the pink rack and settle facing the drums.
  {
    gate: 1.66,
    keys: [
      [154.788, 10.66, 2.57, -5.1, 8.5, 2.64, -4.92, 61],
      [155.32, 10.66, 3.16, -5.1, 8.44, 3.3, -4.91, 61],
      [155.87, 10.65, 4, -5.1, 8.23, 4.49, -4.89, 59],
      [156.29, 10.54, 4.75, -5.08, 7.86, 5.14, -4.88, 55.4],
      [156.79, 10.05, 5.51, -5.03, 6.9, 5.48, -4.82, 50],
      [157.31, 9.13, 6.11, -4.97, 5.02, 5.39, -4.59, 46.2],
      [157.94, 7.79, 6.74, -4.83, 2.81, 5.07, -3.93, 44.3],
      [158.49, 6.79, 7.23, -4.59, 1.07, 4.63, -2.73, 46.7],
      [158.93, 6.07, 7.53, -4.29, -0.27, 3.41, -0.62, 51.4],
      [159.35, 5.27, 7.84, -4.23, -0.48, 2.24, 1.25, 55.4],
      [160.09, 3.14, 8.46, -4.43, -0.47, 1.45, 1.61, 58.9],
      [160.76, 0.48, 8.68, -4.19, -0.46, 1.09, 1.82, 60.3],
      [161.34, -1.96, 8.62, -3.79, -0.44, 1.12, 2.03, 61.7],
      [161.83, -3.91, 8.29, -2.42, -0.38, 1.51, 2.06, 63.7],
      [162.28, -5.44, 7.92, -0.22, -0.25, 1.84, 1.88, 65.1],
      [162.76, -5.94, 7.14, 2.67, -0.07, 2.35, 1.52, 61.9],
      [163.25, -5.17, 5.61, 5.71, 0.16, 3.06, 1.44, 55.2],
      [163.77, -4.02, 4.72, 7.64, 0.35, 3.29, 1.61, 47.9],
      [164.49, -2.6, 4.42, 8.74, 0.28, 3.32, 1.55, 41.3],
      [165.16, -2.25, 4.48, 9.01, 0.24, 3.28, 1.54, 40.3],
    ],
  },
  { gate: 1.55, keys: [[165.165, 0.19, 7.01, 1.31, 5.11, 4.77, -5.19, 33.6]] },
  {
    gate: 1.55,
    keys: [
      [171.038, 1.01, 1.31, 10.86, 0.91, 2.94, 1.46, 38.2],
      [172.61, -0.57, 2.57, 10.88, 0.53, 3.11, 1.33, 38.4],
      [174.474, -2.63, 4.49, 10.65, 0.41, 3.37, 1.27, 38.3],
    ],
  },
  { gate: 1.67, keys: [[174.474, -0.68, 6.46, -2.2, 4.32, 4.26, -5.04, 43.5]] },
  {
    gate: 1.5,
    keys: [
      [177.744, -10.58, 7.56, 3.54, -1.01, 2.86, -2.07, 48.9],
      [180.58, -10.58, 7.56, 3.54, -1.01, 2.86, -2.07, 48.9],
      [183.09, -9.18, 7.84, 5.61, -0.77, 3.08, -1.86, 47.4],
      [186.47, -5.46, 7.76, 8.73, 0.37, 3.31, -1.4, 44.8],
      [190.09, -2.49, 7.19, 9.86, 1.13, 3.28, -1.26, 42.1],
    ],
  },
  // Pull out from the rail to the last folded note.
  {
    gate: 1.76,
    keys: [
      [190.09, 10.52, 8.01, -4.61, 1.23, 1.48, -2.86, 55.4],
      [193.24, 10.54, 8.3, -2.18, 1.19, 1.76, -2.64, 54.9],
      [196.36, 10.5, 8.7, 2.28, 1.06, 2.39, -2.27, 51.3],
      [199.69, 10.4, 9.31, 5.34, 1, 2.37, -1.65, 51],
      [203, 10.36, 9.66, 6.19, 1.06, 2.39, -1.55, 52],
    ],
  },
]

// A fixed view and two independent dolly moves for each subject. Frame the entire
// playing range, even when all the other instruments are deployed. The two gates
// are the narrowest aspect ratios that fit the locked and moving compositions.
// Below that width we open the lens instead of moving it through a wall.
type Coverage = { lock: View; gates: [number, number]; moves: [View, View, View, View] }
const cameras: Record<Subject, Coverage> = {
  overview: {
    lock: [5.16, 10.46, 11.48, 0.44, 1.12, 0.91, 65],
    gates: [1.44, 1.65],
    moves: [
      [4.42, 9.71, 11.48, 0.46, 1.35, 0.94, 62],
      [7.72, 10.48, 11.45, 1.25, 1.56, 0.72, 58.6],
      [2.23, 11.62, 11.38, -0.64, 1.77, 0.84, 59.5],
      [4.65, 10.6, 11.45, 0.62, 1.53, 0.98, 61.5],
    ],
  },
  large: {
    lock: [-5.91, 5.94, 11.46, -7.39, 1.93, 2.91, 50.1],
    gates: [0.95, 0.96],
    moves: [
      [-8.1, 6.2, 10.29, -6, 1.69, 1.47, 53.8],
      [-5.7, 5.61, 10.14, -7.51, 1.62, 1.33, 54.4],
      [-3.64, 8.81, 7.3, -7.39, 1.89, 1.77, 65],
      [-5.91, 9.2, 7.9, -7.66, 1.98, 1.54, 64.7],
    ],
  },
  // Shoot through the gap between the hoist and the back wall.
  small: {
    lock: [-2.75, 8.19, -4.82, -2.52, 1.77, -5.57, 52.7],
    gates: [1.1, 0.95],
    moves: [
      [-3.13, 7.91, -4.71, -2.58, 1.89, -6.16, 53.8],
      [-2.37, 7.32, -4.64, -3.08, 1.94, -6.21, 57.7],
      [-3.61, 7.57, -7.39, -2.43, 1.88, -5.21, 54.5],
      [-2.39, 7.16, -7.68, -2.82, 2.18, -4.91, 58.5],
    ],
  },
  kit: {
    lock: [5.44, 6.75, 6.05, 5.1, 2.04, -3.94, 44.3],
    gates: [1.14, 1.32],
    moves: [
      [7.11, 5.05, 5.73, 4.97, 2.54, -4.45, 43.9],
      [7.45, 5.18, 4.82, 5, 2.35, -4.49, 49.3],
      [3.8, 7.74, 5.01, 4.87, 1.36, -4.24, 49.7],
      [6.1, 7.85, 5.67, 5.06, 1.42, -4.3, 45.5],
    ],
  },
  marimba: {
    lock: [3.46, 7.6, 9.81, 0.28, 2.45, 2, 52.3],
    gates: [1.21, 1.3],
    moves: [
      [3.4, 5.78, 9.88, 0.38, 2.57, 2.31, 54.3],
      [-1.73, 5.31, 10.11, -0.18, 2.62, 2.33, 57.6],
      [-3.04, 8.72, 7.27, -0.65, 3.27, 2.57, 63.2],
      [2.02, 10.39, 6.55, 0.46, 3.77, 2.57, 59.3],
    ],
  },
  bells: {
    lock: [-4.24, 6.43, 7.37, -1.04, 5.91, -2.12, 30.7],
    gates: [1.47, 1.53],
    moves: [
      [-5.06, 5.12, 4.66, -1.09, 5.73, -2.11, 36.2],
      [-2.41, 5.94, 4.73, -1.03, 5.84, -2.1, 42.5],
      [0.94, 6.91, 4.04, -0.73, 5.59, -2.2, 51.7],
      [-2.98, 5.71, 4.12, -1.07, 5.82, -2.1, 43.4],
    ],
  },
  rail: {
    lock: [3.07, 7.69, 2.51, 5.02, 4.95, -5.35, 35.1],
    gates: [1.76, 1.78],
    moves: [
      [2.49, 6.55, 0.52, 4.75, 4.37, -5.62, 44.3],
      [5.81, 7.42, 1.32, 5.31, 4.06, -5.53, 45.1],
      [8.07, 8.01, 0.33, 5.6, 3.91, -5.67, 46.8],
      [3.86, 7.42, -0.25, 4.9, 4.34, -5.62, 53.2],
    ],
  },
  organ: {
    lock: [0.84, 4.73, 4.99, 7.86, 2.21, 2.67, 50.5],
    gates: [1.18, 1.42],
    moves: [
      [1.67, 5.82, 5.9, 8, 2.32, 2.73, 52.1],
      [1.95, 7.31, 2.43, 7.96, 2.34, 2.51, 52.3],
      [2.01, 7.2, 1.02, 8.14, 2.37, 2.3, 51],
      [1.73, 5.94, 5.49, 8.11, 2.24, 2.79, 50.5],
    ],
  },
}

// Compile the edit once from routed strikes. Work scales with note count,
// so even a very long rest takes a single camera move.
function editMidi({ notes, duration, tempos }: Score): Take[] {
  const takes: Take[] = []
  if (!notes.length) return takes
  const visits = new Map<Subject, { count: number; last: number }>()
  // A long, uninterrupted run deserves a cut of its own, even when the same
  // voice was just accompanying a different instrument.
  const solos = new Set<number>()
  for (let first = 0; first < notes.length;) {
    let next = first + 1
    while (next < notes.length && notes[next].machine === notes[first].machine) next++
    if (notes[next - 1].time - notes[first].time >= 1.2) solos.add(first)
    first = next
  }
  let closeUps = 0
  function cut(subject: Subject, start: number, end: number) {
    const { moves, gates } = cameras[subject]
    const visit = visits.get(subject)?.count ?? 0
    // Alternate both moves, then play the same pair in reverse.
    const pair = (visit % 2) * 2
    const reverse = (visit & 2) !== 0
    const from = moves[pair + Number(reverse)]
    const to = moves[pair + Number(!reverse)]
    takes.push({
      keys: [
        [start, ...from],
        [end, ...to],
      ],
      gate: gates[1],
    })
    visits.set(subject, { count: visit + 1, last: takes.length })
    closeUps = subject === 'overview' ? 0 : closeUps + 1
  }

  let i = 0,
    tempo = 0,
    cursor = 0
  while (i < notes.length) {
    const first = notes[i].time
    // Pick up the next phrase before the balls leave their funnels.
    if (first - cursor > 3.2) {
      cut('overview', cursor, first - 0.92)
      cursor = first - 0.92
    }
    while (tempo + 1 < tempos.length && tempos[tempo + 1].time <= first) tempo++
    const beat = 60 / (tempos[tempo]?.bpm || 120)
    const bars = clamp(Math.round(6 / (beat * 4)), 1, 6)
    const limit = first + clamp(4 * bars * beat, 3.5, 8.5)
    const activity = new Map<Machine, { first: number; last: number; strength: number }>()
    const solo = solos.has(i)
    let onset = first
    let last = first
    while (i < notes.length) {
      const note = notes[i]
      const part = activity.get(note.machine)
      // Let a solo entrance or a rest override the approximate bar grid. Keep
      // simultaneous chord tones together, even at a tempo change.
      if (note.time - onset >= 0.04) {
        const entrance = solos.has(i) || (!part && (activity.size === 1 || note.time - first >= 3.6))
        if (note.time - last > 1.8 || note.time >= limit - 0.04 || (entrance && note.time - first >= 1.9))
          break
        onset = note.time
      }
      const voice = part ?? { first: note.time, last: -Infinity, strength: 0 }
      voice.strength += (0.35 + note.velocity) * clamp((note.time - voice.last) / 0.15, 0.16, 1)
      voice.last = note.time
      last = note.time
      activity.set(note.machine, voice)
      i++
    }

    let subject: Subject = 'overview'
    let best = 0
    for (const id of machineIds) {
      const voice = activity.get(id)
      if (!voice) continue
      // Reward recurring movement across the phrase over one large chord.
      const recency = takes.length - (visits.get(id)?.last ?? -4)
      const variety = clamp(0.32 + 0.21 * recency)
      const quiet = voice.first - first + last - voice.last
      const score = (voice.strength * variety) / (1 + quiet)
      if (score > best) {
        best = score
        subject = id
      }
    }
    const ensemble = activity.size > 1 && !solo
    // Give a forthcoming solo the close-up, and establish the room beforehand.
    const establish = ensemble && ((!takes.length && activity.size >= 3) || (closeUps >= 2 && solos.has(i)))
    if (establish || (closeUps >= 3 && !solo) || closeUps >= 5) subject = 'overview'
    const next = notes[i]
    const lead = next ? clamp((next.time - last) * 0.78, 0.2, 0.86) : 0
    const end = Math.min(next ? next.time - lead : duration, last + 3.5)
    cut(subject, cursor, end)
    cursor = end
  }
  if (duration - cursor > 3.2) cut('overview', cursor, duration)
  return takes
}

// A monotone cubic Hermite curve per coordinate. Weighted tangents account for
// the irregular spacing of the marks. Stops and reversals get zero velocity,
// so a held pose stays still and a tight move cannot overshoot its endpoints.
function tangent(a: Key | undefined, b: Key, c: Key | undefined, axis: number) {
  if (!a || !c) return 0
  const left = b[0] - a[0],
    right = c[0] - b[0]
  const before = (b[axis] - a[axis]) / left,
    after = (c[axis] - b[axis]) / right
  if (before * after <= 0) return 0
  return (3 * (left + right)) / ((left + 2 * right) / before + (2 * left + right) / after)
}

function pose(keys: Key[], time: number): View {
  let i = 0
  while (i + 1 < keys.length && keys[i + 1][0] <= time) i++
  const a = keys[i],
    b = keys[i + 1]
  if (!b || time <= a[0]) return [a[1], a[2], a[3], a[4], a[5], a[6], a[7]]
  const dt = b[0] - a[0]
  const u = (time - a[0]) / dt
  const blend = u * u * (3 - 2 * u)
  const v0 = dt * u * (1 - u) ** 2,
    v1 = -dt * u * u * (1 - u)
  function axis(j: number) {
    return (
      a[j] + (b[j] - a[j]) * blend + tangent(keys[i - 1], a, b, j) * v0 + tangent(a, b, keys[i + 2], j) * v1
    )
  }
  return [axis(1), axis(2), axis(3), axis(4), axis(5), axis(6), axis(7)]
}

function frame(view: View, aspect: number, gate?: number): Shot {
  const [x, y, z, tx, ty, tz, lens] = view
  const width = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9
  // Measured gates retain horizontal coverage for the instrument views and
  // the film takes where the soloist plays near the edge. Elsewhere,
  // balance the original side crop against headroom on tall phones.
  const scale = gate === undefined ? Math.max(1, 16 / 9 / width) ** 0.76 : Math.max(1, gate / width)
  const fov = scale === 1 ? lens : (360 / Math.PI) * Math.atan(Math.tan((lens * Math.PI) / 360) * scale)
  return { eye: new Vector3(x, y, z), target: new Vector3(tx, ty, tz), fov }
}

export class Director {
  private readonly takes: Take[]

  constructor(score: Score) {
    this.takes = usesFilmEdit(score) ? original : editMidi(score)
  }

  shot(time: number, name: CameraName, aspect: number): Shot {
    if (name === 'auto' && this.takes.length) {
      let lo = 0,
        hi = this.takes.length
      while (lo + 1 < hi) {
        const mid = (lo + hi) >>> 1
        if (this.takes[mid].keys[0][0] <= time) lo = mid
        else hi = mid
      }
      const take = this.takes[lo]
      return frame(pose(take.keys, time), aspect, take.gate)
    }
    // The film parks the organ, leaving room for a tighter diagonal wide.
    if (name === 'overview' && this.takes === original) {
      return frame([4.91, 9.61, 11.46, 0.32, 2.01, 0.41, 55.8], aspect, 1.74)
    }
    const camera = cameras[name === 'auto' ? 'overview' : name]
    return frame(camera.lock, aspect, camera.gates[0])
  }
}
