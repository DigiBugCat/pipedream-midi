import { clamp, type Score } from '../music/score'
import type { Transport } from '../music/audio'
import envelope from '../music/wave.json'
import { $, input, clock } from './dom'

export class Timeline {
  private wave = $('wave')
  private seek = input('scrub')
  private resume = false
  private dragging = false
  private current?: Score
  constructor(
    private transport: Transport,
    private leaveCover: () => void,
  ) {
    new ResizeObserver(() => this.draw()).observe(this.wave)
    const hint = $('seek-hint')
    const show = (e: PointerEvent) => {
      const box = this.wave.getBoundingClientRect()
      const f = clamp((e.clientX - box.left) / box.width)
      hint.hidden = false
      hint.textContent = clock(f * this.transport.score.duration)
      hint.style.left = 100 * f + '%'
    }
    this.wave.onpointermove = show
    this.wave.onpointerleave = () => {
      hint.hidden = true
    }
    this.seek.onpointerdown = (e) => {
      show(e)
      this.resume = transport.playing
      this.dragging = true
      transport.pause()
      this.seek.setPointerCapture(e.pointerId)
    }
    this.seek.onlostpointercapture = () => {
      if (!this.dragging) return
      this.dragging = false
      hint.hidden = true
      if (this.resume) void transport.play()
    }
    this.seek.oninput = () => {
      this.leaveCover()
      this.transport.seek(+this.seek.value)
      this.update()
    }
    this.load()
  }
  load() {
    this.current = this.transport.score
    this.seek.max = String(this.current.duration)
    $('total').textContent = clock(this.current.duration)
    this.draw()
    this.update()
  }
  update() {
    const t = this.transport.time
    if (!this.dragging) this.seek.value = t.toFixed(3)
    this.seek.setAttribute('aria-valuetext', clock(t))
    this.wave.style.setProperty('--pct', (100 * t) / this.transport.score.duration + '%')
    if ($('elapsed').textContent !== clock(t)) $('elapsed').textContent = clock(t)
  }
  private draw() {
    const score = this.current
    if (!score) return
    const w = this.wave.clientWidth,
      h = this.wave.clientHeight
    if (w < 4 || !h) return
    const n = Math.floor(w / (w < 480 ? 3 : 4)),
      interval = w / n
    const levels = new Float32Array(n)
    if (score.kind === 'film') {
      envelope.forEach((x, i) => {
        const j = Math.floor((i * n) / envelope.length)
        levels[j] = Math.max(levels[j], x / 255)
      })
    } else {
      for (const note of score.notes) {
        const start = Math.floor((note.time / score.duration) * n)
        const release = Math.min(n - start, Math.ceil(((note.duration + 0.085) * n) / score.duration))
        for (let j = 0; j < release; j++) {
          const strength = note.velocity * (j === 0 ? 1 : 0.57) * (1 - j / release)
          levels[j + start] += 0.38 * strength
        }
      }
      const top = Math.max(
        0.26,
        ...Array.from(levels)
          .sort((a, b) => a - b)
          .slice(Math.floor(n * 0.99) - 1, Math.floor(n * 0.99)),
      )
      levels.forEach((v, k) => (levels[k] = Math.min(1, v / top) ** 0.51))
    }
    for (const id of ['unplayed', 'played']) {
      const canvas = $<HTMLCanvasElement>(id)
      const ctx = canvas.getContext('2d')!
      const dpr = window.devicePixelRatio || 1
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.scale(dpr, dpr)
      ctx.fillStyle = id === 'played' ? '#ffca70' : 'rgba(255,249,242,.59)'
      const bar = interval * 0.56
      for (let i = 0; i < n; i++) {
        const height = 2.4 + levels[i] * (h * 0.78 - 2)
        ctx.beginPath()
        ctx.roundRect(interval * (i + 0.5) - bar / 2, (h - height) / 2, bar, height, 1.5)
        ctx.fill()
      }
    }
  }
}
