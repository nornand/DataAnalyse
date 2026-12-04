import type { FieldRole, FieldType } from '../../types'
import { isMissing, looksLikeDate, parseBoolean, parseDate, parseNumber } from './values'

export interface Inference {
  type: FieldType
  confidence: number
  reason: string
  missingCount: number
  uniqueCount: number
  /** 非空值中可解析为数字的个数 */
  numericCount: number
  /** 非空值个数 */
  validCount: number
}

const ID_NAME_RE = /(?:^|[_\s])(id|uid|uuid|guid|key|code|no|seq|index|rowid)(?:$|[_\s\d])/i
const ID_NAME_CN_RE = /编号|序号|编码|主键|流水号|订单号|身份证/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const LABEL_NAME_RE =
  /(?:^|[_\s])(label|labels|target|response|respond|y|flag|default|churn|bad|good|fraud|overdue|risk)(?:$|[_\s])/i
const LABEL_NAME_CN_RE = /标签|目标|是否|违约|好坏|响应|逾期|流失|欺诈|风险等级|信用等级|结果/

/** 单个字段的类型推断 */
export function inferField(name: string, values: string[]): Inference {
  const unique = new Set<string>()
  let missing = 0
  let valid = 0
  let numOk = 0
  let dateOk = 0
  let boolOk = 0
  let lenSum = 0
  let uuidLike = 0

  for (let i = 0; i < values.length; i++) {
    const raw = values[i]
    if (isMissing(raw)) {
      missing++
      continue
    }
    const s = raw.trim()
    valid++
    lenSum += s.length
    if (unique.size < 200_000) unique.add(s)
    if (parseNumber(s) !== null) {
      numOk++
      continue
    }
    if (parseBoolean(s) !== null) {
      boolOk++
      continue
    }
    if (looksLikeDate(s)) {
      if (parseDate(s) !== null) dateOk++
    } else if (UUID_RE.test(s)) {
      uuidLike++
    }
  }

  const uniqueCount = unique.size
  const base = { missingCount: missing, uniqueCount, numericCount: numOk, validCount: valid }

  if (valid === 0) {
    return { ...base, type: 'categorical', confidence: 0.3, reason: '全部为缺失值' }
  }

  const numRate = numOk / valid
  const dateRate = dateOk / valid
  const uniqueRate = uniqueCount / valid
  const avgLen = lenSum / valid

  if (boolOk === valid && uniqueCount <= 2) {
    return {
      ...base,
      type: 'boolean',
      confidence: 0.95,
      reason: '取值均为布尔型（true/false、是/否 等）',
    }
  }

  if (numRate === 1) {
    return { ...base, type: 'numeric', confidence: 0.98, reason: '非空值全部可解析为数值' }
  }

  if (numRate >= 0.9) {
    const bad = valid - numOk
    return {
      ...base,
      type: 'numeric',
      confidence: 0.75,
      reason: `${(numRate * 100).toFixed(1)}% 可解析为数值，另有 ${bad} 个值无法解析（将按缺失处理）`,
    }
  }

  if (dateRate >= 0.95) {
    return {
      ...base,
      type: 'datetime',
      confidence: 0.9,
      reason: `${(dateRate * 100).toFixed(1)}% 符合日期时间格式`,
    }
  }

  const idName = ID_NAME_RE.test(name) || ID_NAME_CN_RE.test(name)
  if (uniqueRate >= 0.99 && valid >= 20 && (idName || uuidLike / valid > 0.9)) {
    return {
      ...base,
      type: 'id',
      confidence: 0.85,
      reason: `唯一值占比 ${(uniqueRate * 100).toFixed(1)}%，符合标识字段特征`,
    }
  }

  if (uniqueRate > 0.5 && avgLen > 20) {
    return {
      ...base,
      type: 'text',
      confidence: 0.7,
      reason: `唯一值占比 ${(uniqueRate * 100).toFixed(1)}%，平均长度 ${avgLen.toFixed(0)}，疑似自由文本`,
    }
  }

  return {
    ...base,
    type: 'categorical',
    confidence: 0.8,
    reason:
      numRate >= 0.5
        ? `唯一值 ${uniqueCount} 个；其中 ${(numRate * 100).toFixed(1)}% 可解析为数值，若为数值字段请手动切换类型`
        : `唯一值 ${uniqueCount} 个，按类别型处理`,
  }
}

export interface RoleInference {
  role: FieldRole
  reason: string
}

/** 字段角色（指标 / 标签 / 忽略）推断 */
export function inferRole(
  name: string,
  type: FieldType,
  uniqueCount: number,
  validCount: number,
  rowCount: number,
): RoleInference {
  if (validCount === 0) return { role: 'ignore', reason: '全部缺失，无信息量' }
  if (type === 'id') return { role: 'ignore', reason: '标识字段，不参与建模' }
  if (type === 'text') return { role: 'ignore', reason: '自由文本，需先做特征工程' }
  if (uniqueCount <= 1) return { role: 'ignore', reason: '取值恒定，无区分度' }
  if (LABEL_NAME_RE.test(name) || LABEL_NAME_CN_RE.test(name)) {
    return { role: 'label', reason: '字段名符合标签命名特征' }
  }
  if (rowCount >= 50 && uniqueCount === rowCount && type === 'numeric') {
    return { role: 'ignore', reason: '取值全部唯一，疑似标识或连续编号' }
  }
  return { role: 'feature', reason: '默认作为建模指标' }
}
