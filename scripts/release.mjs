// Builds the Windows installer and the latest.yml that installed copies read to update.
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
execSync('npx tauri build --bundles nsis', { stdio: 'inherit' })

const name = `PLETON-Setup-${version}.exe`
mkdirSync('dist-rust', { recursive: true })
copyFileSync(`src-tauri/target/release/bundle/nsis/PLETON_${version}_x64-setup.exe`, `dist-rust/${name}`)
const data = readFileSync(`dist-rust/${name}`)
const sha512 = createHash('sha512').update(data).digest('base64')
writeFileSync(
  'dist-rust/latest.yml',
  `version: ${version}
files:
  - url: ${name}
    sha512: ${sha512}
    size: ${data.length}
path: ${name}
sha512: ${sha512}
releaseDate: '${new Date().toISOString()}'
`
)
console.log(`dist-rust/${name} (${data.length} bytes) and dist-rust/latest.yml`)
