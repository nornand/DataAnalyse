import type { BoxStats, Histogram, NumericStats, ValueCount } from '../../types'
import { quantileSorted } from './math'

const HOUR = 3600_000
const DAY = 24 * HOUR
const MAX_OUTLIERS = 200

export function numericStats(values: Float64Array, sorted: Float64Array): NumericStats {
  const n = sorted.length
  if (n === 0) {
    return {
      count: 0,
      mean: Number.NaN,
      std: Number.NaN,
      min: Number.NaN,
      max: Number.NaN,
      sum: 0,
      q1: Number.NaN,
      median: Number.NaN,
      q3: Number.NaN,
      p5: Number.NaN,
      p95: Number.NaN,
      p99: Number.NaN,
      skew: Number.NaN,
      kurtosis: Number.NaN,
      zeroRate: 0,
      outlierCount: 0,
      outlierRate: 0,
    }
  }

  let sum = 0
  let zeros = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (Number.isNaN(v)) continue
    sum += v
    if (v === 0) zeros++
  }
  const mean = sum / n

  let m2 = 0
  let m3 = 0
  let m4 = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (Number.isNaN(v)) continue
    const d = v - mean
    const d2 = d * d
    m2 += d2
    m3 += d2 * d
    m4 += d2 * d2
  }
  const popVar = m2 / n
  const std = n > 1 ? Math.sqrt(m2 / (n - 1)) : 0
  const skew = popVar > 0 ? m3 / n / Math.pow(popVar, 1.5) : 0
  const kurtosis = popVar > 0 ? m4 / n / (popVar * popVar) - 3 : 0

  const q1 = quantileSorted(sorted, 0.25)
  const q3 = quantileSorted(sorted, 0.75)
  const iqr = q3 - q1
  const lower = q1 - 1.5 * iqr
  const upper = q3 + 1.5 * iqr
  let outlierCount = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (Number.isNaN(v)) continue
    if (v < lower || v > upper) outlierCount++
  }

  return {
    count: n,
    mean,
    std,
    min: sorted[0],
    max: sorted[n - 1],
    sum,
    q1,
    median: quantileSorted(sorted, 0.5),
    q3,
    p5: quantileSorted(sorted, 0.05),
    p95: quantileSorted(sorted, 0.95),
    p99: quantileSorted(sorted, 0.99),
    skew,
    kurtosis,
    zeroRate: zeros / n,
    outlierCount,
    outlierRate: outlierCount / n,
  }
}

/** 直方图：箱数由 Freedman–Diaconis 规则确定，限制在 8~60 */
export function histogram(sorted: Float64Array): Histogram {
  const n = sorted.length
  if (n === 0) return { counts: [], edges: [] }
  const min = sorted[0]
  const max = sorted[n - 1]
  if (min === max) return { counts: [n], edges: [min - 0.5, max + 0.5] }

  const iqr = quantileSorted(sorted, 0.75) - quantileSorted(sorted, 0.25)
  let bins: number
  if (iqr > 0) {
    const width = (2 * iqr) / Math.cbrt(n)
    bins = Math.ceil((max - min) / width)
  } else {
    bins = Math.ceil(Math.log2(n)) + 1
  }
  bins = Math.max(8, Math.min(60, bins))
  const width = (max - min) / bins
  const counts = new Array<number>(bins).fill(0)
  for (let i = 0; i < n; i++) {
    let idx = Math.floor((sorted[i] - min) / width)
    if (idx >= bins) idx = bins - 1
    if (idx < 0) idx = 0
    counts[idx]++
  }
  const edges = Array.from({ length: bins + 1 }, (_, i) => min + width * i)
  return { counts, edges }
}

export function boxStats(sorted: Float64Array): BoxStats {
  const n = sorted.length
  if (n === 0) {
    const nan = Number.NaN
    return {
      min: nan,
      q1: nan,
      median: nan,
      q3: nan,
      max: nan,
      lowerFence: nan,
      upperFence: nan,
      lowerWhisker: nan,
      upperWhisker: nan,
      outliers: [],
    }
  }
  const q1 = quantileSorted(sorted, 0.25)
  const median = quantileSorted(sorted, 0.5)
  const q3 = quantileSorted(sorted, 0.75)
  const iqr = q3 - q1
  const lowerFence = q1 - 1.5 * iqr
  const upperFence = q3 + 1.5 * iqr

  let lowerIdx = 0
  while (lowerIdx < n && sorted[lowerIdx] < lowerFence) lowerIdx++
  let upperIdx = n - 1
  while (upperIdx >= 0 && sorted[upperIdx] > upperFence) upperIdx--

  const outliers: number[] = []
  const total = lowerIdx + (n - 1 - upperIdx)
  const step = Math.max(1, Math.floor(total / MAX_OUTLIERS))
  for (let i = 0; i < lowerIdx; i += step) outliers.push(sorted[i])
  for (let i = upperIdx + 1; i < n; i += step) outliers.push(sorted[i])

  return {
    min: sorted[0],
    q1,
    median,
    q3,
    max: sorted[n - 1],
    lowerFence,
    upperFence,
    lowerWhisker: sorted[Math.min(lowerIdx, n - 1)],
    upperWhisker: sorted[Math.max(upperIdx, 0)],
    outliers,
  }
}

export interface CategoricalProfile {
  unique: number
  topValues: ValueCount[]
  mode?: string
  modeRate?: number
}

export function categoricalProfile(values: string[], topN = 30): CategoricalProfile {
  const counts = new Map<string, number>()
  let total = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === '') continue
    counts.set(v, (counts.get(v) ?? 0) + 1)
    total++
  }
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
  const topValues = sorted.slice(0, topN).map(([value, count]) => ({
    value,
    count,
    rate: total > 0 ? count / total : 0,
  }))
  return {
    unique: counts.size,
    topValues,
    mode: sorted.length > 0 ? sorted[0][0] : undefined,
    modeRate: sorted.length > 0 && total > 0 ? sorted[0][1] / total : undefined,
  }
}

function floorTo(t: number, unit: number): number {
  if (unit <= DAY) return Math.floor(t / unit) * unit
  const d = new Date(t)
  if (unit === 7 * DAY) {
    const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    const dow = (d.getUTCDay() + 6) % 7
    return dayStart - dow * DAY
  }
  if (unit === 30 * DAY) return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
  if (unit === 91 * DAY) return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1)
  return Date.UTC(d.getUTCFullYear(), 0, 1)
}

function nextTo(t: number, unit: number): number {
  if (unit <= DAY) return t + unit
  const d = new Date(t)
  if (unit === 7 * DAY) return t + 7 * DAY
  if (unit === 30 * DAY) return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
  if (unit === 91 * DAY) return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1)
  return Date.UTC(d.getUTCFullYear() + 1, 0, 1)
}

const TIME_UNITS = [HOUR, 6 * HOUR, DAY, 7 * DAY, 30 * DAY, 91 * DAY, 365 * DAY]

/** 时间分布直方图：按跨度自适应选择 小时/天/周/月/季/年 */
export function dateHistogram(sorted: Float64Array): {
  histogram: Histogram
  range?: { min: number; max: number }
} {
  const n = sorted.length
  if (n === 0) return { histogram: { counts: [], edges: [] } }
  const min = sorted[0]
  const max = sorted[n - 1]
  const span = max - min
  let unit = TIME_UNITS[TIME_UNITS.length - 1]
  for (const u of TIME_UNITS) {
    if (span / u <= 60) {
      unit = u
      break
    }
  }

  const edges: number[] = []
  let cur = floorTo(min, unit)
  while (cur <= max && edges.length < 400) {
    edges.push(cur)
    cur = nextTo(cur, unit)
  }
  edges.push(cur)
  const counts = new Array<number>(edges.length - 1).fill(0)
  let bi = 0
  for (let i = 0; i < n; i++) {
    const v = sorted[i]
    while (bi < counts.length - 1 && v >= edges[bi + 1]) bi++
    counts[bi]++
  }
  return { histogram: { counts, edges }, range: { min, max } }
}
