import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { extractZip } from '../src/main/util/archive.ts'
import { locateBedrockData, writeWorldArchive } from '../src/main/util/bedrock-data.ts'

const FAMILY = 'Microsoft.MinecraftUWP_8wekyb3d8bbwe'
let sandbox: string
let options: { appData: string; localAppData: string; packageFamilyName: string; installLocation: string }

beforeEach(async () => {
  sandbox = await mkdtemp(join(tmpdir(), 'pleton-bedrock-'))
  options = {
    appData: join(sandbox, 'Roaming'),
    localAppData: join(sandbox, 'Local'),
    packageFamilyName: FAMILY,
    installLocation: join(sandbox, 'game')
  }
  await mkdir(options.installLocation, { recursive: true })
})

afterEach(async () => {
  await rm(sandbox, { recursive: true, force: true })
})

test('UWP builds keep packs and worlds in the package folder', async () => {
  const root = join(options.localAppData, 'Packages', FAMILY, 'LocalState', 'games', 'com.mojang')
  assert.deepEqual(await locateBedrockData(options), {
    perPlayerWorlds: false,
    contentPath: root,
    worldRoots: [join(root, 'minecraftWorlds')]
  })
})

test('GDK builds share the packs and separate the worlds, even if the UWP folder remains', async () => {
  const users = join(options.appData, 'Minecraft Bedrock', 'Users')
  await mkdir(join(options.localAppData, 'Packages', FAMILY, 'LocalState', 'games', 'com.mojang'), { recursive: true })
  for (const name of ['111', '222', 'Shared']) await mkdir(join(users, name), { recursive: true })
  const data = await locateBedrockData(options)
  assert.equal(data.perPlayerWorlds, true)
  assert.equal(data.contentPath, join(users, 'Shared', 'games', 'com.mojang'))
  assert.deepEqual(
    data.worldRoots.sort(),
    ['111', '222', 'Shared'].map((name) => join(users, name, 'games', 'com.mojang', 'minecraftWorlds'))
  )
})

test('detects a GDK build that was never opened', async () => {
  await writeFile(join(options.installLocation, 'MicrosoftGame.Config'), '')
  const data = await locateBedrockData(options)
  assert.equal(data.perPlayerWorlds, true)
  assert.deepEqual(data.worldRoots, [])
})

test('a packed world extracts to the same files', async () => {
  const world = join(sandbox, 'world')
  const large = randomBytes(3_000_000)
  await mkdir(join(world, 'db'), { recursive: true })
  await writeFile(join(world, 'level.dat'), 'level')
  await writeFile(join(world, 'levelname.txt'), 'Mundo ñ')
  await writeFile(join(world, 'db', '000005.ldb'), large)
  await writeFile(join(world, 'db', 'LOCK'), '')
  await writeWorldArchive(world, join(sandbox, 'world.mcworld'))
  const out = join(sandbox, 'out')
  await extractZip(join(sandbox, 'world.mcworld'), out)
  assert.equal(await readFile(join(out, 'levelname.txt'), 'utf8'), 'Mundo ñ')
  assert.deepEqual(await readFile(join(out, 'db', '000005.ldb')), large)
  assert.equal((await readFile(join(out, 'db', 'LOCK'))).length, 0)
})
