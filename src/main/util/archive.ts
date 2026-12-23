/* ZIP extraction for downloaded and user-supplied archives. Treats every entry as untrusted. */
import { createWriteStream } from 'fs'
import { mkdir, realpath, rm } from 'fs/promises'
import { dirname, isAbsolute, join, relative, sep } from 'path'
import { Transform } from 'stream'
import { pipeline } from 'stream/promises'
import { createInflateRaw } from 'zlib'
import { open, openEntryReadStream, walkEntriesGenerator } from '@xmcl/unzip'

type ZipFile = Awaited<ReturnType<typeof open>>
type Entry = Parameters<typeof openEntryReadStream>[1]

const FILE_TYPE_MASK = 0o170000
const DIRECTORY = 0o040000
const SYMBOLIC_LINK = 0o120000
const DOS_DIRECTORY = 0x10

function entryType(entry: Entry): 'file' | 'directory' | 'link' {
  const type = (entry.externalFileAttributes >>> 16) & FILE_TYPE_MASK
  if (type === SYMBOLIC_LINK) return 'link'
  if (type === DIRECTORY || entry.fileName.endsWith('/')) return 'directory'
  const madeByDos = entry.versionMadeBy >>> 8 === 0
  return madeByDos && (entry.externalFileAttributes & DOS_DIRECTORY) !== 0 ? 'directory' : 'file'
}

function entrySegments(fileName: string): string[] {
  const segments = fileName.split(/[/\\]/).filter((segment) => segment !== '' && segment !== '.')
  const unsafe =
    /^[/\\]/.test(fileName) ||
    // Drive letters and NTFS alternate data streams.
    /[:\0]/.test(fileName) ||
    // Windows ignores trailing dots and spaces, so ".. " can also mean "..".
    segments.some((segment) => /^[. ]+$/.test(segment))
  if (unsafe) throw new Error(`Unsafe archive entry: ${fileName}`)
  return segments
}

async function writeEntry(zip: ZipFile, entry: Entry, destination: string): Promise<void> {
  let written = 0
  const checkSize = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      written += chunk.length
      if (written > entry.uncompressedSize) done(new Error(`Archive entry exceeds its declared size: ${entry.fileName}`))
      else done(null, chunk)
    },
    flush(done) {
      if (written === entry.uncompressedSize) done()
      else done(new Error(`Archive entry does not match its declared size: ${entry.fileName}`))
    }
  })
  // "wx" never follows or reuses something that is already at the destination.
  const output = createWriteStream(destination, { flags: 'wx' })
  if (entry.compressionMethod === 0) {
    await pipeline(await openEntryReadStream(zip, entry), checkSize, output)
    return
  }
  // Inflate here: yauzl's own decompressed stream never settles when an entry is corrupt.
  const compressed = await openEntryReadStream(zip, entry, { decompress: false, decrypt: null, start: null, end: null })
  await pipeline(compressed, createInflateRaw(), checkSize, output)
}

/**
 * Extracts a ZIP into `target`, creating it if needed. Rejects symbolic links and any entry
 * that would land outside `target`. A rejected archive can leave earlier entries behind.
 */
export async function extractZip(archivePath: string, target: string): Promise<void> {
  await mkdir(target, { recursive: true })
  const root = await realpath(target)
  const checked = new Set<string>()

  const ensureInside = async (directory: string, fileName: string): Promise<void> => {
    if (checked.has(directory)) return
    await mkdir(directory, { recursive: true })
    const rel = relative(root, await realpath(directory))
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      throw new Error(`Unsafe archive entry: ${fileName}`)
    }
    checked.add(directory)
  }

  const zip = await open(archivePath)
  try {
    for await (const entry of walkEntriesGenerator(zip)) {
      if (entry.fileName.startsWith('__MACOSX/')) continue
      const type = entryType(entry)
      if (type === 'link') throw new Error(`Archive contains a symbolic link: ${entry.fileName}`)
      const segments = entrySegments(entry.fileName)
      if (segments.length === 0) continue
      const destination = join(root, ...segments)
      if (type === 'directory') {
        await ensureInside(destination, entry.fileName)
        continue
      }
      await ensureInside(dirname(destination), entry.fileName)
      // Repeated entries replace the earlier file.
      await rm(destination, { force: true })
      await writeEntry(zip, entry, destination)
    }
  } finally {
    zip.close()
  }
}
