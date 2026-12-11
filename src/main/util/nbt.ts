/* Minimal NBT reader for Minecraft level.dat (gzip-compressed NBT). */
import { readFile } from 'fs/promises'
import { gunzipSync } from 'zlib'

interface NbtCursor {
  buffer: Buffer
  offset: number
}

const MAX_DEPTH = 24

function ensure(cursor: NbtCursor, bytes: number): void {
  if (cursor.offset + bytes > cursor.buffer.length) {
    throw new Error('Unexpected end of NBT data')
  }
}

function readU8(cursor: NbtCursor): number {
  ensure(cursor, 1)
  const value = cursor.buffer.readUInt8(cursor.offset)
  cursor.offset += 1
  return value
}

function readI16(cursor: NbtCursor): number {
  ensure(cursor, 2)
  const value = cursor.buffer.readInt16BE(cursor.offset)
  cursor.offset += 2
  return value
}

function readU16(cursor: NbtCursor): number {
  ensure(cursor, 2)
  const value = cursor.buffer.readUInt16BE(cursor.offset)
  cursor.offset += 2
  return value
}

function readI32(cursor: NbtCursor): number {
  ensure(cursor, 4)
  const value = cursor.buffer.readInt32BE(cursor.offset)
  cursor.offset += 4
  return value
}

function readString(cursor: NbtCursor): string {
  const length = readU16(cursor)
  ensure(cursor, length)
  const value = cursor.buffer.toString('utf8', cursor.offset, cursor.offset + length)
  cursor.offset += length
  return value
}

function skipPayload(cursor: NbtCursor, type: number, depth = 0): void {
  if (depth > MAX_DEPTH) throw new Error('NBT nesting is too deep')
  switch (type) {
    case 1:
      cursor.offset += 1
      break
    case 2:
      cursor.offset += 2
      break
    case 3:
    case 5:
      cursor.offset += 4
      break
    case 4:
    case 6:
      cursor.offset += 8
      break
    case 7: {
      const length = readI32(cursor)
      cursor.offset += Math.max(0, length)
      break
    }
    case 8:
      skipString(cursor)
      break
    case 9: {
      const elementType = readU8(cursor)
      const length = readI32(cursor)
      for (let index = 0; index < length; index++) skipPayload(cursor, elementType, depth + 1)
      break
    }
    case 10: {
      while (true) {
        const childType = readU8(cursor)
        if (childType === 0) break
        skipString(cursor)
        skipPayload(cursor, childType, depth + 1)
      }
      break
    }
    case 11: {
      const length = readI32(cursor)
      cursor.offset += Math.max(0, length) * 4
      break
    }
    case 12: {
      const length = readI32(cursor)
      cursor.offset += Math.max(0, length) * 8
      break
    }
    case 0:
      break
    default:
      throw new Error(`Unknown NBT tag type ${type}`)
  }
}

function skipString(cursor: NbtCursor): void {
  const length = readU16(cursor)
  cursor.offset += length
}

function findStringInCompound(
  cursor: NbtCursor,
  wanted: string,
  depth = 0
): string | null {
  if (depth > 8) return null
  while (true) {
    const type = readU8(cursor)
    if (type === 0) return null
    const name = readString(cursor)
    if (type === 8 && name === wanted) return readString(cursor)
    if (type === 10) {
      const found = name === 'Data' || name === 'Level' ? findStringInCompound(cursor, wanted, depth + 1) : null
      if (found !== null) return found
      if (name !== 'Data' && name !== 'Level') skipPayload(cursor, type, depth + 1)
      continue
    }
    skipPayload(cursor, type, depth + 1)
  }
}

function decodeLevelName(buffer: Buffer): string | null {
  let raw = buffer
  if (buffer.length > 2 && buffer[0] === 0x1f && buffer[1] === 0x8b) {
    raw = gunzipSync(buffer)
  }
  const cursor: NbtCursor = { buffer: raw, offset: 0 }
  const type = readU8(cursor)
  if (type !== 10) return null
  readString(cursor)
  return findStringInCompound(cursor, 'LevelName')
}

export async function readJavaLevelName(levelDatPath: string): Promise<string | null> {
  try {
    const buffer = await readFile(levelDatPath)
    return decodeLevelName(buffer)?.trim() || null
  } catch {
    return null
  }
}
