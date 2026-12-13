import { secondString as secondDelay, drumPad } from '../music/contacts'
import {
  Workshop,
  patina as P,
  V,
  add,
  direction,
  aim,
  up,
  forward,
  right,
  rot,
  tau,
  type Vec,
} from './workshop'
import { flight, muzzle, decay, type Rig } from './motion'

export const tripleX = -6.95,
  smallX = -2.59
export function triples(w: Workshop, rig: Rig, small = false) {
  const bank = rig.lanes[small ? 'small' : 'large']
  const root = w.root
  const paint = small ? P.butter : P.pink,
    trim = small ? P.corn : P.blush
  const n = small ? 4 : 13
  const s = small ? 0.87 : 1,
    x = small ? smallX : tripleX
  const first = small ? -6.55 : -3.15
  const step = small ? 0.69 : 0.67
  const lane = (i: number) => first + i * step
  const far = lane(0) - 0.54,
    near = lane(n - 1) + 0.54
  // One rigid upper rail contains the launch manifold. The return hoses run
  // under the drum heads, with a separate floor run for each course.
  for (const [dx, y] of [
    [-1.93, 3.95],
    [2.24, 3.88],
    [-1.2, 0.56],
    [0.54, 0.56],
  ]) {
    const col = x + dx * s
    const r = y > 2 ? 0.115 : 0.086
    w.pipe(
      root,
      paint,
      [
        V(col, 0.14, far - 0.22),
        V(col, y * s, far - 0.22),
        V(col, y * s, near + 0.22),
        V(col, 0.14, near + 0.22),
      ],
      r,
      0.4,
    )
    for (const z of [far - 0.22, near + 0.22]) {
      w.cylinder(root, P.iron, V(col, 0.065, z), r * 1.87, 0.13)
      w.cylinder(root, trim, V(col, 0.16, z), r * 1.43, 0.14)
    }
  }
  for (let i = 0; i < n; i++) {
    const pos = (dx: number, y: number, z = 0) => V(x + dx * s, y * s, lane(i) + z)
    const r = 0.113 * s,
      shot = pos(-1.49, 4.72),
      recovery = pos(-0.49, 1.096, 0.253)
    const rightLow = pos(0.59, 0.91),
      rightHigh = pos(2.24, 3.88)
    const leftLow = pos(-1.21, 0.91),
      leftHigh = pos(-1.93, 3.95)
    const pluckA = rightLow.clone().lerp(rightHigh, 0.47)
    const pluckB = leftLow.clone().lerp(leftHigh, 0.43)
    const pad = pos(0.22, 1.23, -0.094)
    const padNormal = V(-0.29, 0.96, 0.147).normalize()
    const path = [
      { t: small ? -0.69 : -0.778, p: shot, gravity: 23.5 },
      { t: 0, p: add(pluckA, V(-0.93, 0.36, 0), r), gravity: 27 },
      { t: secondDelay, p: add(pluckB, V(0.97, 0.24, 0), r), gravity: 17 },
      { t: drumPad, p: add(pad, padNormal, r), gravity: 28 },
      { t: 1.022, p: recovery },
    ]
    const channel = flight(path, r)
    bank.push(channel)
    const nozzle = muzzle(path[0], path[1])
    const start = w.funnel(root, trim, shot, nozzle, 0.265 * s)
    w.pipe(root, paint, [start, add(start, nozzle, -0.18), leftHigh], 0.133 * s, 0.13, false)
    w.cylinder(root, paint, leftHigh, 0.143, 0.32, forward)
    const tail = w.funnel(root, paint, recovery, V(0.24, 0.973, -0.134), 0.252 * s)
    w.pipe(
      root,
      paint,
      [
        tail,
        pos(-0.57, 0.24),
        pos(-1.68, 0.24),
        pos(-2.38, 0.24),
        pos(-2.38, 0.24, 0.32),
        pos(-3.08, 0.24, 0.32),
      ],
      0.116 * s,
      0.23,
    )
    w.pipe(
      root,
      paint,
      [
        pos(-3.08, 0.24, 0.32),
        pos(-3.32, 0.24, 0.32),
        pos(-3.32, 0.24, 0.13),
        pos(-3.5, 0.24, 0.13),
        pos(-3.5, -0.03, 0.13),
      ],
      0.114 * s,
      0.15,
      false,
    )

    w.socket(root, paint, x - 3.5 * s, lane(i) + 0.13, 0.118 * s)
    function makeString(low: Vec, high: Vec, at: Vec) {
      const dir = direction(low, high)
      const base = add(low, dir, 0.41 * s),
        tip = add(high, dir, -0.66 * s)
      for (const [a, b] of [
        [low, base],
        [high, tip],
      ]) {
        const u = direction(a, b)
        w.rod(root, paint, a, b, 0.078, 16)
        w.cylinder(root, trim, add(b, u, -0.063), 0.094, 0.073, u, 16)
        w.cylinder(root, P.bronze, b, 0.07, 0.061, u, 16)
        w.cylinder(root, P.brass, add(b, u, 0.037), 0.045, 0.046, u, 12)
      }
      const segments = 7
      const links = Array.from({ length: segments }, () => {
        const body = w.joint(root, V(), undefined, true)
        w.cylinder(body, P.gold, V(), 0.012 * s, 1, up, 8)
        return body
      })
      const rest = base.distanceTo(at) / base.distanceTo(tip)
      const vertex = (t: number, amp: number) => {
        const f = t < rest ? t / rest : (1 - t) / (1 - rest)
        return add(base.clone().lerp(tip, t), right, amp * f)
      }
      let last = NaN
      return (age: number, velocity: number) => {
        const heat = decay(age, 7) * velocity
        const amp = age > 1 ? 0 : heat * 0.095 * Math.sin(113 * age + 0.43)
        if (last === amp) return
        last = amp
        let a = base
        for (let k = 0; k < segments; k++) {
          const b = vertex((k + 1) / segments, amp),
            joint = links[k]
          joint.position.lerpVectors(a, b, 0.5)
          joint.quaternion.copy(aim(direction(a, b)))
          joint.scale.y = a.distanceTo(b) + 0.004
          joint.heat = heat
          a = b
        }
      }
    }
    const firstString = makeString(rightLow, rightHigh, pluckA)
    const secondString = makeString(leftLow, leftHigh, pluckB)
    for (const p of [leftLow, rightLow]) {
      w.pipe(
        root,
        paint,
        [
          p,
          add(p, up, -0.64 * s),
          add(p, up, -0.7 * s).add(V(-0.739 * s, 0, 0)),
          V(p.x - 0.739 * s, -0.018, p.z),
        ],
        0.089 * s,
        0.21,
        false,
      )
      w.socket(root, paint, p.x - 0.739 * s, p.z, 0.089 * s)
      w.cylinder(root, paint, p, 0.108, 0.15)
      w.cylinder(root, P.copper, add(p, up, -0.104), 0.108, 0.041)
    }
    const drum = w.joint(root, pad, aim(padNormal), true)
    w.cylinder(drum, paint, V(0, -0.099, 0), 0.291 * s, 0.188, up, 32)
    w.rim(drum, P.bronze, V(0, -0.154, 0), 0.289 * s, 0.018)
    w.cylinder(drum, P.rawhide, V(), 0.276 * s, 0.036, up, 32)
    w.rim(drum, trim, V(), 0.274 * s, 0.022)
    for (let k = 0; k < 6; k++) {
      w.cylinder(
        drum,
        P.nickel,
        V(0.29 * s * Math.cos((tau * k) / 6), -0.077, 0.29 * s * Math.sin((tau * k) / 6)),
        0.016,
        0.135,
        up,
        6,
      )
    }
    w.pipe(
      root,
      paint,
      [
        add(pad, padNormal, -0.13),
        pos(0.34, 0.88),
        pos(0.34, 0.38),
        pos(1.09, 0.38),
        pos(1.37, 0.38),
        pos(1.37, 0.11),
        pos(1.71, 0.11),
        pos(1.71, -0.04),
      ],
      0.106 * s,
      0.2,
    )
    w.socket(root, paint, x + 1.71 * s, lane(i), 0.12 * s)
    w.cylinder(root, P.bronze, pos(0.34, 0.62), 0.131, 0.13)
    channel.animate = firstString
    channel.echoes = [
      { delay: secondDelay, move: secondString },
      {
        delay: drumPad,
        move: (t, v) => {
          const ring = decay(t, 16) * v
          drum.heat = ring
          drum.position.copy(pad).addScaledVector(padNormal, -ring * (0.054 + 0.027 * Math.sin(61 * t)))
        },
      },
    ]
  }
  w.cylinder(root, paint, V(x + 1.372 * s, 0.13 * s, (near + far) / 2), 0.103 * s, near - far + 0.4, forward)
  w.cylinder(
    root,
    paint,
    V(x - 1.975 * s, 0.186 * s, (near + far) / 2),
    0.143 * s,
    near - far + 0.28,
    forward,
  )
  for (const z of [far - 0.3, near + 0.3]) {
    w.pipe(
      root,
      paint,
      [
        V(x - 3.075 * s, 0.15, z),
        V(x - 1.96, 0.15, z),
        V(x - 1.96, 0.15, z + 0.3),
        V(x + 0.62, 0.15, z + 0.3),
        V(x + 0.62, 0.15, z),
      ],
      0.113,
      0.19,
    )
  }
  w.cylinder(root, paint, V(x - 3.06 * s, 0.21, (far + near) / 2), 0.147, near - far + 0.34, forward)
  for (const z of [far, near]) w.box(root, P.iron, V(x + 0.37, 0.15, z), V(0.52, 0.3, 0.36), rot(), 0.025)
}
