// The live AudioWorklet has its own execution environment, so Vite emits it as
// a separate module. Convert that URL and the favicon into data URLs as well.
import { readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
const folder = 'dist/portable'
const index = join(folder, 'index.html')
let document = readFileSync(index, 'utf8')
for (const name of readdirSync(folder)) {
  const mime = /^processor-.*\.js$/.test(name)
    ? 'text/javascript'
    : name.endsWith('.svg')
      ? 'image/svg+xml'
      : null
  if (!mime) continue
  const encoded = readFileSync(join(folder, name)).toString('base64')
  const url = 'data:' + mime + ';base64,' + encoded
  document = document.replaceAll('./' + name, url).replaceAll(name, url)
  rmSync(join(folder, name))
}
if (/(?:(?:href|src)="\.\/)|processor-[\w-]+\.js/.test(document))
  throw Error('Portable build still links to external assets')
const licenses = readFileSync('public/NOTICES.txt', 'utf8')
document = document.replace(
  '</body>',
  () => '<script type="text/plain" id="notices">' + licenses + '</script>\n</body>',
)
writeFileSync(join(folder, 'Pipe Dream.html'), document)
rmSync(index)
console.log('Created dist/portable/Pipe Dream.html')
