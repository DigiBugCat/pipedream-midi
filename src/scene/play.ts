import { Box3, Plane, Raycaster, Vector2, type PerspectiveCamera } from 'three'
import type { Machine } from '../music/score'
import { mod } from '../music/score'
import { center } from './marimba'
import { V, add, up, rot, tau, type Vec } from './workshop'
import type { Rig } from './motion'

// A small tolerance around thin strings makes them playable with a fingertip.
// Select the nearest instrument in front of the camera, not simply the nearest
// projected point. The angular gaps between keys also belong to their key.
export function pickStrike(rig: Rig, camera: PerspectiveCamera, screen: Vector2, piano: boolean) {
  const caster = new Raycaster()
  caster.setFromCamera(screen, camera)
  const ray = caster.ray
  let distance = Infinity
  let choice: { machine: Machine; pitch: number } | undefined
  function consider(machine: Machine, pitch: number, point: Vec) {
    const d = ray.origin.distanceTo(point)
    if (d < distance) {
      distance = d
      choice = { machine, pitch }
    }
  }
  const onDeck = ray.intersectPlane(new Plane(up, -1.925), V())
  if (onDeck) {
    const p = onDeck.clone().sub(center),
      r = Math.hypot(p.x, p.z)
    const n = rig.lanes.marimba.length
    const lane = mod(Math.round((Math.atan2(p.x, p.z) * n) / tau), n)
    if (r >= 1.706 && r <= (piano ? 3.81 : 3.745)) consider('marimba', lane + (piano ? 36 : 40), onDeck)
  }
  function testSegment(machine: Machine, pitch: number, a: Vec, b: Vec, r: number) {
    const contact = V()
    if (ray.distanceSqToSegment(a, b, contact) < r * r) consider(machine, pitch, contact)
  }
  for (const bank of ['large', 'small'] as const) {
    const lanes = rig.lanes[bank]
    lanes.forEach(({ path }, i) => {
      const pitch = bank === 'large' ? 28 + i : 58 + i
      const a = path[2].p,
        b = path[3].p,
        c = path[4].p
      const s = bank === 'large' ? 1 : 0.87
      testSegment(bank, pitch, add(a, V(-0.47, -1.07, 0), s), add(a, V(0.76, 1.04, 0), s), 0.214)
      testSegment(bank, pitch, add(b, V(0.12, -0.86, 0), s), add(b, V(-0.41, 1.04, 0), s), 0.202)
      testSegment(bank, pitch, add(c, up, -0.21), c, 0.267)
    })
  }
  rig.lanes.kit.forEach(({ path, radius, fixture }, i) => {
    const drumKeys = [36, 38, 41, 43, 45, 47, 48, 50, 42, 46, 49, 51, 56, 76, 77]
    const sizes = [0.91, 0.594, 0.77, 0.66, 0.55, 0.51, 0.435, 0.371, 0.4, 0.49, 0.86, 0.74]
    if (fixture) {
      // Test the moving surface in its own coordinates, including the wobble
      // after a hit. The bearing lands off-center on both cymbals.
      fixture.updateWorldMatrix(true, false)
      const local = ray.clone().applyMatrix4(fixture.matrixWorld.clone().invert())
      let hit
      if (i < 10) {
        hit = local.intersectPlane(new Plane(up, -0.025), V())
        if (hit && hit.length() > sizes[i]) return
      } else {
        const half = i === 12 ? V(0.19, 0.14, 0.36) : V(0.13, 0.09, i === 13 ? 0.36 : 0.41)
        hit = local.intersectBox(new Box3(half.clone().negate(), half), V())
      }
      if (hit) consider('kit', drumKeys[i], hit.applyMatrix4(fixture.matrixWorld))
      return
    }
    const p = path[2].p
    const angle = i === 0 ? 1.445 : i >= 4 && i <= 7 ? 0.75 : 0
    const normal = V(0, Math.cos(angle), Math.sin(angle))
    const origin = add(p, normal, -radius)
    if (i >= 8) origin.addScaledVector(V(0.36, 0, -0.32), sizes[i])
    const hit = ray.intersectPlane(new Plane().setFromNormalAndCoplanarPoint(normal, origin), V())
    if (hit && hit.distanceTo(origin) <= sizes[i]) consider('kit', drumKeys[i], hit)
  })
  rig.lanes.rail.forEach(({ path }, i) => {
    const p = add(path[2].p, up, -0.161)
    testSegment('rail', 49 + i, add(p, V(0, 0, -0.44)), add(p, V(0, 0, 0.44)), 0.154)
  })
  rig.lanes.bells.forEach(({ path }, i) => {
    const hit = add(path[2].p, V(0, 0, -0.239).applyQuaternion(rot(0, -0.28)))
    const length = 3.545 - 0.304 * i
    testSegment('bells', 72 + i, add(hit, up, -0.29 * length), add(hit, up, 0.71 * length), 0.165)
  })
  rig.lanes.organ.forEach(({ path }, i) => {
    const hit = path[2].p
    const length = 1.29 + (Math.abs(i - 7) / 7) ** 1.6 * 2.2
    testSegment('organ', 53 + i, add(hit, V(0.62, -0.1)), add(hit, V(0.62, length - 0.18)), 0.188)
    testSegment('organ', 53 + i, add(hit, V(0, -0.4)), hit, 0.197)
  })
  return choice
}
