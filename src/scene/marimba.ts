import { ExtrudeGeometry, Shape } from 'three'
import { Workshop, V, patina as P, forward, up, right, polar, tau, pi, add, rot } from './workshop'
import { flight, decay, ringOpening, type Rig, type Wheel } from './motion'

export const center = V(0, 0, 1.62)
export const barCount = 40
const accidental = (i: number) => [1, 3, 6, 8, 10].includes(i % 12)
// Each ivory key flares into its neighbors' empty space beyond the ends
// of the shorter ebony keys. This keeps the circular keyboard continuous.
const ivories = new Map<number, ExtrudeGeometry>()
function ivory(i: number) {
  const left = accidental((i + barCount - 1) % barCount)
  const right = accidental((i + 1) % barCount)
  const type = +left + 2 * +right
  if (!ivories.has(type)) {
    const half = (at: number, extend = false) =>
      Math.tan(((extend ? 1 : 0.5) * tau) / barCount) * (1.8 + at) - 0.021
    const shape = new Shape()
    const a = 1.302,
      b = 1.953
    shape.moveTo(-0.119, 0)
    shape.lineTo(0.119, 0)
    shape.lineTo(half(a), -a)
    if (right) shape.lineTo(half(a, true), -a)
    shape.lineTo(half(b, right), -b)
    shape.lineTo(-half(b, left), -b)
    shape.lineTo(-half(a, left), -a)
    if (left) shape.lineTo(-half(a), -a)
    shape.closePath()
    ivories.set(
      type,
      new ExtrudeGeometry(shape, {
        depth: 0.109,
        bevelThickness: 0.009,
        bevelSize: 0.009,
        bevelSegments: 2,
      }).rotateX(-pi / 2),
    )
  }
  return ivories.get(type)!
}
export function marimba(w: Workshop, rig: Rig) {
  const hub = w.joint(w.root, center)
  w.lathe(
    hub,
    P.pipe,
    V(),
    [
      [0.1, 0],
      [1.5, 0],
      [1.54, 0.08],
      [1.54, 0.27],
      [1.49, 0.33],
      [1.41, 0.36],
      [1.39, 0.62],
      [1.19, 0.67],
      [1.12, 0.84],
      [1.08, 1.02],
      [0.97, 1.1],
      [0.45, 1.24],
      [0.45, 1.44],
      [0, 1.44],
    ],
    up,
    1,
    72,
  )
  for (const [radius, y] of [
    [1.49, 0.32],
    [1.38, 0.55],
    [1.19, 0.66],
    [1.08, 0.94],
    [0.81, 1.19],
  ]) {
    w.rim(hub, P.iron, V(0, y, 0), radius, 0.044, up, 64)
    w.rim(hub, P.nickel, V(0, y + 0.05, 0), radius, 0.022, up, 64)
  }
  w.cylinder(hub, P.steel, V(0, 1.26, 0), 0.42, 0.51, up, 40)
  const lip = V(0, 2.39, 0)
  w.funnel(hub, P.porcelain, lip, up, 0.52)
  w.rim(hub, P.brass, V(0, 2.375, 0), 0.516, 0.021, up, 54)
  w.rim(hub, P.nickel, V(0, 2.095, 0), 0.426, 0.03, up, 48)
  for (let k = 0; k < 8; k++) {
    const theta = (tau * k) / 8
    w.rod(hub, P.nickel, polar(0.307, theta, 1.28), polar(0.444, theta, 2.115), 0.025)
    w.rod(hub, P.iron, polar(0.317, theta, 1.41), polar(0.386, theta, 1.81), 0.055, 8)
    w.ball(hub, P.brass, polar(0.444, theta, 2.108), 0.041)
    w.box(hub, P.nickel, polar(0.38, theta, 1.35), V(0.136, 0.37, 0.14), rot(0, theta), 0.019)
  }
  w.rim(hub, P.iron, V(0, 0.56, 0), 1.915, 0.114, up, 72)
  w.rim(hub, P.steel, V(0, 1.37, 0), 1.845, 0.078, up, 72)
  w.rim(hub, P.bronze, V(0, 1.52, 0), 1.843, 0.03, up, 72)
  w.rim(hub, P.violet, V(0, 0.24, 0), 4.21, 0.126, up, 96)
  // A linkage under each bar folds from the vertical cylinder into a sunburst.
  let open = 1
  const keys: { brass: ReturnType<typeof flight>; piano: ReturnType<typeof flight> }[] = []
  let surface: Wheel = 'vibraphone'
  rig.setWheel = (voice) => {
    surface = voice
    const enabled = voice === 'piano'
    for (let i = 0; i < keys.length; i++)
      rig.lanes.marimba[i].path = enabled ? keys[i].piano.path : keys[i].brass.path
  }
  rig.poses.push((t, film, focus) => {
    open = ringOpening(t, film && focus !== 'marimba')
  })
  for (let i = 0; i < barCount; i++) {
    const theta = (tau * i) / barCount
    const body = w.joint(hub, V(), rot(0, theta))
    const high = i % 2 === 1
    const pitch = i / (barCount - 1)
    const y = 1.82 + Number(high) * 0.078
    const length = 1.88 - 0.37 * pitch
    const height = 0.11,
      width = 0.19,
      hinge = 1.8
    const pivot = w.joint(body, V(0, y, hinge), undefined, true)
    const deck = w.joint(pivot, V(), undefined, true)
    w.box(deck, P.gold, V(0, 0, length / 2), V(width, height, length), undefined, 0.024)
    w.box(deck, P.brass, V(0, -0.042, length / 2), V(width + 0.012, 0.054, length - 0.02), undefined, 0.012)
    const wood = w.joint(pivot, V(), undefined, true)
    w.box(wood, P.rosewood, V(0, -0.014, length / 2), V(0.208, 0.138, length), undefined, 0.016)
    for (const z of [0.14, length - 0.14]) {
      w.cylinder(wood, P.ebony, V(0, 0.054, z), 0.026, 0.007, up, 12)
      w.cylinder(wood, P.nickel, V(0, 0.061, z), 0.009, 0.012, up, 8)
    }
    const black = accidental(i)
    const key = w.joint(pivot, V(), undefined, true)
    if (black) {
      w.box(key, P.ebony, V(0, 0.131, 0.627), V(0.223, 0.206, 1.242), undefined, 0.028)
      w.box(key, P.brass, V(0, 0.162, 1.231), V(0.209, 0.017, 0.044))
    } else {
      w.place(key, ivory(i), P.porcelain, V(0, 0.013, 0))
      if (i % 12 === 0) w.cylinder(key, P.brass, V(0, 0.135, 1.77), 0.036, 0.009, up, 16)
    }
    // Twin felt supports, grooved locating pins and brushed-steel fork.
    for (const z of [0.13, length - 0.16]) {
      w.rod(pivot, P.nickel, V(-0.124, -0.087, z), V(0.124, -0.087, z), 0.022, 8)
      for (const side of [-1, 1]) {
        w.cylinder(pivot, P.ebony, V(side * 0.072, -0.066, z), 0.021, 0.046)
        w.cylinder(pivot, P.steel, V(side * 0.112, -0.019, z), 0.014, 0.164, up, 8)
        w.ball(pivot, P.silver, V(side * 0.112, 0.055, z), 0.018, 8)
      }
    }
    w.box(pivot, P.steel, V(0, -0.144, length * 0.5), V(0.074, 0.127, length + 0.13))
    w.box(pivot, P.nickel, V(0, -0.074, length + 0.063), V(0.228, 0.198, 0.046))
    w.box(pivot, P.iron, V(0, -0.074, -0.069), V(0.19, 0.19, 0.06))
    w.rod(pivot, P.aluminum, V(0, -0.285, 0.13), V(0, -0.171, length - 0.066), 0.038)
    w.cylinder(pivot, P.bronze, V(0, -0.17, 0), 0.138, 0.191, right, 16)
    w.cylinder(pivot, P.brass, V(0, -0.17, 0), 0.07, 0.234, right, 10)
    w.cylinder(body, P.steel, V(0, 1.06, 1.812), 0.071, 1.35, up, 12)
    w.cylinder(body, P.nickel, V(0, 1.35, 1.812), 0.102, 0.27, up, 12)
    w.box(body, P.iron, V(0, 1.09, 1.196), V(0.106, 0.18, 0.832), rot(-0.27))
    w.pipe(
      body,
      P.steel,
      [V(0, 0.66, 1.8), V(0, 1.32, 1.26), V(0, 1.32, 0.69), V(0, 1.18, 0.63)],
      0.047,
      0.19,
      false,
    )
    w.box(body, P.aluminum, V(0, 1.029, 1.124), V(0.105, 0.65, 0.254), rot(-0.28), 0.015)
    w.cylinder(body, P.bronze, V(0, 0.46, 1.854), 0.138, 0.4, up, 12)
    w.rod(body, P.iron, V(0, 0.39, 1.84), V(0, 1, 1.125), 0.064)
    if (i % 5 === 0) {
      w.pipe(
        body,
        P.ice,
        [V(0, 1.08, 1.5), V(0, 0.2, 1.5), V(0, 0.2, 3.47), V(0.38, 0.2, 3.88), V(0.38, 0.2, 4.31)],
        0.143,
        0.4,
      )
      w.cylinder(body, P.violet, V(0, 0.21, 2.84), 0.198, 0.32, forward, 20)
    }
    const cup = V(0, 1.1 + (i % 2) * 0.09, 4.21)
    const tail = w.funnel(body, P.pipe, cup, V(0, 1, -0.31), 0.221)
    w.pipe(body, P.pipe, [tail, V(0, 0.28, 4.26), V(0, 0.18, 4.6), V(0, 0.18, 4.86)], 0.113, 0.23, false)
    w.cylinder(body, P.steel, V(0, 0.176, 4.87), 0.144, 0.16, forward, 16)
    if (i % 2 === 0) {
      w.pipe(
        body,
        P.pipe,
        [
          V(0, 0.18, 4.81),
          V(0, 0.18, 5.01),
          V(0.27, 0.18, 5.31),
          V(0.55, 0.18, 5.31),
          V(0.78, 0.18, 5.07),
          V(0.78, 0.18, 4.76),
        ],
        0.115,
        0.193,
        false,
      )
      w.cylinder(body, P.steel, V(0.43, 0.18, 5.31), 0.132, 0.138, right, 12)
    }
    const r = 0.118
    const hitPoint = add(center, polar(hinge + 0.333 * length, theta, y + 0.058 + r))
    const path = [
      { t: -0.905, p: V(0, lip.y, center.z), gravity: 33 },
      { t: 0, p: hitPoint, gravity: 32 },
      { t: 0.711, p: add(center, polar(cup.z, theta, cup.y)) },
    ]
    const channel = flight(path, r)
    const point = add(
      center,
      polar(hinge + (black ? 0.795 : 1.517), theta, 1.836 + (black ? 0.234 : 0.131) + r),
    )
    const piano = flight([path[0], { ...path[1], p: point }, path[2]], r)
    keys.push({ brass: { ...channel }, piano })
    channel.animate = (age, v, t, hold) => {
      const playingKeys = channel.path === piano.path
      deck.scale.setScalar(surface === 'vibraphone' ? 1 : 0.0001)
      wood.scale.setScalar(surface === 'marimba' ? 1 : 0.0001)
      key.scale.setScalar(playingKeys ? 1 : 0.0001)
      if (playingKeys) {
        const lever = age < hold ? 1 : decay(age - hold, 23)
        key.rotation.x = (1 - Math.exp(-100 * age)) * lever * 0.071
        key.heat = v * (0.58 * decay(age, 8) + 0.085 * lever)
      }
      const strength = decay(age, 11) * v
      const spread = Math.min(1, Math.max(0, (open - 0.035 * (1 + Math.sin(theta * 2))) * 1.08))
      // Tip the bars up around the strike point. The lip and the bar
      // stay put in world space while the supports finish opening.
      const tilt = playingKeys ? 0 : 0.102 * spread
      const angle = (1 - spread) * pi * 0.508 - tilt
      // Clear the neighboring keys before tilting them outward.
      pivot.position.y = playingKeys ? 1.836 : y + (1 - spread) * 0.43 - 0.333 * length * Math.sin(tilt)
      pivot.position.z = hinge + (1 - spread) * (0.22 + Number(high) * 0.19)
      pivot.rotation.x = angle + (1 - open) * Math.sin(t * 3 + i * 0.5) * 0.009
      const sounding = surface === 'marimba' ? wood : deck
      sounding.rotation.x = strength * 0.082 * Math.sin(age * 63)
      sounding.heat = decay(age, 8.1) * v * (surface === 'marimba' ? 0.68 : 1.32)
    }
    rig.lanes.marimba.push(channel)
  }
}
