import crypto from 'node:crypto'

/** Current on-disk blob id (waxfolio v1). */
const MAGIC = Buffer.from('WAX1')
/** Pre-rename format; still readable so local `.sfb` blobs can migrate. */
const LEGACY_MAGICS = [Buffer.from('SFB1')] as const
const MAGIC_LEN = MAGIC.length
const IV_LEN = 12
const TAG_LEN = 16

function isKnownMagic(head: Buffer): boolean {
  if (head.equals(MAGIC)) return true
  return LEGACY_MAGICS.some((m) => head.equals(m))
}

/** Encrypt plaintext → magic|iv|tag|ciphertext */
export function encryptBuffer(plaintext: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(IV_LEN)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([MAGIC, iv, tag, ciphertext])
}

/** Decrypt magic|iv|tag|ciphertext → plaintext */
export function decryptBuffer(blob: Buffer, key: Buffer): Buffer {
  if (blob.length < MAGIC_LEN + IV_LEN + TAG_LEN) {
    throw new Error('encrypted blob too short')
  }
  const head = blob.subarray(0, MAGIC_LEN)
  if (!isKnownMagic(head)) {
    throw new Error('unknown blob format')
  }
  let offset = MAGIC_LEN
  const iv = blob.subarray(offset, offset + IV_LEN)
  offset += IV_LEN
  const tag = blob.subarray(offset, offset + TAG_LEN)
  offset += TAG_LEN
  const ciphertext = blob.subarray(offset)

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

export function sha256Hex(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex')
}
