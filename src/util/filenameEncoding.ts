/**
 * Multer/busboy often treat UTF-8 Content-Disposition filenames as Latin-1,
 * so Chinese names become mojibake (e.g. "中文" → "ä¸­æ–‡").
 * Reinterpret Latin-1 code units as UTF-8 bytes when that yields a clean string.
 */
export function decodeUploadFilename(name: string): string {
  if (!name) return name

  // Already a real Unicode string (e.g. rename via JSON) — leave alone.
  for (let i = 0; i < name.length; i++) {
    if (name.charCodeAt(i) > 255) return name
  }

  const decoded = Buffer.from(name, 'latin1').toString('utf8')
  if (decoded.includes('\uFFFD')) return name
  return decoded
}
