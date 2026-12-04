import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ECharts, EChartsOption } from 'echarts'
import { formatInteger, formatNumber } from '../../lib/format'
import { TOOLTIP_STYLE } from '../../lib/palette'
import { useAppStore } from '../../store'
import type { ScatterResult } from '../../types'
import { analysisClient } from '../../worker/client'
import { EChart } from '../EChart'
import { Card, Empty, StatTile } from '../ui'
import { ScatterChart } from './charts'

type Method = 'pearson' | 'spearman'

const METHOD_LABELS: Record<Method, string> = {
  pearson: 'Pearson（线性）',
  spearman: 'Spearman（秩）',
}

export function CorrelationTab() {
  const analysis = useAppStore((s) => s.analysis)
  const correlation = analysis?.correlation
  const fields = useMemo(() => correlation?.fields ?? [], [correlation])
  const [method, setMethod] = useState<Method>('pearson')
  const [pair, setPair] = useState<{ x: string; y: string } | null>(null)
  const [scatter, setScatter] = useState<ScatterResult | null>(null)
  const [loading, setLoading] = useState(false)

  const matrix = method === 'pearson' ? correlation?.pearson : correlation?.spearman

  const topPairs = useMemo(() => {
    if (!matrix) return []
    const list: Array<{ a: string; b: string; r: number; i: number; j: number }> = []
    for (let i = 0; i < fields.length; i++) {
      for (let j = i + 1; j < fields.length; j++) {
        const r = matrix[i][j]
        if (Number.isNaN(r) || Math.abs(r) < 0.5) continue
        list.push({ a: fields[i], b: fields[j], r, i, j })
      }
    }
    return list.sort((x, y) => Math.abs(y.r) - Math.abs(x.r)).slice(0, 30)
  }, [matrix, fields])

  // 默认选中相关性最强的一对
  useEffect(() => {
    if (pair || fields.length < 2 || !correlation) return
    let best: { x: string; y: string; value: number } | null = null
    for (let i = 0; i < fields.length; i++) {
      for (let j = i + 1; j < fields.length; j++) {
        const r = correlation.pearson[i][j]
        if (Number.isNaN(r)) continue
        if (!best || Math.abs(r) > best.value) {
          best = { x: fields[i], y: fields[j], value: Math.abs(r) }
        }
      }
    }
    if (best) setPair({ x: best.x, y: best.y })
  }, [correlation, fields, pair])

  useEffect(() => {
    if (!pair) return
    let cancelled = false
    setLoading(true)
    analysisClient
      .scatter({ x: pair.x, y: pair.y, maxPoints: 4000 })
      .then((result) => {
        if (!cancelled) {
          setScatter(result)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [pair])

  const clickRef = useRef<(i: number, j: number) => void>(() => {})
  useEffect(() => {
    clickRef.current = (i, j) => {
      if (i === j) return
      const x = fields[i]
      const y = fields[j]
      if (x && y) setPair({ x, y })
    }
  }, [fields])

  const handleChart = useCallback((chart: ECharts) => {
    chart.on('click', (params) => {
      const data = params.data as unknown
      if (Array.isArray(data)) clickRef.current(Number(data[0]), Number(data[1]))
    })
  }, [])

  const heatmapOption = useMemo<EChartsOption>(() => {
    if (!matrix) return {}
    const cells: Array<[number, number, number | null]> = []
    for (let i = 0; i < fields.length; i++) {
      for (let j = 0; j < fields.length; j++) {
        const v = matrix[i][j]
        cells.push([j, i, Number.isNaN(v) ? null : Number(v.toFixed(3))])
      }
    }
    const dense = fields.length > 14
    return {
      tooltip: {
        position: 'top',
        ...TOOLTIP_STYLE,
        formatter: (params) => {
          const data = (params as { data?: [number, number, number | null] }).data
          if (!data) return ''
          const value = data[2]
          return `${fields[data[1]]} × ${fields[data[0]]}<br/>相关系数：<b>${
            value === null ? '—' : formatNumber(value, 3)
          }</b>`
        },
      },
      grid: { left: 110, right: 20, top: 16, bottom: 96 },
      xAxis: {
        type: 'category',
        data: fields,
        axisLine: { lineStyle: { color: '#d0d5dd' } },
        axisLabel: { color: '#667085', fontSize: 10, interval: 0, rotate: 45 },
        splitArea: { show: false },
      },
      yAxis: {
        type: 'category',
        data: fields,
        axisLine: { lineStyle: { color: '#d0d5dd' } },
        axisLabel: { color: '#667085', fontSize: 10, interval: 0 },
        splitArea: { show: false },
      },
      visualMap: {
        min: -1,
        max: 1,
        calculable: true,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        itemWidth: 12,
        itemHeight: 140,
        textStyle: { color: '#667085', fontSize: 11 },
        inRange: { color: ['#2563eb', '#f8fafc', '#dc2626'] },
      },
      series: [
        {
          type: 'heatmap',
          data: cells,
          itemStyle: { borderColor: '#fff', borderWidth: fields.length > 30 ? 0 : 1 },
          label: {
            show: !dense,
            fontSize: 10,
            formatter: (params) => {
              const data = (params as { data?: [number, number, number | null] }).data
              if (!data || data[2] === null) return ''
              return data[2].toFixed(2)
            },
          },
          emphasis: { itemStyle: { borderColor: '#101828', borderWidth: 1.5 } },
        },
      ],
    }
  }, [matrix, fields])

  if (!analysis) return null

  if (fields.length < 2) {
    return (
      <Empty
        title="可用于相关性分析的数值型字段不足"
        description="请在「字段确认」中将至少两个数值型字段的角色设为指标或标签。"
      />
    )
  }

  const pairValues = pair
    ? {
        pearson: correlation?.pearson[fields.indexOf(pair.x)]?.[fields.indexOf(pair.y)],
        spearman: correlation?.spearman[fields.indexOf(pair.x)]?.[fields.indexOf(pair.y)],
      }
    : null

  return (
    <div className="space-y-4">
      <Card
        title="相关性热力图"
        extra={
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
            {(['pearson', 'spearman'] as Method[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMethod(item)}
                className={`rounded-md px-2.5 py-1 text-xs transition ${
                  method === item
                    ? 'bg-white text-slate-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {METHOD_LABELS[item]}
              </button>
            ))}
          </div>
        }
      >
        <p className="mb-2 text-xs text-slate-500">
          仅包含角色为「指标」或「标签」的数值型字段，成对剔除缺失值。点击任意单元格查看两字段的散点关系。
        </p>
        <EChart
          option={heatmapOption}
          height={Math.min(760, Math.max(380, fields.length * 22 + 140))}
          onEvent={handleChart}
        />
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card
          title={pair ? `${pair.x} × ${pair.y}` : '散点关系'}
          className="xl:col-span-2"
          extra={
            pairValues ? (
              <span className="text-xs text-slate-500 tabular-nums">
                Pearson {formatNumber(pairValues.pearson, 3)} · Spearman{' '}
                {formatNumber(pairValues.spearman, 3)}
              </span>
            ) : null
          }
        >
          {loading ? (
            <div className="flex h-[340px] items-center justify-center text-xs text-slate-400">
              正在生成散点图…
            </div>
          ) : scatter ? (
            <>
              <ScatterChart result={scatter} height={340} />
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <StatTile label="有效样本" value={formatInteger(scatter.total)} />
                <StatTile label="抽样绘制" value={formatInteger(scatter.sampled)} />
                <StatTile
                  label="拟合 R²"
                  value={scatter.ols ? formatNumber(scatter.ols.r2, 3) : '—'}
                />
                <StatTile
                  label="拟合斜率"
                  value={scatter.ols ? formatNumber(scatter.ols.slope, 4) : '—'}
                />
              </div>
            </>
          ) : (
            <Empty title="点击热力图单元格或下方列表查看散点关系" />
          )}
        </Card>

        <Card title={`较强相关特征对（|r| ≥ 0.5，${METHOD_LABELS[method].split('（')[0]}）`}>
          {topPairs.length === 0 ? (
            <Empty title="没有较强相关的特征对" description="当前方法下所有数值字段两两相关均低于 0.5。" />
          ) : (
            <div className="max-h-[430px] overflow-auto">
              <table className="min-w-full text-xs">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-left text-slate-500">
                    <th className="border-b border-slate-200 py-2 font-medium">字段 A</th>
                    <th className="border-b border-slate-200 py-2 font-medium">字段 B</th>
                    <th className="border-b border-slate-200 py-2 text-right font-medium">r</th>
                  </tr>
                </thead>
                <tbody>
                  {topPairs.map((item) => {
                    const active = pair?.x === item.a && pair?.y === item.b
                    return (
                      <tr
                        key={`${item.a}-${item.b}`}
                        onClick={() => setPair({ x: item.a, y: item.b })}
                        className={`cursor-pointer ${
                          active ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="border-b border-slate-100 py-1.5 text-slate-700">{item.a}</td>
                        <td className="border-b border-slate-100 py-1.5 text-slate-700">{item.b}</td>
                        <td className="border-b border-slate-100 py-1.5 text-right font-medium text-slate-800 tabular-nums">
                          {formatNumber(item.r, 3)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
