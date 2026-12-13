import { Workshop, V, patina as P, up, add, rot, pi } from './workshop'
import { flight, muzzle, decay, chimeDrop, type Rig } from './motion'

export const bellPosition = V(-0.99, 7.54, -2.97)
export const organPosition = V(8.42, 0, 2.51)

export function chimes(w: Workshop, rig: Rig) {
  const hoist = w.joint(w.root, bellPosition, rot(0, -0.28), true)
  const at = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(rot(0, -0.28)).add(bellPosition)
  w.pipe(
    hoist,
    P.ice,
    [V(-1.58, 0.391, -0.335), V(1.72, 0.391, -0.335), V(2.1, 0.391, -0.335), V(2.1, 6.45, -0.335)],
    0.202,
    0.36,
  )
  w.cylinder(hoist, P.iron, V(2.1, 0.507, -0.335), 0.308, 1.34)
  for (const y of [-0.116, 0.058, 0.48, 1.15]) w.cylinder(hoist, P.brass, V(2.1, y, -0.335), 0.326, 0.053)
  w.cylinder(hoist, P.bronze, V(2.1, 0.539, -0.335), 0.418, 0.524, up, 32)
  w.rod(hoist, P.steel, V(-1.44, 0.396, -0.335), V(-1.44, 6.06, -0.335), 0.066)
  rig.poses.push((time, film, focus) => {
    const lift = 1 - chimeDrop(time, film && focus !== 'bells')
    hoist.position.y = bellPosition.y + 7.38 * lift + 5.25 * lift ** 5
  })
  // Keep the fountain's high register clear below the suspended chimes.
  // A bifurcated feed on either side pitches the bearings across the rack.
  const lip = (side: number) => V(side * 2.56, -2.432, 1.28)
  const cup = (side: number) => V(side * 1.96, -3.01, 1.33)
  for (const side of [-1, 1]) {
    const feed = lip(side),
      release = cup(side)
    const a = w.funnel(hoist, P.nickel, feed, V(-side * 0.419, 0.86, -0.225), 0.221)
    const b = w.funnel(hoist, P.bronze, release, V(-side * 0.318, 0.896, -0.286), 0.216)
    w.pipe(
      hoist,
      P.steel,
      [
        a,
        V(side * 2.933, -3.057, 1.45),
        V(side * 2.933, -3.057, -0.387),
        V(side * 2.933, 0.39, -0.387),
        V(side * 1.39, 0.39, -0.33),
      ],
      0.108,
      0.282,
    )
    w.pipe(
      hoist,
      P.nickel,
      [b, V(side * 2.216, -3.541, 1.517), V(side * 2.94, -3.541, 1.517), V(side * 2.94, -3.062, 1.447)],
      0.102,
      0.189,
    )
    w.cylinder(hoist, P.bronze, V(side * 2.933, -3.061, 1.45), 0.154, 0.223, up, 16)
  }
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * 0.358
    const length = 3.545 - 0.304 * i
    w.pipe(hoist, P.pipe, [V(x, 0.39, -0.335), V(x, 0.39, 0), V(x, -0.055, 0)], 0.123, 0.29, false)
    w.cylinder(hoist, P.nickel, V(x, 0.02, 0), 0.138, 0.117)
    w.rod(hoist, P.steel, V(x, 0, 0), V(x, -0.204, 0), 0.039)
    const tube = w.joint(hoist, V(x, -0.19, 0), undefined, true)
    w.lathe(tube, P.gold, V(), [
      [0.105, -length + 0.68],
      [0.105, -length],
      [0.128, -length],
      [0.13, -length + 0.021],
      [0.13, -0.025],
      [0.127, 0],
      [0.024, 0],
    ])
    w.cylinder(tube, P.shadow, V(0, -length + 0.353, 0), 0.112, 0.021)
    for (const y of [-0.09, -length + 0.046]) {
      w.cylinder(tube, P.brass, V(0, y, 0), 0.132, 0.046)
      w.rim(tube, P.bronze, V(0, y + 0.03, 0), 0.131, 0.005)
    }
    const hit = at(x, -0.19 - length * 0.71, 0.239)
    const side = i < 4 ? -1 : 1,
      p = lip(side),
      q = cup(side)
    const from = at(p.x, p.y, p.z),
      drain = at(q.x, q.y, q.z)
    const nodes = [
      { t: -0.672, p: from, gravity: 19 },
      { t: 0, p: hit, gravity: 21 },
      { t: 0.478, p: drain },
    ]
    const lane = flight(nodes, 0.109)
    lane.animate = (age, v) => {
      tube.rotation.x = decay(age, 3.2) * v * Math.sin(age * 19) * 0.084
      tube.rotation.z = decay(age, 2.5) * v * Math.sin(age * 12) * 0.022
      tube.heat = decay(age, 5.4) * v
    }
    rig.lanes.bells.push(lane)
  }
}

// A new voice for brass, reeds and organ stops. Tuned flue pipes telescope
// out of a shared wind chest and stay open for the duration of the MIDI note.
export function pipeOrgan(w: Workshop, rig: Rig) {
  const group = w.joint(w.root, organPosition, rot(0, -pi / 2))
  const chest = w.joint(group, V(), undefined, true)
  const at = (x: number, y: number, z: number) => add(organPosition, V(-z, y, x))
  const n = 15
  w.box(group, P.iron, V(0, 0.18, 0), V(6.5, 0.36, 1.2), undefined, 0.055)
  w.box(group, P.violet, V(0, 0.526, 0), V(6.37, 0.66, 1.055), undefined, 0.062)
  for (const z of [0.469, -0.468]) {
    for (const y of [0.34, 0.825]) w.rod(group, P.nickel, V(-3.23, y, z), V(3.23, y, z), 0.062)
  }
  w.pipe(
    group,
    P.pipe,
    [V(3.3, 0.1, 0.28), V(3.3, 1.172, 0.28), V(-3.32, 1.172, 0.28), V(-3.32, 0.1, 0.28)],
    0.151,
    0.394,
  )
  rig.poses.push((t, film, focus) => {
    chest.scale.y = film && focus !== 'organ' ? 0.16 : 1
    chest.position.y = (1 - chest.scale.y) * 0.89 + 0.005 * Math.sin(t * 2)
  })
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.408,
      y = 1.48,
      length = 1.29 + Math.abs((i - 7) / 7) ** 1.6 * 2.2
    const p = i % 2 ? P.nickel : P.aluminum
    const key = w.joint(chest, V(x, y, 0), undefined, true)
    const piston = w.joint(chest, V(x, y, 0.62), undefined, true)
    w.cylinder(chest, P.bronze, V(x, 0.97, 0), 0.179, 0.691)
    w.cylinder(chest, P.brass, V(x, 1.29, 0), 0.203, 0.082)
    w.cylinder(key, p, V(0, length / 2, 0), 0.155, length, up, 28)
    w.rim(key, P.brass, V(0, length, 0), 0.163, 0.021)
    w.cylinder(key, P.shadow, V(0, length + 0.002, 0), 0.144, 0.01)
    w.box(key, P.ebony, V(0, 0.34, 0.142), V(0.148, 0.232, 0.028))
    w.box(key, P.brass, V(0, 0.433, 0.157), V(0.164, 0.09, 0.037), rot(-0.29))
    for (const h of [0.095, 0.154, length - 0.132]) w.rim(key, P.gold, V(0, h, 0), 0.161, 0.012, up, 20)
    w.cylinder(piston, P.gold, V(), 0.177, 0.087, up, 24)
    w.cylinder(piston, P.porcelain, V(0, -0.206, 0), 0.102, 0.331)
    w.pipe(group, P.mint, [V(x, 1.246, 0.622), V(x, 0.764, 0.622), V(x, 0.764, 0.161)], 0.118, 0.187, false)
    const contact = at(x, y + 0.15, 0.62)
    const pipe = at(x, 1.026, 1.94),
      returnPipe = at(x, 0.811, 1.11)
    const nodes = [
      { t: -0.718, p: pipe, gravity: 26 },
      { t: 0, p: contact, gravity: 28 },
      { t: 0.415, p: returnPipe },
    ]
    const axis = muzzle(nodes[0], nodes[1]).applyQuaternion(rot(0, pi / 2))
    for (const [lip, normal] of [
      [V(x, 1.026, 1.94), axis],
      [V(x, 0.811, 1.11), V(0, 1, -0.225)],
    ]) {
      const stem = w.funnel(group, P.mint, lip, normal, 0.184)
      w.pipe(group, P.mint, [stem, V(x, 0.163, stem.z), V(x, 0.163, 0.39)], 0.091, 0.214, false)
    }
    const lane = flight(nodes, 0.107)
    lane.animate = (age, v, _t, hold) => {
      const open = (age < hold ? 1 : decay(age - hold, 8)) * Math.min(1, age * 14)
      key.position.y = y + 0.241 * open * v
      piston.position.y = y - 0.124 * open * v
      piston.heat = decay(age, 8) * v
      key.heat = 0.14 * open * v
    }
    rig.lanes.organ.push(lane)
  }
}
