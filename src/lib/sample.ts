/** 内置示例数据：用于快速体验完整分析流程 */

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CITIES = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '西安']
const EDUCATION = ['高中及以下', '本科', '硕士', '博士']
const EMPLOYMENT = ['上班族', '个体经营', '自由职业', '无业']
const REMARKS = [
  '',
  '',
  '',
  '',
  '',
  '客户主动咨询还款计划',
  '近期频繁申请多笔贷款，需关注共债风险',
  '收入流水稳定，建议维持当前额度',
]

export function buildSampleRows(rowCount = 3000): string[][] {
  const rand = mulberry32(20241204)
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
  const normal = () => {
    const u = Math.max(rand(), 1e-9)
    const v = Math.max(rand(), 1e-9)
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }

  const header = [
    'customer_id',
    'age',
    'monthly_income',
    'debt_ratio',
    'credit_history_months',
    'loan_amount',
    'overdue_3m',
    'city',
    'education',
    'employment_type',
    'apply_date',
    'is_default',
    'remark',
  ]
  const rows: string[][] = [header]

  for (let i = 0; i < rowCount; i++) {
    const age = Math.round(22 + Math.abs(normal()) * 9 + rand() * 20)
    const income = Math.round(Math.exp(9.4 + normal() * 0.45))
    const debtRatio = Math.min(0.98, Math.max(0.02, 0.32 + normal() * 0.16))
    const historyMonths = Math.round(Math.max(0, 60 + normal() * 45))
    const loanAmount = Math.round(Math.exp(9.6 + normal() * 0.7) / 100) * 100
    const overdue = Math.max(0, Math.round(Math.abs(normal()) * 0.8 - 0.2))
    const city = pick(CITIES)
    const education = pick(EDUCATION)
    const employment = pick(EMPLOYMENT)

    const logit =
      -3.4 +
      0.022 * (age - 40) +
      2.6 * (debtRatio - 0.32) +
      0.9 * overdue -
      0.006 * (historyMonths - 60) -
      0.35 * (education === '硕士' || education === '博士' ? 1 : 0) +
      (employment === '无业' ? 0.9 : 0) +
      normal() * 0.4
    const prob = 1 / (1 + Math.exp(-logit))
    const isDefault = rand() < prob ? 1 : 0

    const month = 1 + Math.floor(rand() * 12)
    const day = 1 + Math.floor(rand() * 28)
    const date = `2024-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

    const row = [
      `CUST${String(i + 1).padStart(6, '0')}`,
      String(age),
      String(income),
      debtRatio.toFixed(4),
      String(historyMonths),
      String(loanAmount),
      String(overdue),
      city,
      education,
      employment,
      date,
      String(isDefault),
      pick(REMARKS),
    ]

    // 注入少量缺失值，模拟真实脏数据
    if (rand() < 0.03) row[2] = ''
    if (rand() < 0.05) row[3] = ''
    if (rand() < 0.02) row[4] = ''
    if (rand() < 0.04) row[8] = ''
    if (rand() < 0.01) row[6] = 'NA'

    rows.push(row)
  }
  return rows
}
