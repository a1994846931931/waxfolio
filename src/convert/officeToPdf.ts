import { Ream } from 'reamkit'
import { localReamFontFetch } from './reamFonts.js'

/** Formats we accept for server-side → PDF (reamkit). */
const CONVERTIBLE = new Set(['doc', 'docx', 'xls', 'xlsx'])

function taggedError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string }
  err.code = code
  return err
}

function friendlyConvertMessage(raw: string): string {
  if (/Failed to download font|jsdelivr|expo-google-fonts/i.test(raw)) {
    return '转为 PDF 失败：缺少本地替换字体（部署需安装 @expo-google-fonts/* 依赖）。请重新 npm install 后重试。'
  }
  return raw ? `转为 PDF 失败：${raw}` : '转为 PDF 失败，请稍后重试或另存为 .docx / .xlsx 后上传原件。'
}

/**
 * Convert Office bytes to PDF via reamkit (pure JS, no LibreOffice).
 * Accepts modern and legacy Word/Excel that reamkit can parse.
 * Fonts are resolved from vendored `@expo-google-fonts/*` packages — no CDN.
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
    const pdf = await doc.convert('pdf', { fontFetch: localReamFontFetch })
    return Buffer.from(pdf)
  } catch (err) {
    const msg = String((err as Error)?.message || err || '')
    throw taggedError('CONVERT_FAILED', friendlyConvertMessage(msg))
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
