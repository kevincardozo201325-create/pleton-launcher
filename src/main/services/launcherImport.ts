import { readdir, stat, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import type { ExternalLauncher, ExternalLauncherId, ExternalLauncherInstance } from '../../shared/types'

const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
const localAppData = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
const userProfile = process.env.USERPROFILE || homedir()

const launcherDefinitions: Array<{
  id: ExternalLauncherId
  name: string
  roots: string[]
  markers?: string[]
}> = [
  {
    id: 'kindyr', name: 'Kindyr Launcher',
    roots: [join(appData, 'com.kindyr.launcher', 'instances'), join(appData, 'KindyrLauncher', 'instances'), join(localAppData, 'KindyrLauncher', 'instances'), join(localAppData, 'KindyrLauncher', 'data', 'instances')],
    markers: [join(localAppData, 'KindyrLauncher', 'kindyr-prototype-app.exe'), join(localAppData, 'Programs', 'Kindyr Launcher', 'Kindyr Launcher.exe'), join(appData, 'com.kindyr.launcher')]
  },
  {
    id: 'minecraft', name: 'Minecraft Launcher',
    roots: [join(appData, '.minecraft')],
    markers: [join(appData, '.minecraft', 'launcher_profiles.json'), join(appData, '.minecraft', 'launcher_accounts.json')]
  },
  {
    id: 'modrinth', name: 'Modrinth App',
    roots: [join(appData, 'ModrinthApp', 'profiles'), join(appData, 'com.modrinth.theseus', 'profiles'), join(localAppData, 'ModrinthApp', 'profiles'), join(localAppData, 'com.modrinth.theseus', 'profiles')],
    markers: [join(appData, 'ModrinthApp'), join(appData, 'com.modrinth.theseus'), join(localAppData, 'ModrinthApp'), join(localAppData, 'com.modrinth.theseus')]
  },
  {
    id: 'curseforge', name: 'CurseForge',
    roots: [join(userProfile, 'curseforge', 'minecraft', 'Instances'), join(appData, 'CurseForge', 'Instances'), join(localAppData, 'CurseForge', 'Instances')],
    markers: [join(userProfile, 'curseforge', 'minecraft'), join(appData, 'CurseForge'), join(localAppData, 'CurseForge')]
  },
  {
    id: 'prism', name: 'Prism Launcher',
    roots: [join(appData, 'PrismLauncher', 'instances'), join(localAppData, 'PrismLauncher', 'instances')],
    markers: [join(appData, 'PrismLauncher'), join(localAppData, 'PrismLauncher')]
  },
  {
    id: 'multimc', name: 'MultiMC',
    roots: [join(appData, 'MultiMC', 'instances'), join(localAppData, 'MultiMC', 'instances')],
    markers: [join(appData, 'MultiMC'), join(localAppData, 'MultiMC')]
  },
  {
    id: 'gdlauncher', name: 'GDLauncher',
    roots: [join(appData, 'gdlauncher_next', 'instances'), join(appData, 'GDLauncher', 'instances'), join(localAppData, 'GDLauncher', 'instances')],
    markers: [join(appData, 'gdlauncher_next'), join(appData, 'GDLauncher'), join(localAppData, 'GDLauncher')]
  },
  {
    id: 'atlauncher', name: 'ATLauncher',
    roots: [join(appData, 'ATLauncher', 'instances'), join(localAppData, 'ATLauncher', 'instances')],
    markers: [join(appData, 'ATLauncher'), join(localAppData, 'ATLauncher')]
  },
  {
    id: 'technic', name: 'Technic Launcher',
    roots: [join(appData, '.technic', 'modpacks'), join(appData, 'Technic', 'modpacks'), join(localAppData, 'Technic', 'modpacks')],
    markers: [join(appData, '.technic'), join(appData, 'Technic'), join(localAppData, 'Technic')]
  }
]

async function isDirectory(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null))?.isDirectory() ?? false
}

async function exists(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null)) !== null
}

async function hasImportData(path: string): Promise<boolean> {
  const gamePath = await isDirectory(join(path, '.minecraft')) ? join(path, '.minecraft') : path
  const names = new Set((await readdir(gamePath).catch(() => [])).map((entry) => entry.toLowerCase()))
  if (names.has('instance.json') && await isDirectory(join(path, 'minecraft'))) return true
  if (['modrinth.index.json', 'minecraftinstance.json', 'manifest.json', 'mmc-pack.json'].some((name) => names.has(name))) return true
  return ['mods', 'saves', 'resourcepacks', 'shaderpacks', 'versions'].some((name) => names.has(name))
}

async function addCandidate(list: ExternalLauncherInstance[], path: string, name = basename(path)): Promise<void> {
  const normalized = resolve(path)
  if (!await isDirectory(normalized) || !await hasImportData(normalized) || list.some((entry) => entry.path.toLowerCase() === normalized.toLowerCase())) return
  try {
    const metadata = JSON.parse(await readFile(join(normalized, 'instance.json'), 'utf8')) as { name?: string }
    name = metadata.name?.trim() || name
  } catch { /* Most launchers don't use Kindyr's instance manifest. */ }
  list.push({ id: normalized, name, path: normalized })
}

async function scanInstanceRoot(root: string, list: ExternalLauncherInstance[], depth = 0): Promise<void> {
  if (!await isDirectory(root) || depth > 2) return
  if (await hasImportData(root)) {
    await addCandidate(list, root)
    return
  }
  const children = await readdir(root, { withFileTypes: true }).catch(() => [])
  for (const child of children) {
    if (!child.isDirectory() || child.name.startsWith('.')) continue
    const path = join(root, child.name)
    if (await hasImportData(path)) await addCandidate(list, path)
    else if (depth < 2 && ['instances', 'profiles', 'minecraft', 'data'].includes(child.name.toLowerCase())) {
      await scanInstanceRoot(path, list, depth + 1)
    }
  }
}

async function minecraftInstances(root: string): Promise<ExternalLauncherInstance[]> {
  const result: ExternalLauncherInstance[] = []
  if (!await isDirectory(root)) return result
  await addCandidate(result, root, 'Minecraft (carpeta principal)')
  try {
    const profiles = JSON.parse(await readFile(join(root, 'launcher_profiles.json'), 'utf8')) as {
      profiles?: Record<string, { name?: string; gameDir?: string }>
    }
    for (const profile of Object.values(profiles.profiles ?? {})) {
      if (profile.gameDir) {
        const gameDir = resolve(root, profile.gameDir)
        await addCandidate(result, gameDir, profile.name || basename(gameDir))
      }
    }
  } catch { /* The default game folder remains importable without launcher profile metadata. */ }
  return result
}

async function launcherInstances(id: ExternalLauncherId): Promise<ExternalLauncherInstance[]> {
  const definition = launcherDefinitions.find((entry) => entry.id === id)
  if (!definition) return []
  if (id === 'minecraft') return minecraftInstances(definition.roots[0])
  const found: ExternalLauncherInstance[] = []
  for (const root of definition.roots) await scanInstanceRoot(root, found)
  return found.sort((a, b) => a.name.localeCompare(b.name))
}

export async function listExternalLaunchers(): Promise<ExternalLauncher[]> {
  return Promise.all(launcherDefinitions.map(async (definition) => {
    const instances = await launcherInstances(definition.id)
    const installed = instances.length > 0 || Boolean(await Promise.all((definition.markers ?? []).map(exists)).then((values) => values.some(Boolean)))
    return { id: definition.id, name: definition.name, installed, instances }
  }))
}

export async function listExternalInstances(id: ExternalLauncherId): Promise<ExternalLauncherInstance[]> {
  if (!launcherDefinitions.some((entry) => entry.id === id)) throw new Error('Launcher externo no reconocido.')
  return launcherInstances(id)
}
