/**
 * CurseForge file fingerprint: strip ASCII whitespace, MurmurHash2 with seed 1,
 * then keep the positive 31-bit value. Folder fingerprints follow WowUp's
 * scanner: hash the TOC, Bindings.xml, and included lua/xml files, sort those
 * hashes numerically, and hash the concatenated decimal string.
 */

function toBytes(input: ArrayLike<number>): Uint8Array {
  if (input instanceof Uint8Array) return input
  return Uint8Array.from(input)
}

const WHITESPACE = new Set([9, 10, 13, 32])

export function normalizeFingerprintBytes(input: Uint8Array): Uint8Array {
  let kept = 0
  for (let i = 0; i < input.length; i++) {
    if (!WHITESPACE.has(input[i])) kept++
  }
  const out = new Uint8Array(kept)
  let offset = 0
  for (let i = 0; i < input.length; i++) {
    if (!WHITESPACE.has(input[i])) out[offset++] = input[i]
  }
  return out
}

function murmur2(data: Uint8Array, seed: number): number {
  const m = 0x5bd1e995
  const r = 24
  let length = data.length
  let h = (seed ^ length) >>> 0
  let offset = 0

  while (length >= 4) {
    let k =
      (data[offset] |
        (data[offset + 1] << 8) |
        (data[offset + 2] << 16) |
        (data[offset + 3] << 24)) >>>
      0
    k = Math.imul(k, m) >>> 0
    k = (k ^ (k >>> r)) >>> 0
    k = Math.imul(k, m) >>> 0
    h = Math.imul(h, m) >>> 0
    h = (h ^ k) >>> 0
    offset += 4
    length -= 4
  }

  if (length === 3) {
    h = (h ^ (data[offset + 2] << 16)) >>> 0
    h = (h ^ (data[offset + 1] << 8)) >>> 0
    h = (h ^ data[offset]) >>> 0
    h = Math.imul(h, m) >>> 0
  } else if (length === 2) {
    h = (h ^ (data[offset + 1] << 8)) >>> 0
    h = (h ^ data[offset]) >>> 0
    h = Math.imul(h, m) >>> 0
  } else if (length === 1) {
    h = (h ^ data[offset]) >>> 0
    h = Math.imul(h, m) >>> 0
  }

  h = (h ^ (h >>> 13)) >>> 0
  h = Math.imul(h, m) >>> 0
  h = (h ^ (h >>> 15)) >>> 0
  return h >>> 0
}

export function fingerprintBuffer(input: ArrayLike<number>): number {
  return murmur2(normalizeFingerprintBytes(toBytes(input)), 1) & 0x7fffffff
}

export function fingerprintConcat(fileFingerprints: number[]): number {
  const sorted = [...fileFingerprints].sort((a, b) => a - b)
  return fingerprintBuffer(
    Uint8Array.from(Buffer.from(sorted.join(''), 'ascii')),
  )
}
