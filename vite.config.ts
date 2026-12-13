import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Workers Static Assets accepts at most 25 MiB per file. Keep the original
// SoundFont intact in development and in the self-contained offline build.
function generalUser(split: boolean): Plugin {
  const id = 'virtual:general-user'
  return {
    name: 'general-user-soundfont',
    resolveId(source) {
      if (source === id) return '\0' + id
    },
    load(source) {
      if (source !== '\0' + id) return
      if (!split) return "import url from 'generaluser/GeneralUser.sf2?url'; export default [url]"
      const bank = readFileSync(createRequire(import.meta.url).resolve('generaluser/GeneralUser.sf2'))
      const size = 16 * 1024 * 1024
      const urls: string[] = []
      for (let start = 0; start < bank.length; start += size) {
        const ref = this.emitFile({
          type: 'asset',
          name: 'GeneralUser-' + urls.length + '.bin',
          source: bank.subarray(start, start + size),
        })
        urls.push('import.meta.ROLLUP_FILE_URL_' + ref)
      }
      return 'export default [' + urls.join(',') + ']'
    },
  }
}

export default defineConfig(({ mode, command }) => {
  const portable = mode === 'portable'
  const recording = command === 'serve' && mode === 'development'
  const media = (file: string, mime: string) => {
    const path = 'public/' + file
    if (!existsSync(path)) return ''
    if (!portable) return './' + file
    return 'data:' + mime + ';base64,' + readFileSync(path).toString('base64')
  }
  return {
    base: './',
    define: {
      __PERFORMANCE_URL__: JSON.stringify(recording ? media('performance.m4a', 'audio/mp4') : ''),
      __COMPOSITION_URL__: JSON.stringify(media('Clockwork-Overture.mid', 'audio/midi')),
    },
    plugins: [
      generalUser(command === 'build' && !portable),
      portable && viteSingleFile({ inlinePattern: ['index-*.js', '*.css'] }),
      {
        name: 'public-files',
        generateBundle() {
          if (portable) return
          this.emitFile({
            type: 'asset',
            fileName: 'player.webp',
            source: readFileSync('assets/player.webp'),
          })
          for (const fileName of ['Clockwork-Overture.mid', 'NOTICES.txt']) {
            this.emitFile({ type: 'asset', fileName, source: readFileSync('public/' + fileName) })
          }
        },
      },
    ],
    server: { host: '127.0.0.1', port: 5188 },
    worker: { format: 'iife' },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1700,
      outDir: portable ? 'dist/portable' : 'dist/site',
      copyPublicDir: false,
      reportCompressedSize: !portable,
    },
  }
})
