/** 过滤 NaN 并升序排序 */
export function sortValid(values: Float64Array): Float64Array {
  let k = 0
  for (let i = 0; i < values.length; i++) if (!Number.isNaN(values[i])) k++
  const out = new Float64Array(k)
  let j = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (!Number.isNaN(v)) out[j++] = v
  }
  out.sort()
  return out
}

/** 已排序数组的分位数（线性插值） */
export function quantileSorted(sorted: Float64Array, p: number): number {
  const n = sorted.length
  if (n === 0) return Number.NaN
  if (n === 1) return sorted[0]
  const pos = (n - 1) * Math.min(Math.max(p, 0), 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  if (lo === hi) return sorted[lo]
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
]

export function logGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
  const g = 7
  let x = LANCZOS[0]
  for (let i = 1; i < g + 2; i++) x += LANCZOS[i] / (z - 1 + i)
  const t = z - 1 + g + 0.5
  return 0.5 * Math.log(2 * Math.PI) + (z - 0.5) * Math.log(t) - t + Math.log(x)
}

const EPS = 1e-12
const FPMIN = 1e-300

/** 正则化下不完全伽马函数 P(a, x) */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0
  if (x < a + 1) {
    let ap = a
    let sum = 1 / a
    let del = sum
    for (let n = 1; n <= 500; n++) {
      ap += 1
      del *= x / ap
      sum += del
      if (Math.abs(del) < Math.abs(sum) * EPS) break
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a))
  }
  return 1 - gammaQ(a, x)
}

/** 正则化上不完全伽马函数 Q(a, x) */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1
  if (x < a + 1) return 1 - gammaP(a, x)
  let b = x + 1 - a
  let c = 1 / FPMIN
  let d = 1 / b
  let h = d
  for (let i = 1; i <= 500; i++) {
    const an = -i * (i - a)
    b += 2
    d = an * d + b
    if (Math.abs(d) < FPMIN) d = FPMIN
    c = b + an / c
    if (Math.abs(c) < FPMIN) c = FPMIN
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < EPS) break
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h
}

/** 卡方分布的右尾概率 P(X >= chi2) */
export function chi2PValue(chi2: number, df: number): number {
  if (!Number.isFinite(chi2) || df <= 0) return Number.NaN
  if (chi2 <= 0) return 1
  return Math.min(1, Math.max(0, gammaQ(df / 2, chi2 / 2)))
}
