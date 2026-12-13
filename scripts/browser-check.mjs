// Exercise the portable file, the web build under a subpath, or a deployed
// copy via PLAYER_URL. AudioWorklets fetch outside Playwright route mocks.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--mute-audio', '--enable-gpu'],
})
const errors = []
const site = process.argv.includes('--site')
  ? await preview({
      configFile: false,
      base: '/pipedream/',
      build: { outDir: 'dist/site' },
      preview: { host: '127.0.0.1', port: 0, open: false },
    })
  : null
const target =
  site?.resolvedUrls.local[0] || process.env.PLAYER_URL || pathToFileURL('dist/portable/Pipe Dream.html').href
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })
  const $ = (sel) => page.locator(sel)
  page.setDefaultTimeout(process.env.PLAYER_URL ? 60_000 : 20_000)
  page.on('console', (line) => {
    if (line.type() === 'error') errors.push(line.text().slice(0, 280))
  })
  page.on('pageerror', (err) => errors.push(err.message.slice(0, 280)))
  page.on('request', (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== new URL(target).origin)
      errors.push('External request: ' + req.url().slice(0, 120))
  })
  // A passive tap before the device output measures the Web Audio signal, so a
  // transport that advances silently cannot pass.
  await page.addInitScript(() => {
    window.peak = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (window.pan === null && this.buffer?.numberOfChannels === 2 && this.buffer.duration >= 1) {
        const db = (channel, a, b) => {
          const rate = this.buffer.sampleRate
          const samples = this.buffer
            .getChannelData(channel)
            .subarray(Math.round(a * rate), Math.round(b * rate))
          return 10 * Math.log10(1e-12 + samples.reduce((s, v) => s + v * v, 0))
        }
        window.pan = [
          [0.1, 0.45],
          [0.49, 0.66],
          [0.68, 0.83],
        ].map(([a, b]) => db(1, a, b) - db(0, a, b))
      }
      return start.apply(this, args)
    }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      if (args[0] instanceof AudioDestinationNode) {
        const analyser = this.context.createAnalyser()
        const values = new Float32Array(analyser.fftSize)
        connect.call(this, analyser)
        const sample = () => {
          if (this.context.state === 'closed') return
          analyser.getFloatTimeDomainData(values)
          for (const v of values) window.peak = Math.max(window.peak, Math.abs(v))
          requestAnimationFrame(sample)
        }
        sample()
      }
      return connect.apply(this, args)
    }
  })
  await page.goto(target)
  await $('#loading.done, #loading.failed').waitFor({ state: 'attached' })
  assert.equal(await $('#loading.failed').count(), 0)
  await $('#loading').waitFor({ state: 'hidden' })
  if (process.env.COVER_PNG) await page.screenshot({ path: process.env.COVER_PNG })
  assert.ok((await page.screenshot({ type: 'png' })).length > 150_000, 'WebGL should show a textured stage')
  const film = (await $('#artist').textContent()) === 'Animusic'
  if (site) {
    assert.equal(await $('#song').textContent(), 'Clockwork Overture')
    assert.equal(film, false)
  }
  const time = async () => Number(await $('#scrub').inputValue())
  const above = (t) => page.waitForFunction((t) => +document.querySelector('#scrub').value > t, t)
  const key = (k) => page.keyboard.press(k)
  const wake = async () => {
    await page.mouse.move(551, 61)
    await page.mouse.move(522, 91)
  }
  await $('#play').click()
  await above(0.15)
  await key('Space')
  assert.equal(await $('#play').getAttribute('aria-label'), 'Play')
  const box = await $('#scrub').boundingBox()
  await page.mouse.move(box.x + 7, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.47, box.y + box.height * 0.5, { steps: 4 })
  await page.mouse.up()
  const before = await time()
  assert.ok(Math.abs(before / Number(await $('#scrub').getAttribute('max')) - 0.47) < 0.02)
  await key('ArrowLeft')
  await page.waitForFunction(
    (t) => Math.abs(Number(document.querySelector('#scrub').value) - t) < 0.1,
    before - 10,
  )
  await key('5')
  assert.equal(await $('#view-label').textContent(), 'Vibraphone')
  if (film) {
    const seekTo = async (t) => {
      await $('#scrub').evaluate((el, seconds) => {
        el.value = String(seconds)
        el.dispatchEvent(new Event('input'))
      }, t)
      await page.waitForFunction(
        (seconds) => Math.abs(+document.getElementById('scrub').value - seconds) < 0.01,
        t,
      )
    }
    const compareBank = async (label) => {
      await $('#settings').click()
      await page.getByRole('button', { name: /MIDI sound bank/ }).click()
      await page.getByRole('button', { name: label, exact: true }).click()
      await page.waitForFunction(
        (name) => document.getElementById('toast').textContent.includes('MIDI bank · ' + name),
        label,
      )
    }
    const opening = async () => {
      await seekTo(2.7)
      await page.evaluate(() => {
        window.pan = null
      })
      await $('#play').click()
      await page.waitForFunction(() => window.pan !== null)
      const pan = await page.evaluate(() => window.pan)
      await $('#play').click()
      return pan
    }
    await seekTo(69.33)
    await key('b')
    assert.match(await $('#artist').textContent(), /MIDI reconstruction/)
    assert.ok(Math.abs((await time()) - 69.33) < 0.01)
    assert.equal(await $('#view-label').textContent(), 'Vibraphone')
    await key('b')
    assert.equal(await $('#artist').textContent(), 'Animusic')
    assert.ok(Math.abs((await time()) - 69.33) < 0.01)
    await $('#settings').click()
    await page.getByRole('button', { name: /Remix as MIDI/ }).click()
    assert.equal(await $('.channel').count(), 6)
    await $('#mix-panel .close-panel').click()
    const full = await opening()
    assert.ok(
      full[0] > 2 && full[1] < -2 && Math.abs(full[2]) < 2.2,
      'Workshop should play both strings and the center pad',
    )
    await compareBank('General MIDI')
    const plain = await opening()
    assert.ok(plain[0] > 1 && plain[1] > 1, 'plain MIDI must not play the second string')
    await compareBank('Workshop')
    const restored = await opening()
    assert.ok(Math.abs(restored[1] - full[1]) < 0.01, 'Workshop should restore its own sound')
    await key('b')
    await seekTo(69.33)
    await page.evaluate(() => (window.peak = 0))
  }
  await page.mouse.move(421, 260)
  await page.mouse.down()
  await page.mouse.move(562, 317, { steps: 3 })
  await page.mouse.up()
  assert.equal(await $('#view-label').textContent(), 'Free camera')
  await key('c')
  await $('#view').click()
  assert.equal(await $('#cameras .camera').count(), 8)
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#cameras img')].every((i) => i.complete && i.naturalWidth > 0),
  )
  await $('#cameras .camera').first().click()
  await $('#recenter').click()
  assert.equal(await $('#view-label').textContent(), 'Auto camera')
  await $('#mute').click()
  assert.equal(await $('#volume').inputValue(), '0')
  await $('#mute').click()
  assert.ok(Number(await $('#volume').inputValue()) > 0)
  await $('#rate').click()
  await $('#speed-select .menu-action')
    .getByText('0.75×', { exact: true })
    .or(page.getByRole('button', { name: '0.75×', exact: true }))
    .first()
    .click()
  assert.equal(await $('#rate').textContent(), '0.75×')
  await key(']')
  await $('#repeat').click()
  assert.equal(await $('#repeat').getAttribute('aria-pressed'), 'true')
  await key('l')
  await $('#file').setInputFiles({ name: 'empty.mid', mimeType: 'audio/midi', buffer: Buffer.alloc(8) })
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('MIDI'))
  assert.ok((await $('#toast').textContent()).includes('MIDI'))
  await $('#file').setInputFiles('public/Clockwork-Overture.mid')
  await page
    .waitForFunction(() => window.peak > 0.005)
    .catch(async (e) => {
      console.error(
        await page.evaluate(() => [
          document.title,
          document.querySelector('#elapsed').textContent,
          document.querySelector('#toast').textContent,
          window.peak,
        ]),
      )
      throw e
    })
  await above(1.1)
  await wake()
  await $('#play').click()
  await $('#mixer').click()
  assert.equal(await $('.channel').count(), 7)
  await $('.channel-solo').first().click()
  assert.equal(await $('.channel-solo').first().getAttribute('aria-pressed'), 'true')
  await $('.assign select').first().selectOption('0')
  await $('#mix-panel .close-panel').click()
  await key('5')
  assert.equal(await $('#view-label').textContent(), 'Piano wheel')
  await $('#live').click()
  await page.waitForFunction(() => document.querySelector('#live-strip').className === 'hud')
  // The selected view blends in over 682 ms. A point on the left gold bar
  // should play without a keyboard, then repeat on a different channel.
  await page.waitForTimeout(780)
  await page.evaluate(() => (window.peak = 0))
  await page.mouse.click(501, 432)
  await page.waitForFunction(() => window.peak > 0.01)
  await page.waitForTimeout(850)
  await page.evaluate(() => (window.peak = 0))
  await page.keyboard.down('a')
  await page
    .waitForFunction(() => window.peak > 0.005)
    .catch(async (e) => {
      console.error(
        await page.evaluate(() => [
          document.title,
          document.querySelector('#elapsed').textContent,
          document.querySelector('#toast').textContent,
          window.peak,
        ]),
      )
      throw e
    })
  await page.keyboard.up('a')
  await $('#live-strip select').selectOption('12')
  assert.equal(await $('#view-label').textContent(), 'Marimba')
  await $('#live-strip select').selectOption('11')
  assert.equal(await $('#view-label').textContent(), 'Vibraphone')
  await $('#live-strip select').selectOption('kit')
  await page.waitForTimeout(910)
  await page.evaluate(() => (window.peak = 0))
  await page.keyboard.press('s')
  await page.waitForFunction(() => window.peak > 0.02)
  await page.getByRole('button', { name: 'Done' }).click()
  await $('#settings').click()
  await page.getByRole('button', { name: 'Export video' }).click()
  await $('#movie input[type=number]').first().fill('1')
  await $('#movie input[type=number]').last().fill('1.65')
  await $('#movie select').first().selectOption('540')
  await $('#movie select').last().selectOption('60')
  const clip = page.waitForEvent('download', { timeout: 30000 })
  await page.getByRole('button', { name: 'Export video' }).click()
  const downloaded = await clip
  assert.ok(readFileSync(await downloaded.path()).length > 5000)
  await $('#movie').waitFor({ state: 'detached' })
  await page.setViewportSize({ width: 390, height: 844 })
  const fit = await page.evaluate(() =>
    ['open', 'live', 'settings', 'view', 'play', 'fullscreen'].every((id) => {
      const r = document.getElementById(id).getBoundingClientRect()
      return r.width > 0 && r.x >= 0 && r.right <= innerWidth && r.top > 0 && r.bottom <= innerHeight
    }),
  )
  assert.ok(fit, 'mobile controls fit')
  await $('#library').click()
  assert.ok((await $('.library-item').count()) >= 2)
  if (!film) {
    await $('.library-item').filter({ hasText: 'MIDI reconstruction' }).first().click()
    await above(0.1)
    await key('Space')
    assert.match(await $('#artist').textContent(), /MIDI reconstruction/)
    await $('#library').click()
  }
  await $('.library-item').first().click()
  await above(0.1)
  await key('Space')
  if (film) {
    await $('#settings').click()
    const saved = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Save MIDI cues' }).click()
    const bytes = readFileSync(await (await saved).path())
    assert.equal(bytes.subarray(0, 4).toString(), 'MThd')
  }
  await key('?')
  await page.getByRole('link', { name: 'Source and assets on GitHub' }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Browser checks passed for transport, seeking, cameras, MIDI import, mixer, playback, sound banks, live audio, downloads and mobile layout.',
  )
} finally {
  if (errors.length) console.error(errors.slice(0, 5))
  await browser.close()
  await site?.close()
}
