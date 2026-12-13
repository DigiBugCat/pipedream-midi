// Headless entry point for the same WebGL player and browser encoder as the UI.
// Input and output are local files. No dev server or external network required.
import { chromium } from 'playwright'
import { parseArgs } from 'node:util'
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buffer } from 'node:stream/consumers'

const { values: opts } = parseArgs({
  options: {
    midi: { type: 'string' },
    remix: { type: 'boolean' },
    bank: { type: 'string', default: 'workshop' },
    out: { type: 'string' },
    camera: { type: 'string', default: 'auto' },
    height: { type: 'string', default: '1080' },
    fps: { type: 'string', default: '60' },
    start: { type: 'string', default: '0' },
    end: { type: 'string' },
    force: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
})
if (opts.help || !opts.out) {
  console.log(
    'npm run render -- --out movie.mp4 [--midi song.mid|- | --remix] [--bank workshop|general] [--start 0] [--end 10] [--fps 24|30|60] [--height 540|720|1080|1440|2160] [--camera auto|overview|large|small|kit|vibraphone|marimba|piano|bells|rail|organ] [--force]',
  )
  process.exit(opts.help ? 0 : 1)
}
const index = resolve('dist/portable/Pipe Dream.html')
if (!existsSync(index)) throw Error('Run npm run portable first.')
if (!['540', '720', '1080', '1440', '2160'].includes(opts.height) || !['24', '30', '60'].includes(opts.fps))
  throw Error('Unsupported height or frame rate.')
const views = ['auto', 'overview', 'large', 'small', 'kit', 'marimba', 'bells', 'rail', 'organ']
// The instrument on the central wheel follows the patch in the score.
const camera = ['piano', 'vibraphone'].includes(opts.camera) ? 'marimba' : opts.camera
if (!views.includes(camera)) throw Error('Unknown camera. Choose ' + views.join(', ') + '.')
if (existsSync(opts.out) && !opts.force)
  throw Error('The output file exists. Choose a new path or pass --force.')
if (opts.remix && opts.midi) throw Error('Use --remix or --midi separately.')
if (!['workshop', 'general'].includes(opts.bank)) throw Error('Choose --bank workshop or --bank general.')
const midi = opts.midi
  ? {
      name: opts.midi === '-' ? 'From stdin.mid' : basename(opts.midi),
      mimeType: 'audio/midi',
      buffer: opts.midi === '-' ? await buffer(process.stdin) : await readFile(opts.midi),
    }
  : undefined

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-gpu', '--mute-audio', '--disable-background-timer-throttling'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, acceptDownloads: true })
  page.setDefaultTimeout(30000)
  page.on('pageerror', (error) => console.error(error.message.slice(0, 256)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 256))
  })
  await page.goto(pathToFileURL(index).href)
  const $ = (name) => page.locator(name)
  await $('#loading.done, #loading.failed').waitFor({ state: 'attached' })
  if (await $('#loading.failed').count()) throw Error(await $('#loading').innerText())
  if (opts.remix) {
    if ((await $('#artist').textContent()) === 'Animusic') await page.keyboard.press('b')
    else {
      await $('#library').click()
      await $('.library-item').filter({ hasText: 'MIDI reconstruction' }).click()
      await $('#play').click()
    }
    await page.waitForFunction(() =>
      document.querySelector('#artist').textContent.includes('MIDI reconstruction'),
    )
  }
  if (midi) {
    await $('#file').setInputFiles(midi)
    await page.waitForFunction(
      () => document.querySelector('#play').ariaLabel === 'Pause' || !document.querySelector('#toast').hidden,
    )
    if (await $('#toast').isVisible()) throw Error(await $('#toast').innerText())
    await $('#play').click()
  }
  if (opts.bank === 'general') {
    await $('#settings').click()
    await page.getByRole('button', { name: /MIDI sound bank/ }).click()
    await page.getByRole('button', { name: 'General MIDI', exact: true }).click()
    await page.waitForFunction(() =>
      document.querySelector('#toast').textContent.includes('MIDI bank · General MIDI'),
    )
  }
  if (camera !== 'auto') await page.keyboard.press(String(views.indexOf(camera)))
  await $('#settings').click()
  await page.getByRole('button', { name: 'Export video' }).click()
  const duration = Number(await $('#movie input[type=number]').last().getAttribute('max'))
  const start = Number(opts.start),
    end = Number(opts.end ?? duration)
  if (!Number.isFinite(start + end) || start < 0 || end > duration + 0.0001 || start >= end)
    throw Error('Choose a valid range within 0–' + duration + ' seconds.')
  await $('#movie input[type=number]').first().fill(String(start))
  await $('#movie input[type=number]').last().fill(String(end))
  await $('#movie select').first().selectOption(opts.height)
  await $('#movie select').last().selectOption(opts.fps)
  const clock = Date.now()
  console.log(
    'Rendering',
    (await $('#song').innerText()) + (opts.remix ? ' MIDI remix' : ''),
    start + '–' + end + 's',
    opts.height + 'p' + opts.fps,
    opts.camera,
  )
  await page.exposeFunction('onProgress', (n) =>
    console.log(n + '% · ' + ((Date.now() - clock) / 1000).toFixed(1) + 's'),
  )
  await page.evaluate(() => {
    const meter = document.querySelector('#movie progress')
    let done = 0
    new MutationObserver(() => {
      const percent = 10 * Math.floor(meter.value * 10)
      if (percent > done) {
        done = percent
        window.onProgress(percent)
      }
    }).observe(meter, { attributes: true, attributeFilter: ['value'] })
  })
  const downloaded = page.waitForEvent('download', { timeout: 0 })
  const error = new Promise((_, reject) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') reject(Error(msg.text().slice(0, 512)))
    })
    page.on('crash', () => reject(Error('Browser crashed while rendering.')))
  })
  await page.getByRole('button', { name: 'Export video' }).click()
  const result = await Promise.race([downloaded, error])
  const extension = result.suggestedFilename().split('.').pop()
  const out = opts.out.replace(/\.(webm|mp4)$/i, '') + '.' + extension
  if (existsSync(out) && !opts.force) throw Error('The output already exists at ' + out)
  await mkdir(dirname(resolve(out)), { recursive: true })
  await result.saveAs(out)
  console.log(resolve(out))
} finally {
  await browser.close()
}
