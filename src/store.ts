import { create } from 'zustand'
import { convertColumn } from './lib/parse/build'
import type { AnalysisResult, Dataset, FieldRole, FieldSchema, FieldType } from './types'
import { analysisClient } from './worker/client'

export type Step = 'import' | 'schema' | 'analysis'
export type AnalysisTab = 'overview' | 'distribution' | 'correlation' | 'label'

interface AppState {
  step: Step
  dataset: Dataset | null
  analysis: AnalysisResult | null
  analyzing: boolean
  progress: string
  error: string | null
  tab: AnalysisTab
  setDataset: (dataset: Dataset) => void
  updateField: (name: string, patch: Partial<Pick<FieldSchema, 'type' | 'role'>>) => void
  setRoleForAll: (role: FieldRole) => void
  restoreInference: () => void
  confirmSchema: () => Promise<void>
  setTab: (tab: AnalysisTab) => void
  setStep: (step: Step) => void
  setError: (error: string | null) => void
  reset: () => void
}

export const useAppStore = create<AppState>((set, get) => ({
  step: 'import',
  dataset: null,
  analysis: null,
  analyzing: false,
  progress: '',
  error: null,
  tab: 'overview',

  setDataset: (dataset) => set({ dataset, analysis: null, step: 'schema', error: null }),

  updateField: (name, patch) => {
    const ds = get().dataset
    if (!ds) return
    const index = ds.fields.findIndex((f) => f.name === name)
    if (index < 0) return
    const field = ds.fields[index]
    let columns = ds.columns
    let next: FieldSchema = { ...field, ...patch }
    if (patch.type && patch.type !== field.type) {
      const converted = convertColumn(ds.columns[index], field.type, patch.type)
      columns = ds.columns.slice()
      columns[index] = converted.column
      next = {
        ...next,
        missingCount: converted.missingCount,
        uniqueCount: converted.uniqueCount,
        invalidCount: converted.invalidCount,
        sampleValues: converted.samples,
      }
    }
    const fields = ds.fields.slice()
    fields[index] = next
    set({ dataset: { ...ds, fields, columns }, analysis: null })
  },

  setRoleForAll: (role) => {
    const ds = get().dataset
    if (!ds) return
    set({
      dataset: {
        ...ds,
        fields: ds.fields.map((f) => (f.role === 'ignore' ? f : { ...f, role })),
      },
      analysis: null,
    })
  },

  restoreInference: () => {
    const ds = get().dataset
    if (!ds) return
    const fields: FieldSchema[] = []
    const columns = ds.columns.slice()
    ds.fields.forEach((field, index) => {
      if (field.type !== field.inferredType) {
        const converted = convertColumn(ds.columns[index], field.type, field.inferredType)
        columns[index] = converted.column
        fields.push({
          ...field,
          type: field.inferredType,
          role: field.inferredRole,
          missingCount: converted.missingCount,
          uniqueCount: converted.uniqueCount,
          invalidCount: converted.invalidCount,
          sampleValues: converted.samples,
        })
      } else {
        fields.push({ ...field, role: field.inferredRole })
      }
    })
    set({ dataset: { ...ds, fields, columns }, analysis: null })
  },

  confirmSchema: async () => {
    const ds = get().dataset
    if (!ds) return
    set({ analyzing: true, progress: '正在准备数据…', error: null })
    analysisClient.onProgress((text) => set({ progress: text }))
    try {
      await analysisClient.init(ds)
      const result = await analysisClient.analyze(
        ds.fields.map((f) => ({ name: f.name, type: f.type, role: f.role })),
      )
      set({ analysis: result, step: 'analysis', analyzing: false, progress: '' })
    } catch (error) {
      set({
        analyzing: false,
        progress: '',
        error: error instanceof Error ? error.message : String(error),
      })
    }
  },

  setTab: (tab) => set({ tab }),
  setStep: (step) => set({ step }),
  setError: (error) => set({ error }),

  reset: () =>
    set({
      step: 'import',
      dataset: null,
      analysis: null,
      analyzing: false,
      progress: '',
      error: null,
      tab: 'overview',
    }),
}))

export const FIELD_TYPE_OPTIONS: Array<{ value: FieldType; label: string }> = [
  { value: 'numeric', label: '数值型' },
  { value: 'categorical', label: '字符型' },
  { value: 'boolean', label: '布尔型' },
  { value: 'datetime', label: '日期型' },
  { value: 'text', label: '文本型' },
  { value: 'id', label: '标识型' },
]

export const FIELD_ROLE_OPTIONS: Array<{ value: FieldRole; label: string }> = [
  { value: 'feature', label: '指标' },
  { value: 'label', label: '标签' },
  { value: 'ignore', label: '忽略' },
]

export const TYPE_LABELS: Record<FieldType, string> = {
  numeric: '数值型',
  categorical: '字符型',
  datetime: '日期型',
  boolean: '布尔型',
  text: '文本型',
  id: '标识型',
}
