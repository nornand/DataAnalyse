import type { CorrelationResult } from '../../types'

/** 皮尔逊相关系数（成对剔除缺失） */
export function pearsonPair(x: Float64Array, y: Float64Array): number {
  const n = Math.min(x.length, y.length)
  let cnt = 0
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) {
    const a = x[i]
    const b = y[i]
    if (Number.isNaN(a) || Number.isNaN(b)) continue
    cnt++
    sx += a
    sy += b
  }
  if (cnt < 3) return Number.NaN
  const mx = sx / cnt
  const my = sy / cnt
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    const a = x[i]
    const b = y[i]
    if (Number.isNaN(a) || Number.isNaN(b)) continue
    const dx = a - mx
    const dy = b - my
    sxy += dx * dy
    sxx += dx * dx
    syy += dy * dy
  }
  if (sxx <= 0 || syy <= 0) return Number.NaN
  const r = sxy / Math.sqrt(sxx * syy)
  return Math.max(-1, Math.min(1, r))
}

/** 平均秩（并列取均值），NaN 保持 NaN */
export function rankValues(values: Float64Array): Float64Array {
  const n = values.length
  const order: number[] = []
  for (let i = 0; i < n; i++) if (!Number.isNaN(values[i])) order.push(i)
  order.sort((a, b) => values[a] - values[b])

  const ranks = new Float64Array(n).fill(Number.NaN)
  let i = 0
  while (i < order.length) {
    let j = i
    const v = values[order[i]]
    while (j + 1 < order.length && values[order[j + 1]] === v) j++
    const avg = (i + j) / 2 + 1
    for (let t = i; t <= j; t++) ranks[order[t]] = avg
    i = j + 1
  }
  return ranks
}

export function spearmanPair(x: Float64Array, y: Float64Array): number {
  return pearsonPair(rankValues(x), rankValues(y))
}

export interface NumericColumn {
  name: string
  values: Float64Array
}

/** 数值字段的相关性矩阵（Pearson + Spearman） */
export function correlationMatrices(columns: NumericColumn[]): CorrelationResult {
  const k = columns.length
  const pearson: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(Number.NaN))
  const spearman: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(Number.NaN))
  const ranks = columns.map((c) => rankValues(c.values))

  for (let i = 0; i < k; i++) {
    pearson[i][i] = 1
    spearman[i][i] = 1
    for (let j = i + 1; j < k; j++) {
      const p = pearsonPair(columns[i].values, columns[j].values)
      const s = pearsonPair(ranks[i], ranks[j])
      pearson[i][j] = p
      pearson[j][i] = p
      spearman[i][j] = s
      spearman[j][i] = s
    }
  }
  return { fields: columns.map((c) => c.name), pearson, spearman }
}

export interface OlsResult {
  slope: number
  intercept: number
  r2: number
}

/** 最小二乘直线拟合 */
export function ols(x: Float64Array, y: Float64Array): OlsResult | null {
  const n = Math.min(x.length, y.length)
  let cnt = 0
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) {
    const a = x[i]
    const b = y[i]
    if (Number.isNaN(a) || Number.isNaN(b)) continue
    cnt++
    sx += a
    sy += b
  }
  if (cnt < 3) return null
  const mx = sx / cnt
  const my = sy / cnt
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    const a = x[i]
    const b = y[i]
    if (Number.isNaN(a) || Number.isNaN(b)) continue
    const dx = a - mx
    const dy = b - my
    sxy += dx * dy
    sxx += dx * dx
    syy += dy * dy
  }
  if (sxx <= 0) return null
  const slope = sxy / sxx
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : Number.NaN
  return { slope, intercept: my - slope * mx, r2 }
}
