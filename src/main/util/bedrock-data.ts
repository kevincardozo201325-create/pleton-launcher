/* Locates the com.mojang folders of Minecraft: Bedrock Edition on Windows.
 * UWP builds keep everything inside the package folder. GDK builds (1.21.120 and later) keep packs
 * in a folder shared by every player and the worlds in one folder per signed-in player.
 */
import { createReadStream, createWriteStream } from 'fs'
import { access, readdir, rm } from 'fs/promises'
import { join, relative } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { Zip, ZipPassThrough } from 'fflate'

const COM_MOJANG = join('games', 'com.mojang')
/** ZIP files without ZIP64 records cannot reach 4 GB. */
const MAX_WORLD_BYTES = 0xf0000000

function pathExists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false)
}

export interface BedrockDataLocation {
  /** True when the game keeps the worlds in one folder per player. */
  perPlayerWorlds: boolean
  /** com.mojang folder that holds the packs. */
  contentPath: string
  worldRoots: string[]
}

export async function locateBedrockData(options: {
  appData: string
  localAppData: string
  packageFamilyName: string
  installLocation?: string
}): Promise<BedrockDataLocation> {
  const users = join(options.appData, 'Minecraft Bedrock', 'Users')
  const isGdk =
    (await pathExists(users)) ||
    (options.installLocation ? await pathExists(join(options.installLocation, 'MicrosoftGame.Config')) : false)
  if (!isGdk) {
    const contentPath = join(options.localAppData, 'Packages', options.packageFamilyName, 'LocalState', COM_MOJANG)
    return { perPlayerWorlds: false, contentPath, worldRoots: [join(contentPath, 'minecraftWorlds')] }
  }
  const players = await readdir(users, { withFileTypes: true }).catch(() => [])
  return {
    perPlayerWorlds: true,
    contentPath: join(users, 'Shared', COM_MOJANG),
    worldRoots: players
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(users, entry.name, COM_MOJANG, 'minecraftWorlds'))
  }
}

async function* worldFiles(root: string, dir = root): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* worldFiles(root, path)
    else if (entry.isFile()) yield path
  }
}

/** Packs a world folder as .mcworld without loading it in memory. */
export async function writeWorldArchive(source: string, target: string): Promise<void> {
  async function* archive(): AsyncGenerator<Uint8Array> {
    let pending: Uint8Array[] = []
    let failure: Error | null = null
    let total = 0
    const zip = new Zip((error, chunk) => {
      if (error) failure = error
      else pending.push(chunk)
    })
    const drain = function* (): Generator<Uint8Array> {
      if (failure) throw failure
      const chunks = pending
      pending = []
      yield* chunks
    }
    for await (const path of worldFiles(source)) {
      const file = new ZipPassThrough(relative(source, path).replace(/\\/g, '/'))
      zip.add(file)
      for await (const chunk of createReadStream(path)) {
        total += (chunk as Uint8Array).length
        if (total > MAX_WORLD_BYTES) throw new Error('The world is too large to import.')
        file.push(chunk as Uint8Array)
        yield* drain()
      }
      file.push(new Uint8Array(), true)
      yield* drain()
    }
    zip.end()
    yield* drain()
  }
  try {
    await pipeline(Readable.from(archive()), createWriteStream(target))
  } catch (error) {
    await rm(target, { force: true })
    throw error
  }
}
