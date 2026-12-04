export function formatNumber(v: number | undefined | null, digits = 4): string {
  if (v === undefined || v === null || Number.isNaN(v) || !Number.isFinite(v)) return '—'
  const abs = Math.abs(v)
  if (abs === 0) return '0'
  if (abs >= 1e8) return `${(v / 1e8).toFixed(2)} 亿`
  if (abs >= 1e5) return `${(v / 1e4).toFixed(2)} 万`
  if (abs >= 1000) return v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (abs >= 0.01) return String(Number(v.toFixed(digits)))
  return v.toExponential(2)
}

export function formatPercent(v: number | undefined | null, digits = 2): string {
  if (v === undefined || v === null || Number.isNaN(v) || !Number.isFinite(v)) return '—'
  return `${(v * 100).toFixed(digits)}%`
}

export function formatInteger(v: number | undefined | null): string {
  if (v === undefined || v === null || Number.isNaN(v) || !Number.isFinite(v)) return '—'
  return Math.round(v).toLocaleString('zh-CN')
}

export function formatPValue(p: number | undefined | null): string {
  if (p === undefined || p === null || Number.isNaN(p)) return '—'
  if (p < 0.0001) return '< 0.0001'
  return p.toFixed(4)
}

export function formatDateTime(ts: number): string {
  if (!Number.isFinite(ts)) return '—'
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
