import type { Stage } from '../scene/stage'
import { type Camera } from '../scene/camera'
import type { Transport } from '../music/audio'
import { action, node, clock, failure, saveBlob, notify } from './dom'
import type { Panels } from './panels'

export function exportPanel(
  panels: Panels,
  transport: Transport,
  filmURL: string,
  camera: Camera,
  stage: Stage,
  restore: () => void,
  cameraLabel: string,
) {
  panels.open('settings', 'center', 'Export video', 'movie', (body) => {
    const score = transport.score
    const duration = score.duration
    const summary = node('div', 'export-summary')
    summary.append(node('strong', '', score.title), node('span', '', cameraLabel + ' · ' + clock(duration)))
    const grid = node('div', 'export-grid')
    function field(title: string, control: HTMLElement) {
      const label = node('label')
      label.append(node('span', '', title), control)
      grid.append(label)
    }
    const size = node('select'),
      rate = node('select')
    for (const n of [540, 720, 1080, 1440, 2160])
      size.add(new Option(n + 'p' + (n === 2160 ? ' · 4K' : ''), String(n), false, n === 1080))
    for (const n of [24, 30, 60]) rate.add(new Option(n + ' fps', String(n), false, n === 30))
    field('Resolution', size)
    field('Frame rate', rate)
    function timeField(title: string, v: number) {
      const el = node('input')
      el.type = 'number'
      el.min = '0'
      el.max = duration.toFixed(3)
      el.step = '.001'
      el.value = Number(v.toFixed(3)).toString()
      field(title + ' (sec)', el)
      return el
    }
    const start = timeField('From', 0),
      end = timeField('To', duration)
    const trims = node('div', 'spread')
    const whole = node('button', 'text-button', 'Full track')
    whole.onclick = () => {
      start.value = '0'
      end.value = Number(duration.toFixed(3)).toString()
    }
    const selection = node('button', 'text-button', '10s from playhead')
    selection.onclick = () => {
      const from = Math.max(0, Math.min(Math.floor(transport.time * 100) / 100, duration - 10))
      start.value = from.toFixed(2)
      end.value = (Math.floor(Math.min(duration, from + 10) * 100) / 100).toString()
    }
    trims.append(whole, selection)
    const blur = node('label', 'toggle-blur')
    const shutter = node('input')
    shutter.type = 'checkbox'
    shutter.checked = true
    blur.append(shutter, node('span', '', 'Motion blur and edge smoothing'))
    const text = node(
      'p',
      'caption',
      'Saves a 16:9 movie with stereo sound at normal speed. Keep this tab open while it renders.',
    )
    const progress = node('progress')
    progress.max = 1
    progress.value = 0
    progress.hidden = true
    const ctl = action('Export video', 'export', render, 'pill primary fill')
    const abort = node('button', 'pill glass fill', 'Cancel')
    abort.hidden = true
    body.append(summary, grid, trims, blur, text, progress, ctl, abort)
    async function render() {
      const from = +start.value,
        to = Math.min(+end.value, duration)
      if (
        !start.value ||
        !end.value ||
        !Number.isFinite(from + to) ||
        from < 0 ||
        to - from < 1 / +rate.value ||
        to > duration
      ) {
        notify('Choose a start and end at least one frame apart.')
        return
      }
      const controller = new AbortController()
      const was = transport.playing
      transport.pause()
      panels.locked = true
      camera.disabled = true
      body.parentElement!.querySelector('button')!.hidden = true
      grid.hidden = ctl.hidden = trims.hidden = blur.hidden = true
      abort.hidden = progress.hidden = false
      abort.onclick = () => controller.abort()
      const height = +size.value
      text.textContent = 'Preparing the audio…'
      try {
        const { renderMovie } = await import('../export')
        stage.cinematic = true
        stage.resize((height * 16) / 9, height, shutter.checked)
        const { blob, extension } = await renderMovie({
          score,
          filmURL,
          canvas: stage.renderer.domElement,
          draw: (t) =>
            stage.draw(t, camera.pose(t, 16 / 9, false, true), shutter.checked ? 0.49 / +rate.value : 0),
          fps: +rate.value,
          start: from,
          end: to,
          signal: controller.signal,
          onProgress: (f) => {
            const value = Math.floor(f * 100)
            if (text.dataset.percent !== String(value)) {
              text.dataset.percent = String(value)
              text.textContent = 'Rendering ' + size.value + 'p at ' + rate.value + ' fps · ' + value + '%'
              progress.value = f
            }
          },
        })
        saveBlob(blob, score.title + '.' + extension)
        notify('Video ready · ' + (blob.size / 1048576).toFixed(1) + ' MB')
      } catch (e) {
        if (controller.signal.aborted) notify('Export cancelled.')
        else failure(e)
      } finally {
        camera.disabled = false
        panels.locked = false
        panels.close()
        restore()
        if (was) void transport.play()
      }
    }
  })
}
