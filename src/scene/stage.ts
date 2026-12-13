import { usesFilmEdit } from '../music/film'
import { pickStrike } from './play'
import { Optics } from './optics'
import * as T from 'three'
import { smooth, type Machine, type Score } from '../music/score'
import { Workshop, finishes, type Vec, type Materials } from './workshop'
import { room } from './room'
import { marimba } from './marimba'
import { percussion } from './percussion'
import { triples } from './triples'
import { chimes, pipeOrgan } from './pipes'
import { Lighting } from './lighting'
import { makeRig, Motion } from './motion'

export type ViewPose = { eye: Vec; target: Vec; fov: number }
export class Stage {
  readonly renderer: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(40, 16 / 9, 0.065, 72)
  readonly light: Lighting
  readonly motion: Motion
  private film = false
  private optics?: Optics
  private full = true
  set cinematic(enabled: boolean) {
    if (enabled === this.full) return
    this.full = enabled
    this.light.setShadows(enabled)
  }
  get cinematic() {
    return this.full
  }
  focus?: Machine
  private workshop: Workshop
  static async create(canvas: HTMLCanvasElement) {
    return new Stage(canvas, await finishes())
  }
  private constructor(canvas: HTMLCanvasElement, materials: Materials) {
    const w = new Workshop()
    this.renderer = new T.WebGLRenderer({
      canvas,
      powerPreference: 'high-performance',
      antialias: true,
      alpha: false,
    })
    this.renderer.setClearColor(0x241f32)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.9
    if (this.renderer.extensions.has('EXT_color_buffer_float')) this.optics = new Optics(this.renderer)
    this.light = new Lighting(this.scene, this.renderer)
    const rig = makeRig()
    room(w)
    triples(w, rig)
    triples(w, rig, true)
    percussion(w, rig)
    marimba(w, rig)
    chimes(w, rig)
    pipeOrgan(w, rig)
    this.motion = new Motion(rig, this.scene, materials.chrome)
    this.workshop = w
    w.finish(this.scene, materials)
    this.motion.update(0)
    w.update()
    if (this.optics) this.light.reflect(this.renderer, this.scene, materials.chrome)
  }
  pick(x: number, y: number, keyboard: boolean) {
    const box = this.renderer.domElement.getBoundingClientRect()
    const point = new T.Vector2(((x - box.x) / box.width) * 2 - 1, 1 - ((y - box.y) / box.height) * 2)
    return pickStrike(this.motion.rig, this.camera, point, keyboard)
  }
  load(score: Score) {
    this.film = usesFilmEdit(score)
    this.motion.load(score)
  }
  resize(width: number, height: number, supersample = false) {
    this.renderer.setSize(Math.round(width), Math.round(height), false)
    this.optics?.resize(Math.round(width), Math.round(height), supersample)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }
  draw(time: number, pose: ViewPose, shutter = 0) {
    const sample = (fraction: number) => {
      const t = Math.max(0, time + shutter * fraction)
      this.motion.update(t, this.focus)
      this.light.at(t, this.film, this.focus)
      this.workshop.update()
    }
    const temporal = shutter > 0 && this.cinematic && this.optics
    if (!temporal) sample(0)
    const c = this.camera
    c.fov = pose.fov
    c.position.copy(pose.eye)
    c.lookAt(pose.target)
    c.updateProjectionMatrix()
    const fade = this.film && !this.focus ? smooth(0.072, 1.02, time) * (1 - smooth(199.5, 202.92, time)) : 1
    if (this.cinematic && this.optics)
      this.optics.draw(this.scene, c, pose.eye.distanceTo(pose.target), fade, temporal ? sample : undefined)
    else this.renderer.render(this.scene, c)
  }
}
