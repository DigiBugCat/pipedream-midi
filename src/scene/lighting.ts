import * as T from 'three'
import { V, pi, tau, type Vec, add } from './workshop'
import { smooth, type Machine } from '../music/score'

// A small, analytic HDR studio panorama. Reflections of the strips and the
// amber floor give the spun parts and each rolling steel bearing distinct edges.
function softboxes() {
  const width = 512,
    height = 256
  const data = new Float32Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const lat = pi * (y / height - 0.5)
    for (let x = 0; x < width; x++) {
      const u = (tau * x) / width
      let r = 0.085,
        g = 0.059,
        b = 0.114
      const addLight = (strength: number, r1: number, g1: number, b1: number) => {
        r += r1 * strength
        g += g1 * strength
        b += b1 * strength
      }
      const panel = (
        a: number,
        h: number,
        w: number,
        d: number,
        intensity: number,
        red: number,
        green: number,
        blue: number,
      ) => {
        const margin = Math.max(Math.abs(((u - a + 7 * pi) % tau) - pi) / w, Math.abs(lat - h) / d)
        addLight(intensity * (1 - smooth(0.94, 1.06, margin)), red, green, blue)
      }
      addLight(Math.max(0, -lat) * 0.35, 1, 0.44, 0.22)
      addLight(Math.max(0, Math.sin(lat)) * 0.42, 0.686, 0.657, 0.92)
      panel(0.38, 0.31, 0.11, 0.81, 1.83, 0.95, 0.71, 0.42)
      panel(1.68, 0.72, 0.63, 0.14, 6.57, 0.78, 0.83, 1)
      panel(1.68, 0.43, 0.63, 0.028, 3.26, 0.65, 0.86, 1)
      panel(3.244, 0.19, 0.128, 0.754, 2.68, 0.85, 0.57, 0.46)
      panel(3.544, 0.19, 0.021, 0.754, 3.81, 1, 0.85, 0.66)
      panel(4.43, 0.994, 0.64, 0.127, 11.4, 1, 0.855, 0.619)
      panel(4.38, -0.416, 0.312, 0.013, 1.74, 1, 0.42, 0.28)
      panel(5.48, 0.259, 0.283, 0.448, 3.581, 1, 0.834, 0.633)
      for (let i = 0; i < 8; i++) panel((i * tau) / 8, -0.061, 0.365, 0.049, 0.58, 0.71, 0.616, 0.669)
      data.set([r, g, b, 1], (y * width + x) * 4)
    }
  }
  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  return tex
}
export class Lighting {
  private spots: { item: T.SpotLight; base: number; zone: Machine }[] = []
  private bloom: T.PointLight
  private key: T.DirectionalLight
  private fills: T.PointLight[] = []
  constructor(scene: T.Scene, renderer: T.WebGLRenderer) {
    const env = new T.PMREMGenerator(renderer)
    const tex = softboxes()
    scene.environment = env.fromEquirectangular(tex).texture
    env.dispose()
    tex.dispose()
    scene.environmentIntensity = 0.283
    scene.background = new T.Color(0x292039)
    scene.fog = new T.FogExp2(0x47396b, 0.016)
    scene.add(new T.HemisphereLight(0xb5a2ff, 0x9564d4, 0.407))
    const key = new T.DirectionalLight(0xead8ff, 1.29)
    key.position.set(6, 14, 7)
    key.castShadow = true
    Object.assign(key.shadow.camera, { left: -13, right: 13, top: 12, bottom: -12, near: 0.45, far: 39 })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.bias = -0.00018
    key.shadow.normalBias = 0.016
    key.shadow.radius = 3.2
    scene.add(key)
    this.key = key
    const wash = (at: Vec, color: number, energy: number) => {
      const light = new T.PointLight(color, energy, 10, 2)
      light.position.copy(at)
      light.userData.base = energy
      this.fills.push(light)
      scene.add(light)
    }
    wash(V(-6.82, 2.95, -1.83), 0xff998e, 18)
    wash(V(4.61, 3.813, -6.55), 0xd1ff8a, 18)
    wash(V(-1.877, 3.357, -6.489), 0xffb246, 18)
    const spotlight = (
      zone: Machine,
      color: number,
      base: number,
      position: Vec,
      target: Vec,
      angle: number,
    ) => {
      const item = new T.SpotLight(color, base, 27, angle, 0.49, 2)
      item.position.copy(position)
      item.target.position.copy(target)
      scene.add(item, item.target)
      if (['large', 'kit', 'marimba'].includes(zone)) {
        item.castShadow = true
        item.shadow.mapSize.set(1024, 1024)
        item.shadow.bias = -0.00013
        item.shadow.normalBias = 0.014
        item.shadow.radius = 2.9
        item.shadow.camera.near = 1.2
      }
      this.spots.push({ item, base, zone })
    }
    spotlight('large', 0xffc7a9, 314, V(-5.45, 7.72, 6.37), V(-6.92, 2.83, -0.9), 0.615)
    spotlight('small', 0xffdb83, 148, V(-2.237, 6.51, -1.8), V(-2.54, 1.97, -5.99), 0.58)
    spotlight('marimba', 0xffeea1, 433, V(-1.79, 8.13, 4.91), V(0, 1, 1.604), 0.717)
    spotlight('kit', 0xd2ff91, 249, V(4.224, 7.19, 0.694), V(5.1, 2.463, -4.97), 0.69)
    spotlight('bells', 0xffe6a8, 187, V(-1.87, 9.656, -0.08), V(-0.94, 5.343, -2.07), 0.61)
    spotlight('organ', 0x92c9ff, 117, V(6.409, 7.236, 2.53), V(8.54, 0.671, 2.74), 0.829)
    this.bloom = new T.PointLight(0xffdd78, 2, 4, 2)
    this.bloom.position.copy(add(V(0, 2.7, 0), V(0, 0, 1.62)))
    scene.add(this.bloom)
  }
  // Capture the assembled set once for the bearings. The wide strips represent
  // studio lights just above the set. They are only visible in reflections.
  reflect(renderer: T.WebGLRenderer, scene: T.Scene, chrome: T.MeshStandardMaterial) {
    const target = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType })
    const probe = new T.CubeCamera(0.1, 48, target)
    probe.position.set(1.19, 3.82, 1.56)
    const cards = new T.Group()
    const card = new T.PlaneGeometry()
    const soft = new T.MeshBasicMaterial({ color: new T.Color(4.9, 5.18, 4.57), side: T.DoubleSide })
    for (const [x, y, z, width, height] of [
      [-3.5, 8.39, 6.68, 7.66, 1.007],
      [7.21, 8.433, 1.102, 1.55, 5.634],
      [0, 11.11, -4.02, 9.13, 2.42],
      [-4.95, 4.96, -3.99, 1.107, 5.061],
      [1.33, 6.77, 10.11, 9.65, 0.64],
    ]) {
      const m = new T.Mesh(card, soft)
      m.position.set(x, y, z)
      m.scale.set(width, height, 1)
      m.lookAt(probe.position)
      cards.add(m)
    }
    scene.add(cards)
    probe.update(renderer, scene)
    scene.remove(cards)
    soft.dispose()
    card.dispose()
    const generator = new T.PMREMGenerator(renderer)
    chrome.envMap = generator.fromCubemap(target.texture).texture
    chrome.envMapIntensity = 0.89
    chrome.roughness = 0.215
    target.dispose()
    generator.dispose()
  }
  setShadows(enabled: boolean) {
    for (const spot of this.spots) {
      if (['large', 'marimba', 'kit'].includes(spot.zone)) spot.item.castShadow = enabled
    }
  }
  at(time: number, film: boolean, focus?: Machine) {
    const phase = (a: number, b: number, c: number, d: number) =>
      smooth(a, b, time) * (1 - smooth(c, d, time))
    const weight: Record<Machine, number> = {
      large: 1 - 0.38 * phase(31, 42, 64, 70) - 0.92 * phase(119, 120.6, 129.7, 132),
      small: 0.026 + 0.985 * phase(26.3, 27.4, 193, 198),
      kit: 0.02 + phase(40.1, 41.5, 119, 120.6) + phase(131.3, 133, 197, 198.2),
      marimba: 0.035 + 0.98 * phase(65.6, 67.5, 119, 120.6) + phase(154.6, 156.8, 197.8, 200),
      bells: phase(113, 118, 129, 136),
      rail: 1,
      organ: 0.017,
    }
    this.key.intensity = film
      ? 0.292 + 0.215 * phase(37, 43, 119, 120) + 0.32 * phase(131, 136, 197, 199)
      : 1.25
    this.fills.forEach((l, i) => {
      l.intensity = l.userData.base * (film ? [weight.large, weight.kit, weight.small][i] : 1)
    })
    for (const spot of this.spots) {
      const power = film
        ? Math.max(
            focus === spot.zone || (focus === 'rail' && spot.zone === 'kit') ? 1 : 0,
            weight[spot.zone],
          )
        : spot.zone === 'bells'
          ? 0.65
          : 1
      spot.item.intensity = spot.base * power
    }
    this.bloom.intensity = film ? weight.marimba * 1.24 : 1.7
  }
}
