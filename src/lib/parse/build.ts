import type { ColumnData, Dataset, FieldSchema, FieldType } from '../../types'
import { inferField, inferRole } from './infer'
import { formatDate, isMissing, parseDate, parseNumber } from './values'

const PREVIEW_ROWS = 100
const SAMPLE_VALUES = 6

export interface BuildOptions {
  fileName: string
  sheetName?: string
  rows: string[][]
  hasHeader: boolean
}

interface BuiltColumn {
  column: ColumnData
  missingCount: number
  invalidCount: number
  uniqueCount: number
  samples: string[]
}

function buildColumn(name: string, values: string[], type: FieldType): BuiltColumn {
  const n = values.length
  const samples: string[] = []
  const seen = new Set<string>()
  let missingCount = 0
  let invalidCount = 0

  if (type === 'numeric' || type === 'datetime') {
    const numbers = new Float64Array(n)
    const parse = type === 'numeric' ? parseNumber : parseDate
    for (let i = 0; i < n; i++) {
      const raw = values[i]
      if (isMissing(raw)) {
        numbers[i] = Number.NaN
        missingCount++
        continue
      }
      const v = parse(raw)
      if (v === null) {
        numbers[i] = Number.NaN
        invalidCount++
        continue
      }
      numbers[i] = v
      const key = type === 'datetime' ? formatDate(v) : String(v)
      if (samples.length < SAMPLE_VALUES && !seen.has(key)) {
        seen.add(key)
        samples.push(key)
      }
    }
    const uniqueCount = countUniqueNumbers(numbers)
    return { column: { name, numbers }, missingCount, invalidCount, uniqueCount, samples }
  }

  const strings = new Array<string>(n)
  for (let i = 0; i < n; i++) {
    const raw = values[i]
    if (isMissing(raw)) {
      strings[i] = ''
      missingCount++
      continue
    }
    const s = raw.trim()
    strings[i] = s
    if (samples.length < SAMPLE_VALUES && !seen.has(s)) {
      seen.add(s)
      samples.push(s)
    }
  }
  return {
    column: { name, strings },
    missingCount,
    invalidCount,
    uniqueCount: countUniqueStrings(strings),
    samples,
  }
}

function countUniqueNumbers(values: Float64Array): number {
  const set = new Set<number>()
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (!Number.isNaN(v)) set.add(v)
  }
  return set.size
}

function countUniqueStrings(values: string[]): number {
  const set = new Set<string>()
  for (let i = 0; i < values.length; i++) {
    if (values[i] !== '') set.add(values[i])
  }
  return set.size
}

function dedupeNames(raw: string[]): string[] {
  const used = new Map<string, number>()
  return raw.map((name, i) => {
    const base = name.trim() || `列${i + 1}`
    const count = used.get(base) ?? 0
    used.set(base, count + 1)
    return count === 0 ? base : `${base}_${count + 1}`
  })
}

/** 由二维字符串表格构建数据集（含类型推断） */
export function buildDataset(options: BuildOptions): Dataset {
  const { fileName, sheetName, hasHeader } = options
  const rows = options.rows.filter((r) => r.some((c) => c != null && String(c).trim() !== ''))
  if (rows.length === 0) throw new Error('文件中没有可用的数据行')

  let width = 0
  for (const row of rows) if (row.length > width) width = row.length
  if (width === 0) throw new Error('文件中没有可用的数据列')

  const names = hasHeader
    ? dedupeNames(Array.from({ length: width }, (_, i) => String(rows[0][i] ?? '')))
    : Array.from({ length: width }, (_, i) => `列${i + 1}`)
  const body = hasHeader ? rows.slice(1) : rows
  const rowCount = body.length
  if (rowCount === 0) throw new Error('文件只有表头，没有数据行')

  const fields: FieldSchema[] = []
  const columns: ColumnData[] = []

  for (let c = 0; c < width; c++) {
    const values = new Array<string>(rowCount)
    for (let r = 0; r < rowCount; r++) {
      const cell = body[r][c]
      values[r] = cell == null ? '' : String(cell)
    }
    const inference = inferField(names[c], values)
    const roleInference = inferRole(
      names[c],
      inference.type,
      inference.uniqueCount,
      inference.validCount,
      rowCount,
    )
    const built = buildColumn(names[c], values, inference.type)
    fields.push({
      name: names[c],
      type: inference.type,
      inferredType: inference.type,
      role: roleInference.role,
      inferredRole: roleInference.role,
      confidence: inference.confidence,
      reason: `${inference.reason}；${roleInference.reason}`,
      missingCount: built.missingCount,
      uniqueCount: built.uniqueCount,
      invalidCount: built.invalidCount,
      sampleValues: built.samples,
    })
    columns.push(built.column)
  }

  const preview: string[][] = []
  for (let r = 0; r < Math.min(PREVIEW_ROWS, rowCount); r++) {
    preview.push(Array.from({ length: width }, (_, c) => (body[r][c] == null ? '' : String(body[r][c]))))
  }

  return { fileName, sheetName, rowCount, fields, columns, preview, previewFields: names }
}

export interface ConvertResult {
  column: ColumnData
  missingCount: number
  invalidCount: number
  uniqueCount: number
  samples: string[]
}

/** 字段类型变更时重解析列数据 */
export function convertColumn(column: ColumnData, from: FieldType, to: FieldType): ConvertResult {
  const name = column.name
  const n = column.numbers ? column.numbers.length : (column.strings?.length ?? 0)

  const asStrings = (): string[] => {
    if (column.strings) return column.strings
    const src = column.numbers!
    const out = new Array<string>(n)
    for (let i = 0; i < n; i++) {
      const v = src[i]
      out[i] = Number.isNaN(v) ? '' : from === 'datetime' ? formatDate(v) : String(v)
    }
    return out
  }

  if (to === 'numeric' || to === 'datetime') {
    const numbers = new Float64Array(n)
    let missingCount = 0
    let invalidCount = 0
    for (let i = 0; i < n; i++) {
      let v: number | null = null
      if (column.numbers) {
        const src = column.numbers[i]
        if (Number.isNaN(src)) {
          missingCount++
          numbers[i] = Number.NaN
          continue
        }
        if (to === 'numeric') {
          v = src
        } else if (src > 1e11 && src < 1e14) {
          v = src // 已是毫秒时间戳
        } else if (src > 1e9 && src < 1e11) {
          v = src * 1000 // 秒时间戳
        } else {
          v = parseDate(String(src))
        }
      } else {
        const raw = column.strings![i]
        if (raw === '') {
          missingCount++
          numbers[i] = Number.NaN
          continue
        }
        v = to === 'numeric' ? parseNumber(raw) : parseDate(raw)
      }
      if (v === null) {
        invalidCount++
        numbers[i] = Number.NaN
      } else {
        numbers[i] = v
      }
    }
    const samples: string[] = []
    const seen = new Set<string>()
    for (let i = 0; i < n && samples.length < SAMPLE_VALUES; i++) {
      const v = numbers[i]
      if (Number.isNaN(v)) continue
      const key = to === 'datetime' ? formatDate(v) : String(v)
      if (!seen.has(key)) {
        seen.add(key)
        samples.push(key)
      }
    }
    return {
      column: { name, numbers },
      missingCount,
      invalidCount,
      uniqueCount: countUniqueNumbers(numbers),
      samples,
    }
  }

  const strings = asStrings()
  const samples: string[] = []
  const seen = new Set<string>()
  let missingCount = 0
  for (let i = 0; i < n; i++) {
    if (strings[i] === '') {
      missingCount++
      continue
    }
    if (samples.length < SAMPLE_VALUES && !seen.has(strings[i])) {
      seen.add(strings[i])
      samples.push(strings[i])
    }
  }
  return {
    column: { name, strings },
    missingCount,
    invalidCount: 0,
    uniqueCount: countUniqueStrings(strings),
    samples,
  }
}
