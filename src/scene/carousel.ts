import { CylinderGeometry } from 'three'
import { lowerBound, mod, smooth } from '../music/score'
import {
  Workshop,
  V,
  patina as P,
  polar,
  tau,
  pi,
  up,
  forward,
  rot,
  add,
  aim,
  type Joint,
  type Vec,
} from './workshop'
import { decay, flight, maxLiveHits, muzzle, type Rig, type Routed } from './motion'

// The little cross on the left of the drums carries four arms: two suspended
// cymbals, a hollow cowbell and a double woodblock. Two pitches share one arm.
const arms = new Map([
  [8, pi / 2],
  [9, 0],
  [12, pi],
  [13, -pi / 2],
  [14, -pi / 2],
])
export const hub = V(-1.724, 1.739, 2.27)
const turn = (theta: number) => rot(0, theta)
type Swivel = { time: number; from: number; to: number; start: number }
type Aim = { time: number; axis: Vec }
function poseAt(keys: Swivel[], time: number) {
  if (!keys.length) return 0
  const k = keys[Math.min(lowerBound(keys, time), keys.length - 1)]
  const t = smooth(k.start, k.time, time)
  return k.from + (k.to - k.from) * t
}
export function compileTurns(events: Routed[]) {
  let angle = 0,
    last = -5,
    hand = 1
  const marks: Swivel[] = []
  for (const event of events) {
    const offset = arms.get(event.ordinal)
    if (offset === undefined || event.time - last < 0.028) continue
    const time = event.time
    const gap = time - last
    // The active pad is presented to the common firing pipe. During a fast
    // roll it meets the bearing in mid-turn instead of snapping a quarter turn.
    const target = 0.493 - offset
    let step = mod(target - angle + pi, tau) - pi
    if (Math.abs(step) > pi - 0.01) step = pi * hand
    if (gap > 1.37 && last > 0 && Math.abs(step) < 0.42) step += hand * tau
    if (gap > 1.21 && step * hand < 0 && Math.abs(step) > 1) step += hand * tau
    const move = Math.sign(step) * Math.min(Math.abs(step), Math.max(0, gap - 0.072) * 5.39)
    if (Math.abs(move) > 0.015) {
      const length = Math.min(gap - 0.048, 0.158 + Math.abs(move) * 0.214)
      const end = time - 0.029
      marks.push({ time: end, from: angle, to: angle + move, start: end - length })
      angle += move
      hand = move > 0 ? 1 : -1
    }
    last = time
  }
  return marks
}

export function carousel(w: Workshop, room: Joint, rig: Rig, kit: Vec) {
  // Turntable stem, bearings, central drive and output manifold.
  w.pipe(room, P.mint, [hub, V(hub.x, 0.208, hub.z), V(hub.x, 0.208, -2.86)], 0.133, 0.271)
  for (const [y, r, len] of [
    [0.29, 0.235, 0.204],
    [0.63, 0.213, 0.496],
    [0.99, 0.183, 0.216],
    [1.415, 0.127, 0.541],
    [1.658, 0.174, 0.126],
  ])
    w.cylinder(room, P.mint, V(hub.x, y, hub.z), r, len)
  for (const y of [0.39, 0.881, 1.517, 1.607])
    w.cylinder(room, P.nickel, V(hub.x, y, hub.z), y < 1 ? 0.226 : 0.161, 0.038)
  const rotor = w.joint(room, hub, undefined, true)
  w.cylinder(rotor, P.mint, V(0, 0.088), 0.121, 0.445)
  w.cylinder(rotor, P.bronze, V(0, 0.306), 0.131, 0.051, up, 12)
  w.cylinder(rotor, P.porcelain, V(0, 0.351), 0.092, 0.059, up, 6)
  w.cylinder(rotor, P.brass, V(0, -0.073), 0.206, 0.061, up, 32)
  for (let i = 0; i < 16; i++)
    w.box(rotor, P.bronze, polar(0.211, (tau * i) / 16, -0.073), V(0.036, 0.058, 0.042), turn((tau * i) / 16))
  const holders = new Map<number, Joint>()
  for (const [key, angle] of arms) {
    if (holders.has(angle)) continue
    const arm = w.joint(rotor, V(), turn(angle))
    holders.set(angle, arm)
    w.pipe(arm, P.mint, [V(), V(0, 0, 0.941), V(0, 0.284, 0.941)], 0.057, 0.159, false)
    for (const distance of [0.236, 0.58, 0.705])
      w.cylinder(arm, P.nickel, V(0, 0, distance), 0.068, 0.073, forward, 14)
    w.cylinder(arm, P.steel, V(0, 0.175, 0.941), 0.072, 0.082)
    if (key < 10) w.cylinder(arm, P.silver, V(0, 0.324, 0.941), 0.022, 0.28)
  }

  // Build an actual hollow, flared, rectangular bell with a rolled lip.
  const bell = w.joint(holders.get(pi)!, V(0, 0.311, 0.945), undefined, true)
  const shell = new CylinderGeometry(0.261, 0.125, 0.702, 4, 1, true, pi / 4).rotateX(pi / 2)
  const p = shell.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 0.715)
  shell.computeVertexNormals()
  w.place(bell, shell, P.bronze, V())
  w.box(bell, P.shadow, V(0, 0, 0.31), V(0.344, 0.239, 0.017))
  for (const s of [-1, 1]) {
    w.box(bell, P.brass, V(0, s * 0.129, 0.351), V(0.382, 0.02, 0.032), undefined, 0.007)
    w.box(bell, P.brass, V(s * 0.182, 0, 0.351), V(0.02, 0.271, 0.032), undefined, 0.006)
  }
  w.box(bell, P.copper, V(0, 0, -0.347), V(0.18, 0.144, 0.034))
  w.rod(bell, P.iron, V(0, -0.1, -0.274), V(0, -0.24, -0.274), 0.034)
  w.cylinder(bell, P.nickel, V(0, 0.078, -0.27), 0.034, 0.042, up, 6)
  const blocks = w.joint(holders.get(-pi / 2)!, V(0, 0.281, 0.934))
  for (const side of [-1, 1]) {
    w.box(blocks, P.iron, V(0, -0.041, 0.301 * side), V(0.709, 0.054, 0.065))
    for (const x of [-0.313, 0.313]) w.box(blocks, P.nickel, V(x, 0.026, 0.301 * side), V(0.03, 0.174, 0.036))
  }
  const woods = [-1, 1].map((side, i) => {
    const wood = w.joint(blocks, V(side * 0.158, 0.081, 0), undefined, true)
    const d = 0.715 + 0.105 * i
    w.box(wood, P.walnut, V(), V(0.237, 0.149, d), undefined, 0.021)
    w.box(wood, P.shadow, V(0, -0.016, d / 2), V(0.175, 0.054, 0.007))
    for (const z of [-0.258, 0.258]) w.cylinder(wood, P.brass, V(0, 0.074, z), 0.017, 0.017, up, 8)
    return wood
  })
  // Physical center of each bearing at the instant of contact, in rotor space.
  function center(index: number) {
    if (index < 10) return V(-0.224, index === 8 ? 0.328 : 0.39, 1.087)
    if (index === 12) return V(0, 0.411, 1.044)
    return V(index === 13 ? -0.158 : 0.158, 0.436, 0.95)
  }
  function contact(index: number, angle: number) {
    const offset = arms.get(index)!
    const r = index < 10 ? 0.109 : 0.101
    return add(add(hub, center(index).applyQuaternion(turn(angle + offset))), up, r)
  }
  const fixtures = new Map([
    [12, bell],
    [13, woods[0]],
    [14, woods[1]],
  ])
  for (const i of [8, 9]) {
    const arm = holders.get(arms.get(i)!)!
    fixtures.set(i, w.joint(arm, V(0, i === 8 ? 0.318 : 0.371, 0.941), undefined, true))
  }
  const fixture = (index: number) => fixtures.get(index)!
  function centerAt(index: number, angle: number) {
    return add(kit, contact(index, angle))
  }
  function surface(index: number, age: number, v: number) {
    const part = fixture(index)
    part.rotation.x = decay(age, 16) * Math.sin(age * 57) * v * 0.145
    part.heat = decay(age, 11) * v
  }

  // A stationary bell mouth feeds the whole kit. An internal nozzle moves
  // within it, giving simultaneous notes enough room to fan apart.
  const bearing = V(0.137, 1.632, 6.87)
  const anchor = add(kit, bearing)
  w.pipe(
    room,
    P.pipe,
    [
      bearing,
      V(bearing.x, 0.21, 6.87),
      V(2.47, 0.21, 6.87),
      V(2.47, 0.21, 3.77),
      V(2.47, 0.21, 3.22),
      V(3.53, 0.21, 3.22),
      V(3.53, 0.21, 1.91),
      V(3.53, -0.12, 1.91),
    ],
    0.214,
    0.441,
  )
  w.socket(room, P.pipe, 3.53, 1.91, 0.215)
  // Two small pressure lines follow the broad feed towards the toms.
  // Both turn into floor sockets, clear of the low returning bearings.
  for (let i = 0; i < 2; i++) {
    const x = 1.36 + 0.412 * i
    const z = 4.91 + 0.537 * i
    const end = 1.96 + 0.435 * i
    w.pipe(
      room,
      P.mint,
      [
        V(x, -0.082, z),
        V(x, 0.148, z),
        V(x, 0.148, end),
        V(2.83 + 0.331 * i, 0.148, end),
        V(2.83 + 0.331 * i, 0.148, 1.08),
        V(2.83 + 0.331 * i, -0.062, 1.08),
      ],
      0.124,
      0.294,
    )
    w.socket(room, P.mint, x, z, 0.125)
    w.socket(room, P.mint, 2.83 + 0.331 * i, 1.08, 0.125)
    w.cylinder(room, P.violet, V(x, 0.148, 3.48 + 0.42 * i), 0.164, 0.225, forward, 18)
    w.rim(room, P.nickel, V(x, 0.148, 3.48 + 0.42 * i), 0.164, 0.014, forward)
  }
  w.cylinder(room, P.violet, add(bearing, up, -0.25), 0.261, 0.369)
  w.cylinder(room, P.bronze, add(bearing, up, -0.149), 0.291, 0.098)
  w.ball(room, P.iron, bearing, 0.293, 24)
  const barrel = w.joint(room, bearing, undefined, true)
  w.funnel(barrel, P.porcelain, V(0, 1.081), up, 0.47)
  const nozzle = w.joint(barrel, V(0, 0.432, 0), undefined, true)
  w.cylinder(nozzle, P.iron, V(0, 0.096), 0.149, 0.21)
  w.rim(nozzle, P.brass, V(0, 0.189), 0.159, 0.021)
  for (let i = 0; i < 6; i++) {
    const theta = (tau * i) / 6
    w.rod(barrel, P.nickel, polar(0.255, theta, 0.138), polar(0.425, theta, 0.955), 0.026)
    w.box(barrel, P.iron, polar(0.408, theta, 0.881), V(0.095, 0.169, 0.041), rot(0.326, theta), 0.012)
  }
  w.cylinder(barrel, P.iron, V(0, 0.185), 0.323, 0.15)
  w.rim(barrel, P.brass, V(0, 0.265), 0.299, 0.024)
  const hatCup = V(-1.872, 3.714, 0.107)
  const chutes = [
    V(0, 0.679, 1.702),
    V(1.76, 3.407, 0.72),
    V(3.492, 3.073, -1.83),
    V(2.18, 3.496, -3.225),
    V(0.58, 0.575, 3.3),
    V(0.081, 0.541, 2.917),
    V(-1.25, 0.521, 1.025),
    V(-2.16, 0.497, 1.025),
    hatCup,
    hatCup,
    V(-3.543, 3.808, -0.361),
    V(3.091, 4.07, -2.38),
    hatCup,
    hatCup,
    hatCup,
  ]
  const mouths = chutes.map((p) => add(kit, p))
  const unique = new Set<Vec>()
  chutes.forEach((p, index) => {
    if (unique.has(p)) return
    unique.add(p)
    const low = (index >= 4 && index < 8) || index === 0
    const normal = low ? V(0, 1, -0.275) : V(0, 0.25, 1)
    const stem = w.funnel(room, P.mint, p, normal, low ? 0.211 : 0.242)
    const side = index % 2 ? -0.29 : 0.29
    const foot = V(stem.x, 0.177, stem.z)
    const horizontal = add(foot, forward, low ? 1.03 : -0.363)
    w.pipe(
      room,
      P.mint,
      [stem, foot, horizontal, V(foot.x + side, 0.177, horizontal.z), V(foot.x + side, -0.071, horizontal.z)],
      0.109,
      0.244,
      !low,
    )
    w.socket(room, P.mint, foot.x + side, horizontal.z, 0.112)
  })
  const rest = V(-0.085, 0.754, -0.654).normalize()
  barrel.quaternion.copy(aim(rest))
  let poses: Swivel[] = []
  let launches: Aim[] = []
  const rotors = [...arms.keys()]
  // Live hits add overlapping, eased turns. Keep the final angle of each push
  // so sampling only needs to account for those still in motion.
  const turnDuration = 0.54
  const pushes: { time: number; step: number; to: number }[] = []
  function angleAt(time: number) {
    let i = lowerBound(pushes, time)
    if (!i) return poseAt(poses, time)
    let angle = pushes[i - 1].to
    while (i) {
      const push = pushes[--i]
      const age = time - push.time
      if (age >= turnDuration) break
      angle -= push.step * (1 - smooth(0.02, turnDuration, age))
    }
    return angle
  }
  function liveStrike(index: number, radius: number, time: number, velocity: number) {
    const angle = angleAt(time)
    const last = pushes.at(-1)
    const gap = time - (last?.time ?? -Infinity)
    // A chord gives one push. Limit the impulse during rolls without braking
    // the previous turn or changing where an earlier note landed.
    if (gap >= 0.028) {
      const step = (pi / 2) * (0.5 + 0.5 * velocity) * Math.min(1, gap / 0.28)
      pushes.push({ time, step, to: (last?.to ?? angle) + step })
      if (pushes.length > 2 * maxLiveHits) {
        // A roll may straddle the oldest retained note. Keep the turns still
        // active then, plus the last settled angle before them.
        const oldest = pushes[pushes.length - maxLiveHits].time
        pushes.splice(0, lowerBound(pushes, oldest - turnDuration) - 1)
      }
    }
    const arc = trajectory(index, centerAt(index, angle), radius).flight
    // Start at contact even if the input reaches us ahead of the speaker clock.
    arc.path = arc.path.slice(2)
    return arc
  }
  rig.prepare.push((events) => {
    pushes.length = 0
    const strikes = events.filter((n) => n.machine === 'kit')
    poses = compileTurns(strikes)
    launches = []
    for (const hit of strikes) {
      const index = hit.ordinal
      const point = arms.has(index) ? centerAt(index, poseAt(poses, hit.time)) : hit.lane.path[2].p
      const result = trajectory(index, point, hit.lane.radius)
      hit.travel = result.flight
      launches.push({ time: hit.time + result.flight.path[1].t, axis: result.axis })
    }
    launches.sort((a, b) => a.time - b.time)
  })
  rig.poses.push((time) => {
    const angle = angleAt(time)
    rotor.rotation.y = angle
    for (const index of rotors) {
      const lane = rig.lanes.kit[index]
      lane.pick = centerAt(index, angle)
    }
    const i = lowerBound(launches, time)
    const prev = launches[i - 1],
      next = launches[i]
    const direction = prev?.axis.clone() ?? rest.clone()
    if (next)
      direction.lerp(next.axis, smooth(Math.max(prev?.time ?? -1, next.time - 0.157), next.time, time))
    nozzle.quaternion.copy(barrel.quaternion).invert().multiply(aim(direction))
  })
  function trajectory(index: number, point: Vec, r: number) {
    const rear = index >= 4 && index <= 7,
      foot = index === 0
    const incoming = rear
      ? 0.65
      : foot
        ? 0.591
        : index === 2
          ? 0.76
          : index === 3
            ? 0.71
            : index === 10
              ? 0.888
              : index === 11
                ? 0.575
                : 0.659
    const gravity = index === 10 ? 28 : 27
    const axis = muzzle({ p: anchor, t: -incoming, gravity }, { p: point, t: 0 })
    const from = add(add(anchor, rest, 0.69), axis, 0.391)
    const time = foot ? 0.167 : rear ? 0.558 : index === 10 ? 0.259 : index < 4 ? 0.297 : 0.312
    const arc = flight(
      [
        { p: from, t: -incoming, gravity },
        { p: point, t: 0, gravity: rear ? 26 : foot ? 24 : 34 },
        { p: mouths[index], t: time },
      ],
      r,
    )
    return { flight: arc, axis }
  }
  function channel(index: number, point: Vec, r: number) {
    const hit = add(kit, point)
    const lane = trajectory(index, hit, r).flight
    if (arms.has(index)) {
      lane.fixture = fixture(index)
      lane.live = (time, velocity) => liveStrike(index, r, time, velocity)
    }
    rig.lanes.kit[index] = lane
    return lane
  }
  return { contact, fixture, surface, channel }
}
