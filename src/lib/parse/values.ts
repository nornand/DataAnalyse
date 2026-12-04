/** 缺失值标记（小写比较） */
const MISSING_TOKENS = new Set([
  '',
  'na',
  'n/a',
  'nan',
  'null',
  'none',
  'nil',
  '#n/a',
  '#null!',
  '#value!',
  '-',
  '--',
  '—',
  '?',
  'undefined',
])

export function isMissing(raw: string): boolean {
  return MISSING_TOKENS.has(raw.trim().toLowerCase())
}

const NUMBER_RE = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][-+]?\d+)?$/

/**
 * 解析数值：支持千分位、货币符号、百分号（百分号仅剥离，不缩放）。
 * 无法解析时返回 null。
 */
export function parseNumber(raw: string): number | null {
  let t = raw.trim()
  if (!t) return null
  if (t.endsWith('%')) t = t.slice(0, -1).trim()
  if (t.length > 1 && '$¥€£'.includes(t[0])) t = t.slice(1).trim()
  if (!NUMBER_RE.test(t)) return null
  const n = Number(t.replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}

function buildDate(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number | null {
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null
  if (h > 23 || mi > 59 || s > 59) return null
  const t = Date.UTC(y, mo - 1, d, h, mi, s)
  if (Number.isNaN(t)) return null
  const check = new Date(t)
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null
  return t
}

const ISO_LIKE =
  /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/
const COMPACT = /^(\d{4})(\d{2})(\d{2})$/
const SLASHED = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/
const YEAR_MONTH = /^(\d{4})[-/.年](\d{1,2})月?$/

/** 解析日期时间，返回 UTC 毫秒时间戳；无法解析返回 null */
export function parseDate(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null

  let m = ISO_LIKE.exec(s)
  if (m) return buildDate(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))

  m = COMPACT.exec(s)
  if (m) return buildDate(+m[1], +m[2], +m[3])

  m = SLASHED.exec(s)
  if (m) {
    let y = +m[3]
    if (y < 100) y += y < 70 ? 2000 : 1900
    const a = +m[1]
    const b = +m[2]
    // 默认按 月/日/年 解释；若首段超过 12 则按 日/月/年
    const [mo, d] = a > 12 ? [b, a] : [a, b]
    return buildDate(y, mo, d, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  }

  m = YEAR_MONTH.exec(s)
  if (m) return buildDate(+m[1], +m[2], 1)

  return null
}

const TRUE_TOKENS = new Set(['true', 'yes', 'y', 't', '是', '真', '对'])
const FALSE_TOKENS = new Set(['false', 'no', 'n', 'f', '否', '假', '错'])

export function parseBoolean(raw: string): boolean | null {
  const s = raw.trim().toLowerCase()
  if (TRUE_TOKENS.has(s)) return true
  if (FALSE_TOKENS.has(s)) return false
  return null
}

/** 是否为“看起来像日期”的字符串（用于避免把普通数字当日期） */
export function looksLikeDate(raw: string): boolean {
  const s = raw.trim()
  return ISO_LIKE.test(s) || COMPACT.test(s) || SLASHED.test(s) || YEAR_MONTH.test(s)
}

export function formatDate(ts: number): string {
  if (!Number.isFinite(ts)) return ''
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  const base = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  const h = d.getUTCHours()
  const mi = d.getUTCMinutes()
  return h || mi ? `${base} ${pad(h)}:${pad(mi)}` : base
}
