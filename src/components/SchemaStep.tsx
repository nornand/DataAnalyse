import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, RotateCcw, Search } from 'lucide-react'
import { formatInteger, formatPercent } from '../lib/format'
import {
  FIELD_ROLE_OPTIONS,
  FIELD_TYPE_OPTIONS,
  TYPE_LABELS,
  useAppStore,
} from '../store'
import type { FieldRole, FieldType } from '../types'
import { Badge, Card } from './ui'

export function SchemaStep() {
  const dataset = useAppStore((s) => s.dataset)
  const updateField = useAppStore((s) => s.updateField)
  const setRoleForAll = useAppStore((s) => s.setRoleForAll)
  const restoreInference = useAppStore((s) => s.restoreInference)
  const confirmSchema = useAppStore((s) => s.confirmSchema)
  const setStep = useAppStore((s) => s.setStep)
  const [query, setQuery] = useState('')

  const counts = useMemo(() => {
    const result = { feature: 0, label: 0, ignore: 0 }
    for (const field of dataset?.fields ?? []) result[field.role]++
    return result
  }, [dataset])

  const fields = useMemo(() => {
    const list = dataset?.fields ?? []
    const q = query.trim().toLowerCase()
    return q ? list.filter((f) => f.name.toLowerCase().includes(q)) : list
  }, [dataset, query])

  if (!dataset) return null

  return (
    <div className="space-y-4">
      <Card
        title={`字段确认 · ${dataset.fileName}${dataset.sheetName ? ` / ${dataset.sheetName}` : ''}`}
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="indigo">指标 {counts.feature}</Badge>
            <Badge tone="emerald">标签 {counts.label}</Badge>
            <Badge tone="slate">忽略 {counts.ignore}</Badge>
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            共 {dataset.fields.length} 个字段、{formatInteger(dataset.rowCount)} 行。请确认每个字段的类型与角色，
            分析将按此配置执行。
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索字段名"
                className="w-40 rounded-lg border border-slate-200 py-1.5 pr-2.5 pl-8 text-xs text-slate-700 outline-none focus:border-indigo-400"
              />
            </div>
            <button
              type="button"
              onClick={() => setRoleForAll('feature')}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              非忽略字段全部设为指标
            </button>
            <button
              type="button"
              onClick={restoreInference}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复自动推断
            </button>
            <button
              type="button"
              onClick={() => setStep('import')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回导入
            </button>
          </div>
        </div>

        {counts.label === 0 ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              尚未指定标签字段。若要做“指标与标签相关性分析”，请将目标字段的角色设为「标签」；
              仅做分布与相关性分析时可忽略此提示。
            </span>
          </div>
        ) : null}
      </Card>

      <Card bodyClassName="p-0">
        <div className="max-h-[calc(100vh-290px)] min-h-[320px] overflow-auto">
          <table className="min-w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr className="text-left text-slate-500">
                <th className="w-10 border-b border-slate-200 px-3 py-2 text-right font-medium">#</th>
                <th className="border-b border-slate-200 px-3 py-2 font-medium">字段名</th>
                <th className="w-28 border-b border-slate-200 px-3 py-2 font-medium">类型</th>
                <th className="w-24 border-b border-slate-200 px-3 py-2 font-medium">角色</th>
                <th className="w-32 border-b border-slate-200 px-3 py-2 font-medium">缺失率</th>
                <th className="w-20 border-b border-slate-200 px-3 py-2 text-right font-medium">
                  唯一值
                </th>
                <th className="w-20 border-b border-slate-200 px-3 py-2 text-right font-medium">
                  解析失败
                </th>
                <th className="border-b border-slate-200 px-3 py-2 font-medium">推断依据</th>
                <th className="border-b border-slate-200 px-3 py-2 font-medium">样本值</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((field, index) => {
                const changed = field.type !== field.inferredType || field.role !== field.inferredRole
                return (
                  <tr key={field.name} className="hover:bg-slate-50/70">
                    <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-400 tabular-nums">
                      {index + 1}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-slate-800">{field.name}</span>
                        {changed ? (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-indigo-500"
                            title={`自动推断：${TYPE_LABELS[field.inferredType]}`}
                          />
                        ) : null}
                      </div>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2">
                      <select
                        value={field.type}
                        onChange={(e) =>
                          updateField(field.name, { type: e.target.value as FieldType })
                        }
                        className="w-full rounded-md border border-slate-200 px-2 py-1 pr-6 text-xs text-slate-700"
                      >
                        {FIELD_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2">
                      <select
                        value={field.role}
                        onChange={(e) =>
                          updateField(field.name, { role: e.target.value as FieldRole })
                        }
                        className={`w-full rounded-md border px-2 py-1 pr-6 text-xs ${
                          field.role === 'label'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : field.role === 'ignore'
                              ? 'border-slate-200 bg-slate-50 text-slate-400'
                              : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {FIELD_ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              field.missingCount / dataset.rowCount > 0.3
                                ? 'bg-rose-500'
                                : 'bg-indigo-500'
                            }`}
                            style={{
                              width: `${Math.min(100, (field.missingCount / dataset.rowCount) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="text-slate-600 tabular-nums">
                          {formatPercent(field.missingCount / dataset.rowCount, 1)}
                        </span>
                      </div>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-600 tabular-nums">
                      {formatInteger(field.uniqueCount)}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 text-right tabular-nums">
                      {field.invalidCount > 0 ? (
                        <span className="text-rose-600">{formatInteger(field.invalidCount)}</span>
                      ) : (
                        <span className="text-slate-300">0</span>
                      )}
                    </td>
                    <td className="max-w-[280px] border-b border-slate-100 px-3 py-2 text-slate-500">
                      <span className="line-clamp-2" title={field.reason}>
                        {field.reason}
                      </span>
                    </td>
                    <td className="max-w-[240px] border-b border-slate-100 px-3 py-2 text-slate-500">
                      <span className="line-clamp-1" title={field.sampleValues.join(' | ')}>
                        {field.sampleValues.join(' | ') || '—'}
                      </span>
                    </td>
                  </tr>
                )
              })}
              {fields.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-slate-400">
                    没有匹配的字段
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
          <p className="text-xs text-slate-500">
            类型决定图表与统计方法：数值型看分布与箱形图，字符型看频数分布，日期型看时间趋势。
          </p>
          <button
            type="button"
            onClick={() => void confirmSchema()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Check className="h-4 w-4" />
            确认并开始分析
          </button>
        </div>
      </Card>
    </div>
  )
}
