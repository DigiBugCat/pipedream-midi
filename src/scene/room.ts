import { PlaneGeometry } from 'three'
import {
  Workshop,
  V,
  patina as P,
  up,
  forward,
  right,
  rot,
  pi,
  tau,
  polar,
  type Joint,
  type Vec,
  type Paint,
} from './workshop'

const width = 23.2,
  depth = 20.8
export function room(w: Workshop) {
  w.box(w.root, P.floor, V(0, -0.13, 1.584), V(width + 0.8, 0.26, depth + 0.8))
  w.place(w.root, new PlaneGeometry(width + 1, depth + 0.8), P.plaster, V(0, 14, 1.584), rot(pi / 2))
  function box(parent: Joint, at: Vec, size: number, face = false) {
    const b = w.joint(parent, at)
    w.box(b, P.iron, V(), V(size + 0.21, size * 1.24, 0.071), undefined, 0.025)
    w.box(b, P.plum, V(0, 0, 0.167), V(size, size, 0.364), undefined, 0.03)
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        w.cylinder(b, P.steel, V(x * size * 0.48, y * size * 0.552, 0.057), 0.044, 0.061, forward, 6)
      }
    if (!face) {
      w.box(b, P.ebony, V(0, 0, 0.349), V(size * 0.717, size * 0.683, 0.048))
      for (let i = -3; i <= 3; i++)
        w.box(b, P.iron, V(0, i * size * 0.088, 0.402), V(size * 0.75, 0.037, 0.092), rot(0.21))
    } else gauge(w, b, V(0, 0, 0.403), size * 0.43)
  }
  function wall(parent: Joint, span: number, main: boolean) {
    const edge = span * 0.5
    w.place(parent, new PlaneGeometry(span + 0.22, 14), P.plaster, V(0, 6.9, 0))
    w.box(parent, P.iron, V(0, 0.23, 0), V(span, 0.42, 0.28))
    for (const [height, r] of [
      [0.44, 0.124],
      [0.92, 0.192],
      [10.75, 0.213],
      [11.27, 0.147],
    ]) {
      w.cylinder(parent, P.plum, V(0, height, 0.226), r, span, right, 16)
      for (let i = -5; i <= 5; i++) {
        const x = i * 1.99
        w.cylinder(parent, P.iron, V(x, height, 0.226), r * 1.21, 0.154, right)
        w.cylinder(parent, P.steel, V(x + 0.066, height, 0.226), r * 1.23, 0.034, right)
      }
    }
    function conduit(p: Paint, path: number[][], radius = 0.089, z = 0.174) {
      const coords = path.map(([x, y]) => V(x, y, z))
      w.pipe(parent, p, coords, radius, Math.max(0.37, radius * 2.2))
      for (let i = 1; i < coords.length; i++) {
        const a = coords[i - 1],
          b = coords[i]
        if (a.distanceTo(b) < 2) continue
        const at = a.clone().lerp(b, 0.55)
        const axis = a.x === b.x ? up : right
        w.box(
          parent,
          P.iron,
          V(at.x, at.y, 0.043),
          axis === up ? V(0.495, 0.186, 0.086) : V(0.186, 0.495, 0.086),
        )
        w.cylinder(parent, P.steel, at, radius * 1.31, 0.124, axis, 16)
        for (const s of [-1, 1])
          w.cylinder(
            parent,
            P.nickel,
            V(at.x + axis.y * 0.196 * s, at.y + axis.x * 0.196 * s, 0.094),
            0.032,
            0.034,
            forward,
            6,
          )
      }
    }
    conduit(
      P.plum,
      [
        [-edge + 0.42, 0.17],
        [-edge + 0.42, 8.74],
        [-6.68, 8.74],
        [-6.68, 10.21],
        [-2.4, 10.21],
        [-2.4, 13.87],
      ],
      0.153,
      0.382,
    )
    conduit(
      P.violet,
      [
        [-edge + 0.17, 6.92],
        [-9.26, 6.92],
        [-9.26, 3.19],
        [-8.1, 3.19],
        [-8.1, 1.1],
        [-5.08, 1.1],
      ],
      0.127,
    )
    conduit(
      P.violet,
      [
        [-9.12, 9.89],
        [-9.12, 7.38],
        [-4.79, 7.38],
        [-4.79, 4.46],
        [-3.05, 4.46],
        [-3.05, 6.1],
        [-0.771, 6.1],
      ],
      0.11,
      0.224,
    )
    conduit(
      P.plum,
      [
        [-4.82, 9.82],
        [-1.6, 9.82],
        [-1.6, 8.422],
        [2.85, 8.422],
        [2.85, 11.1],
        [5.97, 11.1],
        [5.97, 13.82],
      ],
      0.133,
      0.261,
    )
    conduit(
      P.violet,
      [
        [-1.951, 0.512],
        [-1.951, 2.795],
        [0.19, 2.795],
        [0.19, 6.546],
        [1.61, 6.546],
        [1.61, 5.2],
        [4.421, 5.2],
      ],
      0.103,
    )
    conduit(
      P.plum,
      [
        [1.64, 0.39],
        [1.64, 3.199],
        [2.778, 3.199],
        [2.778, 4.681],
        [6.817, 4.681],
        [6.817, 7.137],
        [9.751, 7.137],
        [9.751, 11.7],
      ],
      0.119,
      0.339,
    )
    conduit(
      P.violet,
      [
        [5.17, 8.253],
        [5.17, 6.16],
        [8.19, 6.16],
        [8.19, 2.69],
        [edge, 2.69],
      ],
      0.085,
      0.153,
    )
    conduit(
      P.plum,
      [
        [edge - 0.51, 0.451],
        [edge - 0.51, 5.551],
        [edge - 0.82, 5.551],
        [edge - 0.82, 9.17],
        [edge - 2.8, 9.17],
        [edge - 2.8, 12.36],
      ],
      0.173,
      0.408,
    )
    if (!main) {
      conduit(
        P.plum,
        [
          [-8.33, 1.154],
          [-8.33, 4.08],
          [-6.74, 4.08],
          [-6.74, 5.931],
          [-5.771, 5.931],
          [-5.771, 2.01],
          [-3.697, 2.01],
        ],
        0.142,
        0.384,
      )
      conduit(
        P.violet,
        [
          [1.21, 7.51],
          [3.573, 7.51],
          [3.573, 9.39],
          [7.226, 9.39],
          [7.226, 13.8],
        ],
        0.171,
        0.47,
      )
    }
    for (const [x, y, s] of [
      [-8.136, 3.19, 0.45],
      [-6.32, 7.383, 0.607],
      [-3.051, 4.46, 0.51],
      [0.19, 4.9, 0.694],
      [4.453, 5.207, 0.581],
      [8.18, 6.14, 0.66],
      [5.16, 8.246, 0.713],
    ]) {
      box(parent, V(x, y, 0.113), s, y === 6.14)
    }
    for (const [x, y] of [
      [-5.08, 1.1],
      [-0.771, 6.1],
      [5.971, 10.38],
      [-4.82, 9.82],
      [1.21, 7.51],
      [-3.697, 2.01],
    ]) {
      w.box(parent, P.iron, V(x, y, 0.16), V(0.347, 0.42, 0.367), undefined, 0.035)
      w.cylinder(parent, P.steel, V(x, y, 0.35), 0.153, 0.094, forward, 8)
      w.cylinder(parent, P.plum, V(x, y, 0.406), 0.116, 0.026, forward, 12)
    }
    for (const x of [-edge + 0.9, edge - 0.92]) {
      const at = w.joint(parent, V(x, 7.292, 0.34))
      w.box(at, P.iron, V(), V(0.49, 1.142, 0.38), undefined, 0.027)
      w.cylinder(at, P.light, V(0, 0, 0.257), 0.17, 0.71)
      for (const side of [-1, 1]) w.cylinder(at, P.nickel, V(0, 0.412 * side, 0.257), 0.222, 0.117)
      for (let i = -2; i <= 2; i++) {
        const p = polar(0.208, (i * pi) / 6)
        w.cylinder(at, P.iron, V(p.x, 0, p.z + 0.257), 0.014, 0.784, up, 6)
      }
    }
  }
  wall(w.joint(w.root, V(0, 0, -8.82)), width, true)
  wall(w.joint(w.root, V(-width / 2, 0, 1.58), rot(0, pi / 2)), depth, false)
  wall(w.joint(w.root, V(width / 2, 0, 1.58), rot(0, -pi / 2)), depth, false)
  // The string rack sits in a shallow bay. Its two manifolds join the wall
  // plumbing, leaving the plaster clear behind the flying bearings.
  const bay = w.joint(w.root, V(-8.06, 0, -4.72))
  w.place(bay, new PlaneGeometry(7.08, 14), P.plaster, V(0, 6.93, 0))
  w.place(bay, new PlaneGeometry(4.13, 14), P.plaster, V(3.54, 6.93, -2.047), rot(0, pi / 2))
  for (const y of [0.38, 0.894, 10.737]) {
    w.pipe(
      bay,
      P.plum,
      [V(-3.61, y, 0.192), V(3.74, y, 0.192), V(3.74, y, -3.91)],
      y === 0.38 ? 0.131 : 0.18,
      0.46,
    )
  }
  for (const [x, y] of [
    [-0.82, 3.95],
    [3.35, 3.88],
  ]) {
    const elbow = x - 0.71
    const riser = x < 0 ? elbow - 0.771 : elbow + 0.56
    w.pipe(bay, P.pink, [V(x, y, 1.19), V(x, y, 0.251), V(elbow, y, 0.251)], 0.102, 0.364)
    w.box(bay, P.plum, V(elbow, y, 0.125), V(0.591, 0.582, 0.212), undefined, 0.029)
    w.box(bay, P.iron, V(elbow, y, 0.263), V(0.392, 0.416, 0.204), undefined, 0.042)
    w.pipe(
      bay,
      P.violet,
      [
        V(elbow, y, 0.226),
        V(riser, y, 0.226),
        V(riser, 6.9, 0.226),
        V(riser - 0.68, 7.6, 0.226),
        V(riser - 0.68, 14, 0.226),
      ],
      0.086,
      0.269,
    )
  }
  // Back wall and ceiling only face inwards so cameras may pull out for the wide shots.
  const rear = w.joint(w.root, V(0, 0, 11.98), rot(0, pi))
  w.place(rear, new PlaneGeometry(width, 14), P.plaster, V(0, 6.87, 0))
  w.cylinder(rear, P.plum, V(0, 0.26, 0.158), 0.164, width, right)
  // Floor feeds turn back toward the fountain. Couplings and stop valves make the
  // plumbing read at both the close-up and the high establishing camera.
  for (const sign of [1, -1]) {
    for (let i = 0; i < 6; i++) {
      const x = (4.17 + i * 0.553) * sign,
        z = 5.753 + i * 0.652
      const paint = [P.pipe, P.pipe, P.violet, P.ice, P.plum, P.pipe][i]
      w.pipe(
        w.root,
        paint,
        [
          V(x, -0.04, 3.995),
          V(x, 0.157, 4.09),
          V(x, 0.157, z),
          V(sign * 1.538, 0.157, z),
          V(sign * 1.538, 0.157, z + 0.22),
          V(sign * (0.74 + i * 0.292), 0.157, z + 0.22),
          V(sign * (0.74 + i * 0.292), 0.157, 11.862),
        ],
        0.119,
        0.378,
      )
      w.socket(w.root, paint, x, 3.995, 0.121)
      if (i % 2 === 0) stopValve(w, w.root, V(x, 0.207, z - 0.73), 0.204)
      if (i < 4) {
        w.pipe(
          w.root,
          paint,
          [
            V(sign * (2.796 + i * 0.348), -0.06, 4.632 - i * 0.223),
            V(sign * (2.796 + i * 0.348), 0.16, 4.632 - i * 0.223),
            V(sign * (2.796 + i * 0.348), 0.16, z - 0.208),
            V(x, 0.16, z - 0.208),
          ],
          0.108,
        )
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = -2.989 + i * 0.49
    w.pipe(
      w.root,
      i % 2 ? P.violet : P.pipe,
      [
        V(x, 0.163, -8.81),
        V(x, 0.163, -2.048 + i * 0.268),
        V(x + 0.292, 0.163, -1.767 + i * 0.268),
        V(x + 0.292, 0.163, 1.28),
      ],
      0.14,
      0.299,
    )
  }
  for (let i = 0; i < 3; i++) {
    const z = -6.79 + i * 0.424
    w.pipe(
      w.root,
      P.pipe,
      [
        V(-11.58, 0.13, z),
        V(-7.279, 0.13, z),
        V(-7.279, 0.13, z + 0.253),
        V(-5.311, 0.13, z + 0.253),
        V(-5.311, 0.13, -3.05),
        V(-5.311, -0.07, -3.05),
      ],
      0.124,
    )
  }
  for (const [x, z] of [
    [-9.64, -5.62],
    [-8.8, 7.93],
    [9.5, -1.26],
    [5.63, 9.34],
  ]) {
    const pump = w.joint(w.root, V(x, 0, z))
    w.box(pump, P.plum, V(0, 0.372, 0), V(1.254, 0.741, 1.143), undefined, 0.055)
    for (let i = -5; i <= 5; i++) w.box(pump, P.iron, V(0.089 * i, 0.755, 0), V(0.043, 0.021, 0.777))
    gauge(w, pump, V(0, 0.373, 0.578), 0.266)
    w.pipe(
      pump,
      P.violet,
      [
        V(0.343, 0.36, 0.144),
        V(1.17, 0.36, 0.144),
        V(1.17, 0.17, 0.144),
        V(1.17, 0.17, 1.548),
        V(1.17, -0.09, 1.548),
      ],
      0.133,
    )
    w.pipe(
      pump,
      P.plum,
      [
        V(-0.522, 0.33, 0.144),
        V(-0.993, 0.33, 0.144),
        V(-0.993, 0.183, 0.144),
        V(-0.993, 0.183, -1.181),
        V(-0.993, -0.07, -1.181),
      ],
      0.139,
    )
  }
}

function gauge(w: Workshop, parent: Joint, p: Vec, r: number) {
  const j = w.joint(parent, p)
  w.cylinder(j, P.iron, V(), r, 0.12, forward, 32)
  w.cylinder(j, P.head, V(0, 0, 0.064), r * 0.892, 0.021, forward, 32)
  w.rim(j, P.nickel, V(0, 0, 0.083), r * 0.91, r * 0.081, forward)
  for (let i = 0; i <= 14; i++) {
    const a = (i - 7) * 0.285
    w.box(
      j,
      i < 12 ? P.iron : P.deepPink,
      V(Math.sin(a) * r * 0.691, Math.cos(a) * r * 0.691, 0.078),
      V(r * 0.032, r * (i % 2 ? 0.114 : 0.193), 0.011),
      rot(0, 0, -a),
    )
  }
  w.rod(j, P.deepPink, V(-r * 0.16, -r * 0.15, 0.092), V(r * 0.397, r * 0.448, 0.092), r * 0.043, 6)
  w.cylinder(j, P.bronze, V(0, 0, 0.099), r * 0.117, 0.029, forward, 10)
}
function stopValve(w: Workshop, j: Joint, p: Vec, r: number) {
  const group = w.joint(j, p)
  w.cylinder(group, P.iron, V(), r * 0.88, r * 1.51, forward, 8)
  w.cylinder(group, P.steel, V(0, r * 0.67, 0), r * 0.372, r * 1.25)
  w.cylinder(group, P.nickel, V(0, r * 1.36, 0), r * 0.161, r * 0.67)
  const height = r * 1.81
  w.rim(group, P.deepPink, V(0, height, 0), r, r * 0.128)
  for (let i = 0; i < 5; i++)
    w.rod(group, P.copper, V(0, height, 0), polar(r, (i * tau) / 5, height), 0.014, 6)
  w.cylinder(group, P.bronze, V(0, height + 0.01, 0), r * 0.196, 0.063, up, 6)
}
