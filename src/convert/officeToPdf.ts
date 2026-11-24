import { Ream } from 'reamkit'

/** Formats we accept for server-side → PDF (reamkit). */
const CONVERTIBLE = new Set(['doc', 'docx', 'xls', 'xlsx'])

function taggedError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string }
  err.code = code
  return err
}

/**
 * Convert Office bytes to PDF via reamkit (pure JS, no LibreOffice).
 * Accepts modern and legacy Word/Excel that reamkit can parse.
 */
export async function convertOfficeToPdf(input: Buffer): Promise<Buffer> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  let doc: ReturnType<typeof Ream.parse>
  try {
    doc = Ream.parse(bytes)
  } catch (err) {
    const msg = String((err as Error)?.message || err || '')
    // Common on older/complex .doc OLE packages that reamkit cannot walk.
    if (/FAT chain|CfbError|OLE|corrupt|cyclic/i.test(msg)) {
      throw taggedError(
        'LEGACY_PARSE_FAILED',
        '该旧版文件无法解析（结构损坏或不被支持），请用 Word / Excel 另存为 .docx / .xlsx 后再上传。',
      )
    }
    throw taggedError(
      'PARSE_FAILED',
      '文件无法解析，请确认格式后重试，或另存为 .docx / .xlsx。',
    )
  }
  if (!CONVERTIBLE.has(doc.format)) {
    throw taggedError('NOT_CONVERTIBLE', '不支持将该格式转为 PDF。')
  }
  try {
    const pdf = await doc.convert('pdf')
    return Buffer.from(pdf)
  } catch (err) {
    const msg = String((err as Error)?.message || err || '')
    throw taggedError(
      'CONVERT_FAILED',
      msg
        ? `转为 PDF 失败：${msg}`
        : '转为 PDF 失败，请稍后重试或另存为 .docx / .xlsx 后上传原件。',
    )
  }
}

/** @deprecated use convertOfficeToPdf */
export async function convertDocxToPdf(docx: Buffer): Promise<Buffer> {
  return convertOfficeToPdf(docx)
}

export function pdfNameFromOffice(originalName: string): string {
  const base = String(originalName || 'document')
    .replace(/\.(docx?|xlsx?)$/i, '')
    .trim()
  return `${base || 'document'}.pdf`
}

/** @deprecated use pdfNameFromOffice */
export function pdfNameFromDocx(originalName: string): string {
  return pdfNameFromOffice(originalName)
}

export function isConvertibleOfficeName(name: string): boolean {
  const lower = String(name || '').toLowerCase()
  return (
    lower.endsWith('.doc') ||
    lower.endsWith('.docx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.xlsx')
  )
}
