import type {
  AnalysisResult,
  AssociationRow,
  BoxStats,
  ColumnData,
  CrosstabResult,
  Dataset,
  FieldProfile,
  FieldSchema,
  FieldSpec,
  FieldType,
  GroupBoxResult,
  LabelAnalysis,
  OverviewResult,
  ScatterResult,
  ValueCount,
  WorkerRequest,
  WorkerResponse,
} from '../types'
import { formatDate } from '../lib/parse/values'
import { associate, type LabelContext } from '../lib/stats/association'
import { correlationMatrices, ols } from '../lib/stats/correlation'
import { boxStats, categoricalProfile, dateHistogram, histogram, numericStats } from '../lib/stats/describe'
import { sortValid } from '../lib/stats/math'

interface WorkerScope {
  postMessage(message: WorkerResponse): void
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerRequest>) => void): void
}

const ctx = self as unknown as WorkerScope

let dataset: Dataset | null = null
let columnMap = new Map<string, ColumnData>()
let schemaMap = new Map<string, FieldSchema>()

function countDistinct(sorted: Float64Array): number {
  if (sorted.length === 0) return 0
  let count = 1
  for (let i = 1; i < sorted.length; i++) if (sorted[i] !== sorted[i - 1]) count++
  return count
}

function requireColumn(name: string): ColumnData {
  const col = columnMap.get(name)
  if (!col) throw new Error(`字段不存在：${name}`)
  return col
}

function numbersOf(name: string): Float64Array {
  const col = requireColumn(name)
  if (!col.numbers) throw new Error(`字段 ${name} 不是数值型`)
  return col.numbers
}

function stringsOf(name: string): string[] {
  const col = requireColumn(name)
  if (col.strings) return col.strings
  const values = col.numbers!
  return Array.from(values, (v) => (Number.isNaN(v) ? '' : String(v)))
}

function profileOf(spec: FieldSpec, rowCount: number): FieldProfile {
  const col = requireColumn(spec.name)
  const invalidCount = schemaMap.get(spec.name)?.invalidCount ?? 0

  if (spec.type === 'numeric') {
    const values = col.numbers ?? new Float64Array(rowCount)
    const sorted = sortValid(values)
    const stats = numericStats(values, sorted)
    return {
      name: spec.name,
      type: spec.type,
      role: spec.role,
      count: stats.count,
      missing: rowCount - stats.count,
      missingRate: rowCount > 0 ? (rowCount - stats.count) / rowCount : 0,
      unique: countDistinct(sorted),
      invalidCount,
      stats,
      histogram: histogram(sorted),
      box: boxStats(sorted),
    }
  }

  if (spec.type === 'datetime') {
    const values = col.numbers ?? new Float64Array(rowCount)
    const sorted = sortValid(values)
    const { histogram: hist, range } = dateHistogram(sorted)
    return {
      name: spec.name,
      type: spec.type,
      role: spec.role,
      count: sorted.length,
      missing: rowCount - sorted.length,
      missingRate: rowCount > 0 ? (rowCount - sorted.length) / rowCount : 0,
      unique: countDistinct(sorted),
      invalidCount,
      histogram: hist,
      dateRange: range,
    }
  }

  const strings = col.strings ?? []
  const cat = categoricalProfile(strings)
  let valid = 0
  for (let i = 0; i < strings.length; i++) if (strings[i] !== '') valid++
  return {
    name: spec.name,
    type: spec.type,
    role: spec.role,
    count: valid,
    missing: rowCount - valid,
    missingRate: rowCount > 0 ? (rowCount - valid) / rowCount : 0,
    unique: cat.unique,
    invalidCount,
    topValues: cat.topValues,
    mode: cat.mode,
    modeRate: cat.modeRate,
  }
}

function classCounts(groups: string[]): ValueCount[] {
  const counts = new Map<string, number>()
  let total = 0
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]
    if (g === '') continue
    counts.set(g, (counts.get(g) ?? 0) + 1)
    total++
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([value, count]) => ({ value, count, rate: total > 0 ? count / total : 0 }))
}

function buildLabelContext(name: string, type: FieldType): LabelContext {
  if (type === 'numeric') {
    const values = numbersOf(name)
    const distinct = countDistinct(sortValid(values))
    if (distinct > 10) {
      return { name, kind: 'regression', groups: [], numbers: values, classes: [] }
    }
  }

  const col = requireColumn(name)
  const groups = col.strings
    ? col.strings
    : Array.from(col.numbers!, (v) => (Number.isNaN(v) ? '' : type === 'datetime' ? formatDate(v) : String(v)))
  const classes = classCounts(groups)

  if (classes.length === 2) {
    const positive = classes[0].count <= classes[1].count ? classes[0].value : classes[1].value
    const binary = new Uint8Array(groups.length)
    for (let i = 0; i < groups.length; i++) {
      binary[i] = groups[i] === '' ? 255 : groups[i] === positive ? 1 : 0
    }
    return { name, kind: 'binary', groups, binary, positiveClass: positive, classes }
  }
  return { name, kind: 'multiclass', groups, classes }
}

/** 日期型特征在关联分析中按“日”粒度转为类别 */
function featureColumnFor(spec: FieldSpec): ColumnData {
  const col = requireColumn(spec.name)
  if (spec.type === 'datetime' && col.numbers) {
    return {
      name: col.name,
      strings: Array.from(col.numbers, (v) => (Number.isNaN(v) ? '' : formatDate(v))),
    }
  }
  return col
}

function duplicateRowCount(rowCount: number, columns: ColumnData[]): number {
  if (rowCount * columns.length > 20_000_000) return 0
  const seen = new Set<string>()
  let duplicates = 0
  for (let r = 0; r < rowCount; r++) {
    let key = ''
    for (let c = 0; c < columns.length; c++) {
      const col = columns[c]
      if (col.numbers) {
        const v = col.numbers[r]
        key += Number.isNaN(v) ? '\u0002' : String(v)
      } else {
        key += col.strings![r]
      }
      key += '\u0001'
    }
    if (seen.has(key)) duplicates++
    else seen.add(key)
  }
  return duplicates
}

function buildOverview(
  specs: FieldSpec[],
  profiles: FieldProfile[],
  rowCount: number,
  correlationFields: string[],
  pearson: number[][],
): OverviewResult {
  const typeCounts: Record<FieldType, number> = {
    numeric: 0,
    categorical: 0,
    datetime: 0,
    boolean: 0,
    text: 0,
    id: 0,
  }
  for (const s of specs) typeCounts[s.type]++

  const missingByField = profiles
    .map((p) => ({ name: p.name, missingRate: p.missingRate, missing: p.missing }))
    .sort((a, b) => b.missingRate - a.missingRate)

  const constantFields = profiles.filter((p) => p.unique <= 1 && p.count > 0).map((p) => p.name)
  const highCardinalityFields = profiles
    .filter((p) => p.unique > 20 && rowCount > 0 && p.unique / rowCount > 0.9)
    .map((p) => ({ name: p.name, unique: p.unique, uniqueRate: p.unique / rowCount }))
    .sort((a, b) => b.uniqueRate - a.uniqueRate)

  const pairs: Array<{ a: string; b: string; r: number }> = []
  for (let i = 0; i < correlationFields.length; i++) {
    for (let j = i + 1; j < correlationFields.length; j++) {
      const r = pearson[i][j]
      if (Number.isNaN(r)) continue
      if (Math.abs(r) >= 0.8) pairs.push({ a: correlationFields[i], b: correlationFields[j], r })
    }
  }
  pairs.sort((x, y) => Math.abs(y.r) - Math.abs(x.r))

  const missingCells = profiles.reduce((sum, p) => sum + p.missing, 0)
  const totalCells = rowCount * specs.length
  const duplicateRows = duplicateRowCount(
    rowCount,
    specs.map((s) => requireColumn(s.name)),
  )

  return {
    rowCount,
    fieldCount: specs.length,
    featureCount: specs.filter((s) => s.role === 'feature').length,
    labelCount: specs.filter((s) => s.role === 'label').length,
    ignoreCount: specs.filter((s) => s.role === 'ignore').length,
    totalCells,
    missingCells,
    missingRate: totalCells > 0 ? missingCells / totalCells : 0,
    duplicateRows,
    duplicateRate: rowCount > 0 ? duplicateRows / rowCount : 0,
    typeCounts,
    missingByField,
    constantFields,
    highCardinalityFields,
    highCorrelationPairs: pairs.slice(0, 20),
  }
}

function analyze(specs: FieldSpec[], report: (text: string) => void): AnalysisResult {
  if (!dataset) throw new Error('尚未导入数据')
  const rowCount = dataset.rowCount

  report('正在计算字段分布…')
  const profiles = specs.map((s) => profileOf(s, rowCount))
  const profileMap = new Map(profiles.map((p) => [p.name, p]))

  report('正在计算相关性矩阵…')
  const numericCols = specs
    .filter((s) => s.type === 'numeric' && s.role !== 'ignore')
    .map((s) => ({ name: s.name, values: numbersOf(s.name) }))
  const correlation = correlationMatrices(numericCols)

  report('正在分析指标与标签的关联…')
  const labels: LabelAnalysis[] = []
  for (const spec of specs.filter((s) => s.role === 'label')) {
    const context = buildLabelContext(spec.name, spec.type)
    const rows: AssociationRow[] = []
    for (const feature of specs.filter((s) => s.role === 'feature')) {
      const profile = profileMap.get(feature.name)
      if (!profile) continue
      rows.push(
        associate(
          {
            column: featureColumnFor(feature),
            type: feature.type,
            missingRate: profile.missingRate,
            unique: profile.unique,
          },
          context,
        ),
      )
    }
    rows.sort((a, b) => b.strength - a.strength)
    labels.push({
      label: spec.name,
      labelType: spec.type,
      kind: context.kind,
      positiveClass: context.positiveClass,
      classes: context.classes,
      rows,
    })
  }

  report('正在汇总数据质量…')
  const overview = buildOverview(specs, profiles, rowCount, correlation.fields, correlation.pearson)
  return { overview, profiles, correlation, labels }
}

function scatter(req: Extract<WorkerRequest, { type: 'scatter' }>): ScatterResult {
  const xs = numbersOf(req.x)
  const ys = numbersOf(req.y)
  const maxPoints = req.maxPoints ?? 4000
  const groupStrings = req.groupBy ? stringsOf(req.groupBy) : null

  let total = 0
  for (let i = 0; i < xs.length; i++) {
    if (!Number.isNaN(xs[i]) && !Number.isNaN(ys[i])) total++
  }
  const step = Math.max(1, Math.floor(total / maxPoints))
  const points: ScatterResult['points'] = []
  let seen = 0
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]
    const y = ys[i]
    if (Number.isNaN(x) || Number.isNaN(y)) continue
    if (seen % step === 0) {
      points.push({ x, y, g: groupStrings ? groupStrings[i] || '缺失' : undefined })
    }
    seen++
  }
  return {
    points,
    total,
    sampled: points.length,
    ols: ols(xs, ys),
    xName: req.x,
    yName: req.y,
    groupName: req.groupBy,
  }
}

function groupBox(feature: string, group: string): GroupBoxResult {
  const values = numbersOf(feature)
  const groups = stringsOf(group)
  const buckets = new Map<string, number[]>()
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    const g = groups[i]
    if (Number.isNaN(v) || g === '') continue
    let bucket = buckets.get(g)
    if (!bucket) {
      bucket = []
      buckets.set(g, bucket)
    }
    bucket.push(v)
  }
  const entries = Array.from(buckets.entries()).sort((a, b) => b[1].length - a[1].length)
  const kept = entries.slice(0, 12)
  const rest = entries.slice(12)
  if (rest.length > 0) {
    const other: number[] = []
    for (const [, vals] of rest) other.push(...vals)
    kept.push(['其他', other])
  }

  const result = kept.map(([name, vals]) => {
    const sorted = Float64Array.from(vals).sort()
    let sum = 0
    for (const v of vals) sum += v
    const box: BoxStats = boxStats(sorted)
    return { group: name, count: vals.length, box, mean: vals.length > 0 ? sum / vals.length : Number.NaN }
  })
  return { feature, group, groups: result }
}

function crosstab(feature: string, group: string): CrosstabResult {
  const featureValues = stringsOf(feature)
  const groupValues = stringsOf(group)

  const featureCounts = new Map<string, number>()
  const groupCounts = new Map<string, number>()
  for (let i = 0; i < featureValues.length; i++) {
    const f = featureValues[i]
    const g = groupValues[i]
    if (f === '' || g === '') continue
    featureCounts.set(f, (featureCounts.get(f) ?? 0) + 1)
    groupCounts.set(g, (groupCounts.get(g) ?? 0) + 1)
  }
  const categories = Array.from(featureCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([k]) => k)
  const groups = Array.from(groupCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k]) => k)

  const catIndex = new Map(categories.map((c, i) => [c, i]))
  const groupIndex = new Map(groups.map((g, i) => [g, i]))
  const counts: number[][] = Array.from({ length: categories.length }, () =>
    new Array<number>(groups.length).fill(0),
  )
  for (let i = 0; i < featureValues.length; i++) {
    const fi = catIndex.get(featureValues[i])
    const gi = groupIndex.get(groupValues[i])
    if (fi === undefined || gi === undefined) continue
    counts[fi][gi]++
  }
  const rowRates = counts.map((row) => {
    const total = row.reduce((s, v) => s + v, 0)
    return row.map((v) => (total > 0 ? v / total : 0))
  })
  return { feature, group, categories, groups, counts, rowRates }
}

ctx.addEventListener('message', (event) => {
  const msg = event.data
  const report = (text: string) => ctx.postMessage({ id: msg.id, progress: text })
  try {
    let result: unknown
    switch (msg.type) {
      case 'init':
        dataset = msg.dataset
        columnMap = new Map(msg.dataset.columns.map((c) => [c.name, c]))
        schemaMap = new Map(msg.dataset.fields.map((f) => [f.name, f]))
        result = true
        break
      case 'analyze':
        result = analyze(msg.fields, report)
        break
      case 'scatter':
        result = scatter(msg)
        break
      case 'groupBox':
        result = groupBox(msg.feature, msg.group)
        break
      case 'crosstab':
        result = crosstab(msg.feature, msg.group)
        break
    }
    ctx.postMessage({ id: msg.id, ok: true, result })
  } catch (error) {
    ctx.postMessage({
      id: msg.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
})
