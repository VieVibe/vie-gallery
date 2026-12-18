// Make a portable copy of the public artwork for offline portfolio demos.
// Run from the repository root. Never replace the release build in dist/.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { build } from 'vite'

const repo = fileURLToPath(new URL('../', import.meta.url))
const root = join(repo, 'apps/gallery-viewer')
const prototype = process.argv.includes('--wing-prototype')
const target = join(repo, '.cache/artwork', prototype ? 'VIE-WingEditor.html' : 'VIE-Lightwing-Procedural.html')
const { output } = await build({
  mode: prototype ? 'wing-prototype' : 'production',
  root, base: './', configFile: false, envFile: false, publicDir: false,
  plugins: [vue()],
  define: { 'import.meta.env.VITE_VIEWER_DIAGNOSTICS': 'false', 'import.meta.env.VITE_PUBLIC_WING_EDITOR': JSON.stringify('false') },
  build: {
    write: false, modulePreload: false, cssCodeSplit: false, assetsInlineLimit: () => true,
    rollupOptions: { input: join(root, 'src/art/entry.ts'), output: { inlineDynamicImports: true } }
  }
})
const script = output.find(file => file.type === 'chunk' && file.isEntry)
const styles = output.find(file => file.type === 'asset' && file.fileName.endsWith('.css'))
if (!script || !styles || output.length !== 2) throw new Error('The offline artwork must contain only inline JS and CSS')
if (Object.keys(script.modules).some(path => /(?:\/gallery-admin\/public\/covers\/|\/src\/(?:albumEntry|api\/|plugins\/|core\/(?:AlbumResources|PhotoScene|TexturePool)\.|scenes\/PhotoInstances\.))/.test(path))) {
  throw new Error('Unexpected album dependency in the public artwork')
}
const shell = await readFile(join(root, 'index.html'), 'utf8')
const entry = '<script type="module" src="/src/main.ts"></script>'
if (!shell.includes(entry)) throw new Error('Missing viewer entry in index.html')
const html = shell
  .replace('</head>', () => '<style>' + styles.source + '</style></head>')
  .replace(entry, () => '<script type="module">' + script.code.replace(/<\/script/gi, '<\\/script') + '</script>')
await mkdir(dirname(target), { recursive: true })
await writeFile(target, html)
console.log('Offline artwork saved to', target)
