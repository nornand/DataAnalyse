export type FieldType = 'numeric' | 'categorical' | 'datetime' | 'boolean' | 'text' | 'id'

export type FieldRole = 'feature' | 'label' | 'ignore'

export interface FieldSchema {
  name: string
  /** 用户确认后的类型 */
  type: FieldType
  /** 自动推断的类型 */
  inferredType: FieldType
  role: FieldRole
  inferredRole: FieldRole
  /** 推断置信度 0~1 */
  confidence: number
  /** 推断依据 / 风险提示 */
  reason: string
  missingCount: number
  uniqueCount: number
  /** 无法按当前类型解析的值数量（解析失败的脏数据） */
  invalidCount: number
  sampleValues: string[]
}

export interface ColumnData {
  name: string
  /** numeric / datetime 使用，NaN 表示缺失 */
  numbers?: Float64Array
  /** categorical / boolean / text / id 使用，'' 表示缺失 */
  strings?: string[]
}

export interface Dataset {
  fileName: string
  /** Excel 工作表名 */
  sheetName?: string
  rowCount: number
  fields: FieldSchema[]
  columns: ColumnData[]
  /** 原始文本预览（前若干行），用于表格展示 */
  preview: string[][]
  previewFields: string[]
}

/* ---------------- 分析结果 ---------------- */

export interface NumericStats {
  count: number
  mean: number
  std: number
  min: number
  max: number
  sum: number
  q1: number
  median: number
  q3: number
  p5: number
  p95: number
  p99: number
  skew: number
  kurtosis: number
  zeroRate: number
  outlierCount: number
  outlierRate: number
}

export interface BoxStats {
  min: number
  q1: number
  median: number
  q3: number
  max: number
  lowerFence: number
  upperFence: number
  lowerWhisker: number
  upperWhisker: number
  outliers: number[]
}

export interface Histogram {
  /** 各箱计数 */
  counts: number[]
  /** 边界，长度 = counts.length + 1 */
  edges: number[]
}

export interface ValueCount {
  value: string
  count: number
  rate: number
}

export interface FieldProfile {
  name: string
  type: FieldType
  role: FieldRole
  count: number
  missing: number
  missingRate: number
  unique: number
  invalidCount: number
  stats?: NumericStats
  histogram?: Histogram
  box?: BoxStats
  topValues?: ValueCount[]
  mode?: string
  modeRate?: number
  dateRange?: { min: number; max: number }
}

export interface AssociationRow {
  feature: string
  featureType: FieldType
  missingRate: number
  unique: number
  method: string
  /** 主指标绝对值，用于排序与强度条 */
  strength: number
  pearson?: number
  spearman?: number
  eta?: number
  ks?: number
  auc?: number
  iv?: number
  chi2?: number
  pValue?: number
  cramersV?: number
  /** 二分类标签下各分箱的 WOE 明细 */
  bins?: Array<{ label: string; total: number; badRate: number; woe: number; iv: number }>
}

export interface LabelAnalysis {
  label: string
  labelType: FieldType
  kind: 'binary' | 'multiclass' | 'regression'
  /** 二分类时的正类（少数类）取值 */
  positiveClass?: string
  classes: ValueCount[]
  rows: AssociationRow[]
}

export interface CorrelationResult {
  fields: string[]
  pearson: number[][]
  spearman: number[][]
}

export interface OverviewResult {
  rowCount: number
  fieldCount: number
  featureCount: number
  labelCount: number
  ignoreCount: number
  totalCells: number
  missingCells: number
  missingRate: number
  duplicateRows: number
  duplicateRate: number
  typeCounts: Record<FieldType, number>
  missingByField: Array<{ name: string; missingRate: number; missing: number }>
  constantFields: string[]
  highCardinalityFields: Array<{ name: string; unique: number; uniqueRate: number }>
  highCorrelationPairs: Array<{ a: string; b: string; r: number }>
}

export interface AnalysisResult {
  overview: OverviewResult
  profiles: FieldProfile[]
  correlation: CorrelationResult
  labels: LabelAnalysis[]
}

export interface ScatterPoint {
  x: number
  y: number
  g?: string
}

export interface ScatterResult {
  points: ScatterPoint[]
  total: number
  sampled: number
  ols: { slope: number; intercept: number; r2: number } | null
  xName: string
  yName: string
  groupName?: string
}

export interface GroupBoxResult {
  feature: string
  group: string
  groups: Array<{ group: string; count: number; box: BoxStats; mean: number }>
}

export interface CrosstabResult {
  feature: string
  group: string
  categories: string[]
  groups: string[]
  /** matrix[i][j]：categories[i] 在 groups[j] 中的行数 */
  counts: number[][]
  rowRates: number[][]
}

export interface FieldSpec {
  name: string
  type: FieldType
  role: FieldRole
}

/* ---------------- Worker 协议 ---------------- */

export type WorkerRequest =
  | { id: number; type: 'init'; dataset: Dataset }
  | { id: number; type: 'analyze'; fields: FieldSpec[] }
  | { id: number; type: 'scatter'; x: string; y: string; groupBy?: string; maxPoints?: number }
  | { id: number; type: 'groupBox'; feature: string; group: string }
  | { id: number; type: 'crosstab'; feature: string; group: string }

export type WorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string }
  | { id: number; progress: string }
