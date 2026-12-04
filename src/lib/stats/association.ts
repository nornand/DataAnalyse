import type { AssociationRow, ColumnData, FieldType, ValueCount } from '../../types'
import { formatNumber } from '../format'
import { pearsonPair, spearmanPair } from './correlation'
import { chi2PValue, quantileSorted } from './math'

export interface BinStat {
  label: string
  total: number
  badRate: number
  woe: number
  iv: number
}

export type LabelKind = 'binary' | 'multiclass' | 'regression'

export interface LabelContext {
  name: string
  kind: LabelKind
  /** 与数据集等长的类别值（'' 表示缺失）；回归场景为空数组 */
  groups: string[]
  /** 数值型标签（回归场景） */
  numbers?: Float64Array
  /** 二分类标记：1 = 正类（少数类），0 = 负类，255 = 无效 */
  binary?: Uint8Array
  positiveClass?: string
  classes: ValueCount[]
}

interface RawBin {
  label: string
  total: number
  bad: number
}

function finalizeIv(bins: RawBin[]): { iv: number; bins: BinStat[] } {
  let totalBad = 0
  let totalGood = 0
  for (const b of bins) {
    totalBad += b.bad
    totalGood += b.total - b.bad
  }
  const k = bins.length
  let iv = 0
  const out: BinStat[] = []
  for (const b of bins) {
    const good = b.total - b.bad
    // 拉普拉斯平滑，避免出现 0 导致的 ±Infinity
    const pb = (b.bad + 0.5) / (totalBad + 0.5 * k)
    const pg = (good + 0.5) / (totalGood + 0.5 * k)
    const woe = Math.log(pb / pg)
    const part = (pb - pg) * woe
    iv += part
    out.push({
      label: b.label,
      total: b.total,
      badRate: b.total > 0 ? b.bad / b.total : 0,
      woe,
      iv: part,
    })
  }
  return { iv, bins: out }
}

/** 二分类标签下的 KS 与单变量 AUC（基于秩，天然处理并列值） */
export function ksAuc(feature: Float64Array, binary: Uint8Array): { ks: number; auc: number } {
  let k = 0
  for (let i = 0; i < feature.length; i++) {
    if (!Number.isNaN(feature[i]) && (binary[i] === 0 || binary[i] === 1)) k++
  }
  if (k === 0) return { ks: Number.NaN, auc: Number.NaN }

  const vals = new Float64Array(k)
  const ys = new Uint8Array(k)
  let j = 0
  for (let i = 0; i < feature.length; i++) {
    const v = feature[i]
    const y = binary[i]
    if (Number.isNaN(v) || (y !== 0 && y !== 1)) continue
    vals[j] = v
    ys[j] = y
    j++
  }

  const order = Array.from({ length: k }, (_, i) => i).sort((a, b) => vals[a] - vals[b])
  let pos = 0
  let neg = 0
  for (let i = 0; i < k; i++) {
    if (ys[i] === 1) pos++
    else neg++
  }
  if (pos === 0 || neg === 0) return { ks: Number.NaN, auc: Number.NaN }

  let cumPos = 0
  let cumNeg = 0
  let ks = 0
  let rankSum = 0
  let i = 0
  while (i < k) {
    const v = vals[order[i]]
    let gPos = 0
    let gNeg = 0
    let end = i
    while (end < k && vals[order[end]] === v) {
      if (ys[order[end]] === 1) gPos++
      else gNeg++
      end++
    }
    rankSum += gPos * (cumNeg + gNeg / 2)
    cumPos += gPos
    cumNeg += gNeg
    const diff = Math.abs(cumPos / pos - cumNeg / neg)
    if (diff > ks) ks = diff
    i = end
  }
  return { ks, auc: rankSum / (pos * neg) }
}

/** 数值特征对二分类标签的 IV（分位数分箱） */
export function ivNumeric(
  feature: Float64Array,
  binary: Uint8Array,
  maxBins = 10,
): { iv: number; bins: BinStat[] } {
  const vals: number[] = []
  const ys: number[] = []
  let missing = 0
  let missingBad = 0
  for (let i = 0; i < feature.length; i++) {
    const y = binary[i]
    if (y !== 0 && y !== 1) continue
    const v = feature[i]
    if (Number.isNaN(v)) {
      missing++
      if (y === 1) missingBad++
      continue
    }
    vals.push(v)
    ys.push(y)
  }
  if (vals.length === 0) return { iv: 0, bins: [] }

  const sorted = Float64Array.from(vals).sort()
  let distinct = 1
  for (let i = 1; i < sorted.length; i++) if (sorted[i] !== sorted[i - 1]) distinct++

  const raw: RawBin[] = []
  if (distinct <= maxBins) {
    const map = new Map<number, RawBin>()
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i]
      let bin = map.get(v)
      if (!bin) {
        bin = { label: formatNumber(v), total: 0, bad: 0 }
        map.set(v, bin)
      }
      bin.total++
      if (ys[i] === 1) bin.bad++
    }
    for (const key of Array.from(map.keys()).sort((a, b) => a - b)) raw.push(map.get(key)!)
  } else {
    const edges: number[] = []
    for (let b = 1; b < maxBins; b++) {
      const e = quantileSorted(sorted, b / maxBins)
      if (edges.length === 0 || e > edges[edges.length - 1]) edges.push(e)
    }
    const acc: RawBin[] = Array.from({ length: edges.length + 1 }, (_, idx) => ({
      label: '',
      total: 0,
      bad: 0,
    }))
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i]
      let idx = 0
      while (idx < edges.length && v >= edges[idx]) idx++
      acc[idx].total++
      if (ys[i] === 1) acc[idx].bad++
    }
    for (let idx = 0; idx < acc.length; idx++) {
      const lo = idx === 0 ? sorted[0] : edges[idx - 1]
      const hi = idx === acc.length - 1 ? sorted[sorted.length - 1] : edges[idx]
      acc[idx].label =
        idx === acc.length - 1
          ? `[${formatNumber(lo)}, ${formatNumber(hi)}]`
          : `[${formatNumber(lo)}, ${formatNumber(hi)})`
    }
    raw.push(...acc)
  }
  if (missing > 0) raw.push({ label: '缺失', total: missing, bad: missingBad })
  return finalizeIv(raw)
}

/** 类别特征对二分类标签的 IV（低频类别合并为“其他”） */
export function ivCategorical(
  feature: string[],
  binary: Uint8Array,
  maxBins = 20,
): { iv: number; bins: BinStat[] } {
  const map = new Map<string, RawBin>()
  let missing = 0
  let missingBad = 0
  for (let i = 0; i < feature.length; i++) {
    const y = binary[i]
    if (y !== 0 && y !== 1) continue
    const v = feature[i]
    if (v === '') {
      missing++
      if (y === 1) missingBad++
      continue
    }
    let bin = map.get(v)
    if (!bin) {
      bin = { label: v, total: 0, bad: 0 }
      map.set(v, bin)
    }
    bin.total++
    if (y === 1) bin.bad++
  }

  const entries = Array.from(map.values()).sort((a, b) => b.total - a.total)
  const raw = entries.slice(0, maxBins - 1)
  if (entries.length > maxBins - 1) {
    const other: RawBin = { label: '其他', total: 0, bad: 0 }
    for (const e of entries.slice(maxBins - 1)) {
      other.total += e.total
      other.bad += e.bad
    }
    raw.push(other)
  }
  if (missing > 0) raw.push({ label: '缺失', total: missing, bad: missingBad })
  return finalizeIv(raw)
}

function topKeys(values: string[], max: number): { keys: string[]; hasOther: boolean } {
  const counts = new Map<string, number>()
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === '') continue
    counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  const keys = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([k]) => k)
  return { keys, hasOther: counts.size > keys.length }
}

export interface Chi2Result {
  chi2: number
  df: number
  pValue: number
  cramersV: number
  n: number
}

/** 列联表卡方检验与 Cramér's V */
export function chi2CramersV(feature: string[], groups: string[]): Chi2Result {
  const f = topKeys(feature, 50)
  const g = topKeys(groups, 20)
  const R = f.keys.length + (f.hasOther ? 1 : 0)
  const C = g.keys.length + (g.hasOther ? 1 : 0)
  const fIdx = new Map(f.keys.map((k, i) => [k, i]))
  const gIdx = new Map(g.keys.map((k, i) => [k, i]))

  const matrix: number[][] = Array.from({ length: R }, () => new Array<number>(C).fill(0))
  let n = 0
  const len = Math.min(feature.length, groups.length)
  for (let i = 0; i < len; i++) {
    const fv = feature[i]
    const gv = groups[i]
    if (fv === '' || gv === '') continue
    const fi = fIdx.get(fv) ?? R - 1
    const gi = gIdx.get(gv) ?? C - 1
    matrix[fi][gi]++
    n++
  }

  if (n === 0 || R < 2 || C < 2) {
    return { chi2: Number.NaN, df: 0, pValue: Number.NaN, cramersV: Number.NaN, n }
  }

  const rowTotals = matrix.map((row) => row.reduce((s, v) => s + v, 0))
  const colTotals = new Array<number>(C).fill(0)
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) colTotals[c] += matrix[r][c]

  let chi2 = 0
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const expected = (rowTotals[r] * colTotals[c]) / n
      if (expected <= 0) continue
      const diff = matrix[r][c] - expected
      chi2 += (diff * diff) / expected
    }
  }
  const df = (R - 1) * (C - 1)
  const denom = n * Math.min(R - 1, C - 1)
  return {
    chi2,
    df,
    pValue: chi2PValue(chi2, df),
    cramersV: denom > 0 ? Math.sqrt(chi2 / denom) : Number.NaN,
    n,
  }
}

/** 相关比 η：数值特征对分组变量的解释程度 */
export function correlationRatio(feature: Float64Array, groups: string[]): number {
  const stats = new Map<string, { n: number; sum: number }>()
  let n = 0
  let sum = 0
  const len = Math.min(feature.length, groups.length)
  for (let i = 0; i < len; i++) {
    const v = feature[i]
    const g = groups[i]
    if (Number.isNaN(v) || g === '') continue
    let s = stats.get(g)
    if (!s) {
      s = { n: 0, sum: 0 }
      stats.set(g, s)
    }
    s.n++
    s.sum += v
    n++
    sum += v
  }
  if (n < 3 || stats.size < 2) return Number.NaN
  const mean = sum / n
  let ssBetween = 0
  for (const s of stats.values()) {
    const d = s.sum / s.n - mean
    ssBetween += s.n * d * d
  }
  let ssTotal = 0
  for (let i = 0; i < len; i++) {
    const v = feature[i]
    if (Number.isNaN(v) || groups[i] === '') continue
    const d = v - mean
    ssTotal += d * d
  }
  if (ssTotal <= 0) return Number.NaN
  return Math.min(1, Math.sqrt(ssBetween / ssTotal))
}

export interface AssociateInput {
  column: ColumnData
  type: FieldType
  missingRate: number
  unique: number
}

/** 计算单个指标与标签的关联强度 */
export function associate(input: AssociateInput, ctx: LabelContext): AssociationRow {
  const { column, type, missingRate, unique } = input
  const isNumeric = type === 'numeric'
  const row: AssociationRow = {
    feature: column.name,
    featureType: type,
    missingRate,
    unique,
    method: '',
    strength: 0,
  }

  if (ctx.kind === 'regression') {
    const target = ctx.numbers
    if (!target) return row
    if (isNumeric) {
      row.pearson = pearsonPair(column.numbers!, target)
      row.spearman = spearmanPair(column.numbers!, target)
      row.method = 'Pearson / Spearman'
      row.strength = Math.max(Math.abs(row.pearson || 0), Math.abs(row.spearman || 0))
    } else {
      row.eta = correlationRatio(target, column.strings!)
      row.method = '相关比 η'
      row.strength = row.eta || 0
    }
    return row
  }

  if (ctx.kind === 'binary' && ctx.binary) {
    if (isNumeric) {
      const { ks, auc } = ksAuc(column.numbers!, ctx.binary)
      const { iv, bins } = ivNumeric(column.numbers!, ctx.binary)
      row.ks = ks
      row.auc = Number.isNaN(auc) ? auc : Math.max(auc, 1 - auc)
      row.iv = iv
      row.bins = bins
      row.method = 'IV / KS / AUC'
      row.strength = iv
    } else {
      const chi = chi2CramersV(column.strings!, ctx.groups)
      const { iv, bins } = ivCategorical(column.strings!, ctx.binary)
      row.chi2 = chi.chi2
      row.pValue = chi.pValue
      row.cramersV = chi.cramersV
      row.iv = iv
      row.bins = bins
      row.method = "卡方 / Cramér's V / IV"
      row.strength = iv
    }
    return row
  }

  if (isNumeric) {
    row.eta = correlationRatio(column.numbers!, ctx.groups)
    row.method = '相关比 η'
    row.strength = row.eta || 0
  } else {
    const chi = chi2CramersV(column.strings!, ctx.groups)
    row.chi2 = chi.chi2
    row.pValue = chi.pValue
    row.cramersV = chi.cramersV
    row.method = "卡方 / Cramér's V"
    row.strength = chi.cramersV || 0
  }
  return row
}
