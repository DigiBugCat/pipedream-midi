import { lowerBound } from '../music/score'
import { separateFlights } from './spacing'
import { carousel } from './carousel'
import {
  Workshop,
  V,
  patina as P,
  tau,
  up,
  forward,
  right,
  add,
  rot,
  polar,
  aim,
  type Joint,
  type Vec,
} from './workshop'
import { flight, decay, type Rig, type Routed } from './motion'

export const kit = V(5.05, 0, -5.16)
const drumSpecs = [
  // x, y, z, radius, depth, forward tilt
  [0, 1.51, 0.86, 0.893, 1.28, 1.445],
  [0.93, 2.23, 1.47, 0.573, 0.353, 0.09],
  [2.83, 2.32, 0.22, 0.74, 1.1, 0.036],
  [1.62, 2.57, -0.96, 0.654, 0.74, 0.075],
  [0.74, 3.2, -0.16, 0.557, 0.464, 0.744],
  [-0.43, 3.18, -0.23, 0.51, 0.452, 0.754],
  [-1.48, 3.08, -0.24, 0.423, 0.406, 0.754],
  [-2.35, 2.96, -0.25, 0.357, 0.36, 0.778],
]
function drum(w: Workshop, parent: Joint, r: number, depth: number, kick: boolean) {
  w.cylinder(parent, P.mint, V(0, -depth / 2, 0), r * 0.979, depth, up, 40)
  w.cylinder(parent, P.skin, V(0, -0.016, 0), r * 0.966, 0.04, up, 48)
  w.cylinder(parent, P.leather, V(0, -depth - 0.012, 0), r * 0.96, 0.032, up, 40)
  for (const y of [0, -depth]) {
    w.rim(parent, P.steel, V(0, y, 0), r * 0.99, 0.031, up, 48)
    w.rim(parent, P.nickel, V(0, y + 0.021, 0), r * 0.99, 0.012, up, 48)
    w.cylinder(parent, P.iron, V(0, y - 0.039, 0), r, 0.062, up, 40)
    w.rim(parent, P.silver, V(0, y - 0.072, 0), r, 0.011, up, 40)
  }
  w.rim(parent, P.leather, V(0, 0.005, 0), r * 0.877, 0.006, up, 44)
  if (kick) w.rim(parent, P.nickel, V(0, 0.003, 0), r * 0.803, 0.01, up, 48)
  const count = kick ? 12 : 8
  for (let i = 0; i < count; i++) {
    const a = (tau * i) / count
    w.cylinder(parent, P.iron, polar(r + 0.03, a, -0.071), 0.021, 0.17, up, 8)
    w.cylinder(parent, P.silver, polar(r + 0.03, a, 0.019), 0.03, 0.034, up, 6)
    w.box(parent, P.steel, polar(r + 0.006, a, -0.14), V(0.063, 0.12, 0.058), rot(0, a))
    if (depth > 0.5) {
      w.cylinder(parent, P.steel, polar(r + 0.02, a, -depth + 0.059), 0.021, 0.164, up, 8)
      w.box(parent, P.nickel, polar(r + 0.005, a, -depth + 0.126), V(0.06, 0.123, 0.056), rot(0, a))
    }
  }
}
function cymbal(w: Workshop, parent: Joint, r: number, hiHat = false) {
  const profile = [
    [0.04, 0.144],
    [0.1, 0.136],
    [0.18, 0.1],
    [0.23, 0.057],
    [0.53, 0.031],
    [0.97, -0.012],
    [1, -0.008],
    [1, 0.004],
    [0.52, 0.066],
    [0.244, 0.093],
    [0.183, 0.133],
    [0.139, 0.161],
    [0.068, 0.176],
    [0.04, 0.174],
  ]
  w.lathe(parent, P.brass, V(), profile, up, r, 56)
  if (hiHat) w.lathe(parent, P.brass, V(0, -0.096, 0), profile, up, r, 40)
  for (let i = 0; i < 5; i++) {
    const radius = 0.275 + 0.143 * i
    w.rim(parent, P.gold, V(0, (0.128 - 0.132 * radius) * r, 0), radius * r, 0.003, up, 48)
  }
  w.cylinder(parent, P.ebony, V(0, 0.176 * r, 0), 0.067, 0.05)
  w.cylinder(parent, P.steel, V(0, 0.2 * r, 0), 0.024, 0.25)
  w.cylinder(parent, P.silver, V(0, 0.21 * r, 0), 0.048, 0.056, up, 6)
  w.box(parent, P.steel, V(0, 0.235 * r, 0), V(0.137, 0.026, 0.019))
}
export function percussion(w: Workshop, rig: Rig) {
  const room = w.joint(w.root, kit)
  for (const depth of [-2.8, -3.117]) {
    w.pipe(
      room,
      P.ice,
      [V(-4.152, -0.1, depth), V(-4.152, 0.33, depth), V(4.126, 0.33, depth), V(4.126, -0.1, depth)],
      0.147,
      0.39,
    )
  }
  function stand(point: Vec, i: number, r = 0.167) {
    const { x, z } = point
    const rear = V(x + 0.33 + Math.sin(i) * 0.57, 0.213, z - 1.21)
    const below = V(x, 0.213, z)
    const end = V(rear.x, 0.213, -2.72 - 0.09 * (i % 5))
    w.pipe(room, P.mint, [point, below, V(x, 0.213, rear.z), rear, end], r, 0.38)
    w.cylinder(room, P.steel, V(x, point.y - 0.11, z), r * 1.28, 0.09)
    if (point.y > 0.8) {
      w.cylinder(room, P.porcelain, V(x, point.y - 0.27, z), r * 1.22, 0.29, up, 24, 1.28)
      w.rim(room, P.nickel, V(x, point.y - 0.403, z), r * 1.21, 0.016)
    }
    w.cylinder(room, P.violet, end, r * 1.28, 0.238, forward)
  }
  const turntable = carousel(w, room, rig, kit)
  drumSpecs.forEach(([x, y, z, r, depth, angle], i) => {
    const kick = i === 0,
      head = V(x, y, z),
      direction = V(0, Math.cos(angle), Math.sin(angle))
    const body = w.joint(room, head, aim(direction), true)
    drum(w, body, r, depth, kick)
    const base = add(head, direction, -depth)
    if (kick) {
      stand(V(-0.35, 0.89, 0.32), 0, 0.265)
      stand(V(0.35, 0.89, 0.32), 1, 0.265)
    } else {
      const foot = add(base, direction, -0.37)
      w.cylinder(room, P.mint, add(base, direction, -0.166), r * 0.52, 0.4, direction, 28, 1.78)
      w.rim(room, P.aluminum, add(base, direction, -0.334), r * 0.548, 0.033, direction)
      stand(foot, i, 0.12 + r * 0.172)
    }
    const chan = turntable.channel(i, add(head, direction, 0.126), 0.126)
    chan.animate = (age, v) => {
      const hit = decay(age, 16) * v
      body.position.copy(head).addScaledVector(direction, -hit * (0.061 + 0.029 * Math.sin(age * 97)))
      body.heat = hit * 0.34
    }
  })
  for (const [i, [x, y, z, r]] of [
    [0, 0, 0, 0.348],
    [0, 0, 0, 0.438],
    [-3.152, 3.116, 1.005, 0.796],
    [2.71, 3.562, -1.553, 0.67],
  ].entries()) {
    const loc = V(x, y, z),
      index = i + 8
    const body = i < 2 ? turntable.fixture(index) : w.joint(room, loc, undefined, true)
    cymbal(w, body, r, i === 0)
    if (i >= 2) {
      const stem = V(x, y - 0.55, z)
      stand(stem, index, 0.113)
      w.rod(room, P.nickel, stem, add(loc, up, 0.043), 0.046)
    }
    const point =
      i < 2 ? turntable.contact(index, 0) : V(x + (i === 2 ? 0.48 : -r * 0.36), y + 0.162, z + r * 0.147)
    const chan = turntable.channel(index, point, 0.109)
    chan.animate = (age, v) => {
      const energy = decay(age, 4.87) * v
      body.rotation.z = 0.022 * (i - 1) + 0.28 * Math.sin(age * 32) * energy
      body.rotation.x = 0.031 + Math.sin(43 * age) * energy * 0.18
      body.heat = decay(age, 9) * v * 0.62
    }
  }
  for (const i of [12, 13, 14]) {
    const lane = turntable.channel(i, turntable.contact(i, 0), 0.101)
    lane.animate = (age, v) => turntable.surface(i, age, v)
  }
  rail(w, rig, room)
  rig.prepare.push(separateFlights)
}

export const railSpeed = 3.21

// In belt coordinates a moving carrier has a constant position x + v*t.
// Reserve space for the next chord from right to left before choosing the
// most natural lane for each pitch. An impossibly dense roll uses the fixed
// rack instead, so every authored attack can still be played at its own time.
export function railPositions(hits: Pick<Routed, 'time' | 'ordinal'>[]) {
  const gap = 0.296,
    extent = 3.154
  const positions = new Float64Array(hits.length)
  let next = Infinity
  for (let i = hits.length - 1; i >= 0; i--) {
    const center = railSpeed * hits[i].time
    next = Math.min(next - gap, center + extent)
    if (next < center - extent) return
    positions[i] = next
  }
  let previous = -Infinity
  for (const [i, hit] of hits.entries()) {
    const center = hit.time * railSpeed
    const desired = center + (hit.ordinal - 10.5) * 0.093
    previous = Math.min(positions[i], Math.max(previous + gap, desired))
    positions[i] = previous - center
  }
  return positions
}

function rail(w: Workshop, rig: Rig, room: Joint) {
  const height = 4.71
  const left = -3.69,
    rightEdge = 4.02
  w.pipe(
    room,
    P.steel,
    [V(left, 0.06, -0.02), V(left, height, -0.02), V(rightEdge, height, -0.02), V(rightEdge, 0.05, -0.02)],
    0.042,
    0.55,
    false,
  )
  for (const x of [left, rightEdge]) {
    w.box(room, P.plum, V(x, 0.98, -0.03), V(0.58, 1.96, 0.93), undefined, 0.045)
    w.box(room, P.shadow, V(x, 1.95, -0.03), V(0.455, 0.056, 0.837))
    for (const y of [0.14, 1.42, 1.918]) w.box(room, P.steel, V(x, y, -0.03), V(0.6, 0.049, 0.953))
    w.cylinder(room, P.aluminum, V(x, 2.07, -0.03), 0.093, 0.277)
  }
  const laneCount = 22
  const bodies: { body: Joint; bar: Joint }[] = []
  let moving = false
  const wallHorn = V(-2.34, 4.96, -2.9)
  // Keep the return past the tips of the moving blocks, clear of the rail.
  const returnLip = V(2.16, 2.798, 1.59)
  const start = w.funnel(room, P.ice, returnLip, V(-0.264, 1, -0.238), 0.236)
  w.pipe(room, P.ice, [start, V(2.29, 1.985, 1.35), V(2.29, 0.19, 1.35), V(2.29, 0.19, -3.02)], 0.114, 0.345)
  {
    const d = V(0.457, 0.689, 0.557).normalize()
    const end = w.funnel(room, P.ice, wallHorn, d, 0.245)
    w.pipe(
      room,
      P.pipe,
      [end, add(end, d, -0.68), V(end.x - 0.22, end.y - 0.55, -3.59), V(end.x - 0.22, 0.18, -3.27)],
      0.128,
      0.22,
    )
  }
  // Extra carriers are needed while one run descends the left column and
  // the next is climbing the right. The densest passage has 42 in transit.
  for (let i = 0; i < laneCount + 26; i++) {
    const u = (i % laneCount) / (laneCount - 1),
      x = -3.37 + u * 7.06,
      z = -0.02
    const body = w.joint(room, V(x, height, z), undefined, true)
    const bar = w.joint(body, V(0, 0.219, 0), undefined, true)
    bodies.push({ body, bar })
    const len = 1.066 - 0.338 * u
    w.box(bar, P.rosewood, V(), V(0.212, 0.12, len), undefined, 0.021)
    w.cylinder(body, P.nickel, V(), 0.097, 0.116, right, 16)
    w.cylinder(body, P.iron, V(), 0.074, 0.16, right, 16)
    for (const side of [-1, 1]) {
      w.box(body, P.aluminum, V(0, 0.061, side * len * 0.35), V(0.044, 0.2, 0.061))
      w.cylinder(body, P.ebony, V(0, 0.163, side * len * 0.35), 0.041, 0.046)
      w.cylinder(bar, P.brass, V(0, 0.063, side * len * 0.35), 0.017, 0.016)
    }
    w.box(body, P.nickel, V(), V(0.064, 0.07, len * 0.82))
    if (i >= laneCount) {
      body.scale.setScalar(0.0001)
      continue
    }
    const source = add(kit, wallHorn)
    const point = add(kit, V(x, height + 0.385, z))
    const chan = flight(
      [
        { t: -0.48, p: source, gravity: 29 },
        { t: 0, p: point, gravity: 29 },
        { t: 0.575, p: add(kit, returnLip) },
      ],
      0.107,
    )
    rig.lanes.rail.push(chan)
    chan.animate = (age, v) => {
      if (!moving) ring(bar, age, v)
    }
  }
  function ring(bar: Joint, age: number, v: number) {
    bar.rotation.x = Math.sin(71 * age + 0.8) * decay(age, 12) * 0.092 * v
    bar.heat = decay(age, 9) * v * 0.91
  }
  // Position the carriers from score time, including when seeking backwards.
  let traffic: { time: number; x: number; velocity: number }[] = []
  rig.prepare.push((notes) => {
    traffic = []
    const hits = notes.filter((n) => n.machine === 'rail')
    const positions = railPositions(hits)
    moving = !!positions && hits.length > 0
    if (!positions) return
    for (const [i, hit] of hits.entries()) {
      const x = positions[i]
      const drain = add(kit, returnLip)
      hit.lane = flight(
        [
          { t: -0.48, p: add(kit, wallHorn), gravity: 29 },
          { t: 0, p: add(kit, V(x, height + 0.385, -0.02)), gravity: 29 },
          { t: 0.575, p: drain },
        ],
        0.107,
      )
      traffic.push({ time: hit.time, x, velocity: hit.velocity })
    }
  })
  rig.poses.push((t, _film, focus) => {
    const bend = 0.484
    const place = (body: Joint, x: number) => {
      const vertical = x < left + bend ? -1 : x > rightEdge - bend ? 1 : 0
      const end = vertical < 0 ? left + bend : rightEdge - bend
      const travel = vertical * (x - end)
      const theta = Math.min(Math.PI * 0.5, travel / bend)
      body.position.set(
        vertical ? end + vertical * bend * Math.sin(theta) : x,
        height - bend * (1 - Math.cos(theta)) - Math.max(0, travel - bend * Math.PI * 0.5),
        -0.02,
      )
      body.rotation.z = -vertical * theta
      body.scale.setScalar(Math.min(1, Math.max(0.0001, (body.position.y - 1.92) * 4)))
    }
    if (!moving || (focus === 'rail' && (t < traffic[0].time - 2.8 || t > traffic.at(-1)!.time + 3.3))) {
      if (moving) for (const { bar } of bodies) ring(bar, 10, 0)
      bodies.forEach(({ body }, i) => {
        if (i < laneCount) place(body, -3.37 + (i * 7.06) / (laneCount - 1))
        else body.scale.setScalar(0.0001)
      })
      return
    }
    for (const { body } of bodies) body.scale.setScalar(0.0001)
    for (let i = lowerBound(traffic, t - 3.3); i < traffic.length; i++) {
      const bearing = traffic[i],
        age = t - bearing.time
      if (age < -2.85) break
      const x = bearing.x - railSpeed * age
      if (x < left - 2.91 || x > rightEdge + 2.91) continue
      const { body, bar } = bodies[i % bodies.length]
      if (body.scale.x > 0.005 && Math.abs(body.position.x) < 3.49 && Math.abs(x) > 3.49) continue
      place(body, x)
      ring(bar, age, bearing.velocity)
    }
  })
}
