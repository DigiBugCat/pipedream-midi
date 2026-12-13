import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const metalURL = new URL('../assets/alloy.jpg', import.meta.url).href
const woodURL = new URL('../assets/walnut.jpg', import.meta.url).href
const plasterURL = new URL('../assets/plaster.jpg', import.meta.url).href

export const pi = Math.PI,
  tau = pi * 2
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export type Vec = T.Vector3
export const up = V(0, 1, 0),
  forward = V(0, 0, 1),
  right = V(1, 0, 0)
export const aim = (v: Vec) => new T.Quaternion().setFromUnitVectors(up, v.clone().normalize())
export const rot = (x = 0, y = 0, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ'))
export const add = (a: Vec, b: Vec, n = 1) => a.clone().addScaledVector(b, n)
export const direction = (a: Vec, b: Vec) => b.clone().sub(a).normalize()
export const polar = (r: number, angle: number, y = 0) => V(r * Math.sin(angle), y, r * Math.cos(angle))
export type Paint = readonly [finish: Finish, color: number]
type Finish =
  | 'powder'
  | 'metal'
  | 'polish'
  | 'satin'
  | 'rubber'
  | 'felt'
  | 'skin'
  | 'wood'
  | 'floor'
  | 'wall'
  | 'black'
  | 'bulb'
  | 'chrome'
export const patina = {
  pink: ['powder', 0xd29c96],
  blush: ['powder', 0xf1b9a8],
  peach: ['powder', 0xfdad87],
  deepPink: ['metal', 0xab5142],
  butter: ['powder', 0xedc56a],
  corn: ['powder', 0xffda8b],
  mint: ['powder', 0xb1caac],
  porcelain: ['powder', 0xe1ebd6],
  ice: ['powder', 0xb9c9e0],
  violet: ['powder', 0x847c99],
  plum: ['powder', 0x60576f],
  iron: ['metal', 0x504a56],
  steel: ['metal', 0x9996a0],
  pipe: ['powder', 0xb1aeb8],
  aluminum: ['satin', 0xc2bec0],
  silver: ['polish', 0xe4e3dc],
  brass: ['polish', 0xe4b357],
  gold: ['polish', 0xe4cf5d],
  copper: ['satin', 0xb96139],
  bronze: ['metal', 0x9e6032],
  nickel: ['satin', 0xdac7ac],
  leather: ['felt', 0xeac3a8],
  head: ['felt', 0xc5bb97],
  skin: ['skin', 0xcde77d],
  rawhide: ['skin', 0xf3cfb2],
  ebony: ['rubber', 0x251c28],
  shadow: ['black', 0x160f17],
  walnut: ['wood', 0xc49b64],
  rosewood: ['wood', 0xac784c],
  floor: ['floor', 0xa7b285],
  plaster: ['wall', 0x79649d],
  light: ['bulb', 0xffb85e],
  chrome: ['chrome', 0xdfe3ed],
} as const satisfies Record<string, Paint>

// A darker, worn patch where the bearings repeatedly strike the drumhead.
// Use the cap UVs so wear follows each shell as it tilts back on impact.
function skinMap() {
  const n = 256
  const pixels = new Uint8Array(n * n * 4)
  let seed = 47
  for (let i = 0; i < n * n; i++) {
    const x = (2 * ((i % n) + 0.5)) / n - 1,
      y = (2 * (Math.floor(i / n) + 0.5)) / n - 1
    const radial = Math.hypot(x, y)
    const wear = Math.exp(-18 * (x * x + y * y))
    const rim = Math.max(0, radial - 0.76)
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const grain = (seed / 4294967296 - 0.5) * (8 + wear * 39)
    const v = 207 - 44 * wear - 364 * rim * rim + grain
    pixels.set([v, v, v, 255], 4 * i)
  }
  const map = new T.DataTexture(pixels, n, n)
  map.colorSpace = T.SRGBColorSpace
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export async function finishes() {
  const loader = new T.TextureLoader()
  const [alloy, wood, plaster] = await Promise.all(
    [metalURL, woodURL, plasterURL].map((url) => loader.loadAsync(url)),
  )
  for (const map of [alloy, wood, plaster]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 8
    map.colorSpace = T.SRGBColorSpace
  }
  const plank = wood.clone()
  plank.repeat.set(0.39, 0.043)
  plank.offset.set(0.13, 0.011)
  wood.repeat.set(3.1, 3.1)
  plaster.repeat.set(2, 1.15)
  const material = (metalness: number, roughness: number, map?: T.Texture, bump = 0, envMapIntensity = 1) =>
    new T.MeshStandardMaterial({
      metalness,
      roughness,
      envMapIntensity,
      ...(map ? { map } : {}),
      ...(bump ? { bumpMap: map, bumpScale: bump } : {}),
    })
  return {
    powder: material(0.21, 0.308, alloy, 0, 0.58),
    metal: material(0.74, 0.43, alloy, 0, 0.8),
    satin: material(0.78, 0.29, alloy, 0, 1.12),
    polish: material(0.83, 0.288, alloy, 0.003, 1.6),
    chrome: material(0.96, 0.12, undefined, 0, 1.4),
    rubber: material(0.02, 0.76),
    skin: material(0.041, 0.7, skinMap(), 0.006, 0.37),
    felt: material(0.02, 0.6, alloy, 0, 0.64),
    wood: material(0.06, 0.32, plank, 0.007, 0.78),
    floor: material(0.16, 0.46, wood, 0.035, 0.18),
    wall: material(0.03, 0.82, plaster, 0.009, 0.39),
    black: new T.MeshBasicMaterial({ color: 0x483645 }),
    bulb: new T.MeshBasicMaterial({ color: new T.Color(0.57, 0.47, 0.44) }),
  } satisfies Record<Finish, T.Material>
}
export type Materials = Awaited<ReturnType<typeof finishes>>
export class Joint extends T.Object3D {
  heat = 0
  moving = false
}
interface Placement {
  joint: Joint
  matrix: T.Matrix4
  color: T.Color
  geometry: T.BufferGeometry
  kind: Finish
}
const unit = V(1, 1, 1)
const none = new T.Quaternion()
const memo = new Map<string, T.BufferGeometry>()
function geometry(key: string, create: () => T.BufferGeometry) {
  if (!memo.has(key)) memo.set(key, create())
  return memo.get(key)!
}
// Sweep circular sections along a filleted centerline. Straight runs only
// get two rings. Carry the last tangent frame through bends to avoid twists.
function sweep(points: Vec[], r: number, corner: number, segments: number) {
  const line: Vec[] = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]
    const k = Math.min(corner, p.distanceTo(points[i - 1]) * 0.48, p.distanceTo(points[i + 1]) * 0.48)
    const a = add(p, direction(p, points[i - 1]), k),
      b = add(p, direction(p, points[i + 1]), k)
    const curve = new T.QuadraticBezierCurve3(a, p, b)
    for (let h = 0; h <= 6; h++) line.push(curve.getPoint(h / 6))
  }
  line.push(points.at(-1)!)
  const pos: number[] = [],
    norm: number[] = [],
    uv: number[] = [],
    index: number[] = []
  let u = right.clone(),
    distance = 0
  for (let j = 0; j < line.length; j++) {
    const t = direction(line[Math.max(0, j - 1)], line[Math.min(j + 1, line.length - 1)])
    if (j) distance += line[j].distanceTo(line[j - 1])
    if (Math.abs(t.dot(u)) > 0.99) u.copy(Math.abs(t.y) < 0.85 ? up : forward)
    const v = t.clone().cross(u).normalize()
    u = v.clone().cross(t).normalize()
    for (let i = 0; i <= segments; i++) {
      const a = (tau * i) / segments
      const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a))
      const p = add(line[j], n, r)
      pos.push(p.x, p.y, p.z)
      norm.push(n.x, n.y, n.z)
      uv.push(i / segments, distance / 2.3)
      if (i && j) {
        const z = j * (segments + 1) + i,
          prev = z - segments - 1
        index.push(prev - 1, prev, z, prev - 1, z, z - 1)
      }
    }
  }
  // Close both end faces, including unused branches of manifolds.
  for (const face of [0, line.length - 1]) {
    const offset = face * (segments + 1)
    for (let i = 1; i < segments - 1; i++) {
      if (face === 0) index.push(offset, offset + i + 1, offset + i)
      else index.push(offset, offset + i, offset + i + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}

// Assemble in local coordinates first. Only the joints remain in the transform
// tree, then thousands of collars, rivets and other repeat parts draw in batches.
export class Workshop {
  root = new Joint()
  private parts: Placement[] = []
  private updates: (() => void)[] = []

  joint(parent: Joint, position: Vec, orientation = none, moving = false) {
    const host = new Joint()
    host.position.copy(position)
    host.quaternion.copy(orientation)
    host.moving = moving || parent.moving
    parent.add(host)
    return host
  }
  place(
    joint: Joint,
    shape: T.BufferGeometry,
    paint: Paint,
    position: Vec,
    orientation = none,
    scale = unit,
  ) {
    const matrix = new T.Matrix4().compose(position, orientation, scale)
    this.parts.push({ joint, matrix, geometry: shape, color: new T.Color(paint[1]), kind: paint[0] })
  }
  box(j: Joint, p: Paint, center: Vec, dims: Vec, q = none, round = 0) {
    if (round > 0) {
      const { x, y, z } = dims
      this.place(
        j,
        geometry('box' + [x, y, z, round], () => new RoundedBoxGeometry(x, y, z, 1, round)),
        p,
        center,
        q,
      )
    } else
      this.place(
        j,
        geometry('box', () => new T.BoxGeometry()),
        p,
        center,
        q,
        dims,
      )
  }
  ball(j: Joint, p: Paint, center: Vec, r: number, quality = 12, scale = unit) {
    this.place(
      j,
      geometry('globe' + quality, () => new T.SphereGeometry(1, quality, Math.round(quality * 0.65))),
      p,
      center,
      none,
      scale.clone().multiplyScalar(r),
    )
  }
  cylinder(j: Joint, p: Paint, center: Vec, r: number, h: number, axis = up, segments = 20, ratio = 1) {
    this.place(
      j,
      geometry('can' + [segments, ratio], () => new T.CylinderGeometry(ratio, 1, 1, segments)),
      p,
      center,
      aim(axis),
      V(r, h, r),
    )
  }
  rod(j: Joint, p: Paint, from: Vec, to: Vec, r: number, segments = 12) {
    this.cylinder(j, p, from.clone().lerp(to, 0.5), r, from.distanceTo(to), direction(from, to), segments)
  }
  rim(j: Joint, p: Paint, center: Vec, r: number, width: number, axis = up, segments = 28) {
    const ratio = Number((width / r).toFixed(3))
    this.place(
      j,
      geometry('rim' + [ratio, segments], () => new T.TorusGeometry(1, ratio, 6, segments).rotateX(-pi / 2)),
      p,
      center,
      aim(axis),
      V(r, r, r),
    )
  }
  lathe(j: Joint, p: Paint, origin: Vec, profile: number[][], axis = up, scale = 1, segments = 32) {
    this.place(
      j,
      geometry(
        'turned' + JSON.stringify(profile) + segments,
        () =>
          new T.LatheGeometry(
            profile.map(([r, y]) => new T.Vector2(r, y)),
            segments,
          ),
      ),
      p,
      origin,
      aim(axis),
      V(scale, scale, scale),
    )
  }
  pipe(j: Joint, p: Paint, coords: Vec[], r = 0.12, bend = 0.31, sleeves = true) {
    const points = coords.filter((v, i) => !i || v.distanceTo(coords[i - 1]) > 1e-4)
    if (points.length < 2) return
    if (points.length === 2) this.rod(j, p, points[0], points[1], r, 16)
    else this.place(j, sweep(points, r, bend, r > 0.14 ? 16 : 12), p, V())
    if (!sleeves) return
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        d = direction(a, b),
        len = a.distanceTo(b)
      if (len < r * 3.2) continue
      const collar = Math.min(len * 0.28, bend + r * 0.64)
      for (const offset of len > r * 7 ? [collar, len - collar] : [len * 0.5]) {
        this.cylinder(j, p, add(a, d, offset), r * 1.12, r * 0.87, d, 16)
        this.cylinder(j, patina.iron, add(a, d, offset + 0.33 * r), r * 1.125, r * 0.082, d, 16)
      }
    }
  }
  socket(j: Joint, p: Paint, x: number, z: number, r: number) {
    this.cylinder(j, patina.iron, V(x, 0.037, z), r * 1.58, 0.069, up, 16)
    this.cylinder(j, p, V(x, 0.082, z), r * 1.29, 0.087, up, 16)
    this.cylinder(j, patina.nickel, V(x, 0.116, z), r * 1.265, 0.019, up, 16)
  }
  funnel(j: Joint, p: Paint, lip: Vec, axis: Vec, r: number) {
    // Coordinates describe the *inside* of the lip, not the throat. The ball
    // solver and the funnel mesh share this point.
    const d = axis.clone().normalize()
    this.lathe(
      j,
      p,
      lip,
      [
        [0.51, -2.42],
        [0.51, -1.79],
        [0.54, -1.52],
        [0.68, -0.92],
        [0.87, -0.35],
        [1, -0.03],
        [1, 0.01],
        [0.94, 0.02],
        [0.89, -0.12],
        [0.64, -0.84],
        [0.47, -1.58],
        [0.445, -2.31],
      ],
      d,
      r,
      28,
    )
    this.cylinder(j, patina.shadow, add(lip, d, -1.63 * r), 0.47 * r, 0.04 * r, d)
    this.cylinder(j, p, add(lip, d, -2.04 * r), r * 0.575, r * 0.4, d)
    this.cylinder(j, patina.iron, add(lip, d, -2.19 * r), r * 0.58, r * 0.06, d)
    this.rim(j, patina.nickel, lip, r * 0.978, r * 0.055, d)
    this.rim(j, p, add(lip, d, -1.56 * r), r * 0.53, r * 0.055, d, 20)
    return add(lip, d, -2.32 * r)
  }
  finish(scene: T.Scene, materials: Materials) {
    this.root.updateMatrixWorld(true)
    const groups = new Map<string, Placement[]>()
    for (const part of this.parts) {
      const k = part.kind + '-' + part.geometry.uuid
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k)!.push(part)
    }
    const spare = new Map<Finish, T.BufferGeometry[]>()
    const temp = new T.Matrix4()
    const glowing = new Map<Finish, T.MeshStandardMaterial>()
    for (const parts of groups.values()) {
      const { geometry: shape, kind } = parts[0]
      if (parts.length < 5 && !parts.some((p) => p.joint.moving)) {
        if (!spare.has(kind)) spare.set(kind, [])
        for (const p of parts) {
          const g = p.geometry.clone().applyMatrix4(temp.multiplyMatrices(p.joint.matrixWorld, p.matrix))
          const colors = new Float32Array(g.attributes.position.count * 3)
          for (let i = 0; i < colors.length; i += 3) p.color.toArray(colors, i)
          g.setAttribute('color', new T.BufferAttribute(colors, 3))
          spare.get(kind)!.push(g)
        }
        continue
      }
      const mesh = new T.InstancedMesh(shape, materials[kind], parts.length)
      mesh.name = kind
      mesh.castShadow = kind !== 'black' && kind !== 'bulb'
      mesh.receiveShadow = true
      const dynamic: number[] = []
      parts.forEach((p, i) => {
        mesh.setMatrixAt(i, temp.multiplyMatrices(p.joint.matrixWorld, p.matrix))
        mesh.setColorAt(i, p.color)
        if (p.joint.moving) dynamic.push(i)
      })
      if (dynamic.length) {
        mesh.frustumCulled = false
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        // Keep albedo in its physical range. An independent per-instance pulse
        // adds warm emission at impact without overdriving the metal BRDF.
        const reactive = new T.InstancedBufferAttribute(new Float32Array(parts.length), 1)
        reactive.setUsage(T.DynamicDrawUsage)
        const instanced = new T.BufferGeometry()
        for (const [name, attribute] of Object.entries(shape.attributes))
          instanced.setAttribute(name, attribute)
        instanced.setIndex(shape.index)
        instanced.setAttribute('impact', reactive)
        mesh.geometry = instanced
        const finish = materials[kind]
        if (finish instanceof T.MeshStandardMaterial) {
          if (!glowing.has(kind)) {
            const mat = finish.clone()
            mat.onBeforeCompile = (shader) => {
              shader.vertexShader =
                'attribute float impact; varying float pulse;\n' +
                shader.vertexShader.replace(
                  '#include <begin_vertex>',
                  '#include <begin_vertex>\n pulse = impact;',
                )
              shader.fragmentShader =
                'varying float pulse;\n' +
                shader.fragmentShader.replace(
                  '#include <emissivemap_fragment>',
                  '#include <emissivemap_fragment>\n totalEmissiveRadiance += pulse * vec3(1.59,1.14,0.37);',
                )
            }
            glowing.set(kind, mat)
          }
          mesh.material = glowing.get(kind)!
        }
        this.updates.push(() => {
          for (const i of dynamic) {
            const p = parts[i]
            mesh.setMatrixAt(i, temp.multiplyMatrices(p.joint.matrixWorld, p.matrix))
            reactive.setX(i, p.joint.heat)
          }
          mesh.instanceMatrix.needsUpdate = true
          reactive.needsUpdate = true
        })
      }
      scene.add(mesh)
    }
    for (const [kind, pieces] of spare) {
      const mat = materials[kind].clone()
      mat.vertexColors = true
      const hasFlat = pieces.some((p) => !p.index)
      const g = mergeGeometries(hasFlat ? pieces.map((p) => (p.index ? p.toNonIndexed() : p)) : pieces)
      const mesh = new T.Mesh(g, mat)
      mesh.name = kind
      mesh.castShadow = !['floor', 'wall', 'bulb', 'black'].includes(kind)
      mesh.receiveShadow = true
      scene.add(mesh)
    }
    this.parts = []
  }
  update() {
    this.root.updateMatrixWorld()
    for (const fn of this.updates) fn()
  }
}
