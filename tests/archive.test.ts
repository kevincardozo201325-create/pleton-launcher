import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { zipSync } from 'fflate'
import type { Zippable } from 'fflate'
import { extractZip } from '../src/main/util/archive.ts'

const UNIX = 3
const SYMLINK = 0o120777 * 0x10000
const text = (value: string): Uint8Array => new Uint8Array(Buffer.from(value))

let sandbox: string
let target: string

beforeEach(async () => {
  sandbox = await mkdtemp(join(tmpdir(), 'pleton-zip-'))
  target = join(sandbox, 'target')
})

afterEach(async () => {
  await rm(sandbox, { recursive: true, force: true })
})

async function extract(files: Zippable): Promise<void> {
  const archive = join(sandbox, 'test.zip')
  await writeFile(archive, zipSync(files))
  await extractZip(archive, target)
}

test('extracts stored, compressed, empty and nested files', async () => {
  const large = new Uint8Array(Buffer.concat([randomBytes(3_000_000), Buffer.alloc(3_000_000)]))
  await extract({
    'mundo ñ/level.dat': text('nivel'),
    'mundo ñ/region/r.0.0.mca': large,
    'stored.bin': [large, { level: 0 }],
    'empty.txt': new Uint8Array(),
    'empty-folder/': new Uint8Array()
  })
  assert.equal(await readFile(join(target, 'mundo ñ', 'level.dat'), 'utf8'), 'nivel')
  assert.ok((await readFile(join(target, 'mundo ñ', 'region', 'r.0.0.mca'))).equals(large))
  assert.ok((await readFile(join(target, 'stored.bin'))).equals(large))
  assert.equal((await readFile(join(target, 'empty.txt'))).length, 0)
  assert.deepEqual(await readdir(join(target, 'empty-folder')), [])
})

test('accepts "./" prefixes and Windows separators, and skips __MACOSX', async () => {
  await extract({ './a.txt': text('a'), 'dir\\b.txt': text('b'), '__MACOSX/._a.txt': text('x') })
  assert.equal(await readFile(join(target, 'a.txt'), 'utf8'), 'a')
  assert.equal(await readFile(join(target, 'dir', 'b.txt'), 'utf8'), 'b')
  assert.equal(existsSync(join(target, '__MACOSX')), false)
})

test('rejects a symlink entry and never writes through it', async () => {
  const outside = join(sandbox, 'outside')
  await mkdir(outside)
  await assert.rejects(
    extract({ link: [text(outside), { os: UNIX, attrs: SYMLINK }], 'link/owned.txt': text('owned') }),
    /symbolic link/i
  )
  assert.deepEqual(await readdir(outside), [])
  assert.equal(existsSync(join(target, 'link')), false)
})

test('rejects a symlink whose name ends in a slash', async () => {
  await assert.rejects(extract({ 'link/': [text('..'), { os: UNIX, attrs: SYMLINK }] }), /symbolic link/i)
})

test('does not write through a link that already exists in the target', async () => {
  const outside = join(sandbox, 'outside')
  await mkdir(outside)
  await mkdir(target)
  await symlink(outside, join(target, 'link'), 'junction')
  await assert.rejects(extract({ 'link/owned.txt': text('owned') }), /unsafe/i)
  assert.deepEqual(await readdir(outside), [])
})

test('replaces a file link in the target instead of writing through it', { skip: process.platform === 'win32' }, async () => {
  const outside = join(sandbox, 'outside.txt')
  await writeFile(outside, 'original')
  await mkdir(target)
  await symlink(outside, join(target, 'file.txt'))
  await extract({ 'file.txt': text('new') })
  assert.equal(await readFile(outside, 'utf8'), 'original')
  assert.equal(await readFile(join(target, 'file.txt'), 'utf8'), 'new')
})

for (const name of ['../owned.txt', 'a/../../owned.txt', '..\\owned.txt', '/owned.txt', '\\\\host\\share\\x', 'C:\\owned.txt', 'C:owned.txt', 'file.txt:stream', 'a/.. /owned.txt', 'a/.../owned.txt']) {
  test(`rejects the unsafe path ${JSON.stringify(name)}`, async () => {
    await assert.rejects(extract({ [name]: text('owned') }), /unsafe|invalid|absolute/i)
    assert.equal(existsSync(join(sandbox, 'owned.txt')), false)
  })
}

test('rejects an entry larger than its declared size', async () => {
  const archive = join(sandbox, 'bomb.zip')
  const bytes = Buffer.from(zipSync({ 'bomb.bin': new Uint8Array(1_000_000) }))
  const central = bytes.lastIndexOf(Buffer.from('PK\x01\x02', 'latin1'))
  bytes.writeUInt32LE(10, central + 24)
  await writeFile(archive, bytes)
  await assert.rejects(extractZip(archive, target), /size/i)
})

test('rejects a file that is not a ZIP', async () => {
  const archive = join(sandbox, 'broken.zip')
  await writeFile(archive, 'not a zip')
  await assert.rejects(extractZip(archive, target))
})
