import Papa from 'papaparse'

export type EncodingOption = 'auto' | 'utf-8' | 'gb18030' | 'utf-16le'
export type DelimiterOption = 'auto' | ',' | '\t' | ';' | '|'

export const ENCODING_LABELS: Record<EncodingOption, string> = {
  auto: '自动识别',
  'utf-8': 'UTF-8',
  gb18030: 'GBK / GB18030',
  'utf-16le': 'UTF-16',
}

export const DELIMITER_LABELS: Record<DelimiterOption, string> = {
  auto: '自动识别',
  ',': '逗号 (,)',
  '\t': '制表符 (Tab)',
  ';': '分号 (;)',
  '|': '竖线 (|)',
}

function hasUtf8Bom(bytes: Uint8Array): boolean {
  return bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
}

/** 探测文件编码：优先 BOM，其次严格 UTF-8，失败则回退 GB18030 */
export function detectEncoding(buffer: ArrayBuffer): Exclude<EncodingOption, 'auto'> {
  const bytes = new Uint8Array(buffer.slice(0, 4))
  if (hasUtf8Bom(bytes)) return 'utf-8'
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16le'
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    return 'utf-8'
  } catch {
    return 'gb18030'
  }
}

export function decodeText(
  buffer: ArrayBuffer,
  encoding: EncodingOption,
): { text: string; encoding: string } {
  const resolved = encoding === 'auto' ? detectEncoding(buffer) : encoding
  let decoder: TextDecoder
  try {
    decoder = new TextDecoder(resolved)
  } catch {
    decoder = new TextDecoder('utf-8')
  }
  let text = decoder.decode(buffer)
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  return { text, encoding: resolved }
}

export interface DelimitedResult {
  rows: string[][]
  delimiter: string
}

/** 解析分隔符文件（CSV / TSV / TXT） */
export function parseDelimited(text: string, delimiter: DelimiterOption): DelimitedResult {
  const result = Papa.parse<string[]>(text, {
    header: false,
    delimiter: delimiter === 'auto' ? '' : delimiter,
    skipEmptyLines: 'greedy',
  })
  const rows = (result.data ?? []).map((row) => row.map((cell) => (cell == null ? '' : String(cell))))
  return { rows, delimiter: result.meta.delimiter || (delimiter === 'auto' ? ',' : delimiter) }
}
