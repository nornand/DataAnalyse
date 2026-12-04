import { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import { formatInteger, formatNumber, formatPercent } from '../../lib/format'
import { AXIS_STYLE, TOOLTIP_STYLE } from '../../lib/palette'
import { TYPE_LABELS, useAppStore } from '../../store'
import type { FieldType } from '../../types'
import { EChart } from '../EChart'
import { Badge, Card, Empty, StatTile } from '../ui'
import { DonutChart } from './charts'

export function OverviewTab() {
  const analysis = useAppStore((s) => s.analysis)
  const overview = analysis?.overview

  const typeData = useMemo(() => {
    if (!overview) return []
    return (Object.entries(overview.typeCounts) as Array<[FieldType, number]>)
      .filter(([, count]) => count > 0)
      .map(([type, count]) => ({ name: TYPE_LABELS[type], value: count }))
  }, [overview])

  const missingOption = useMemo<EChartsOption>(() => {
    const data = (overview?.missingByField ?? [])
      .filter((item) => item.missingRate > 0)
      .slice(0, 20)
      .reverse()
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        ...TOOLTIP_STYLE,
        formatter: (params) => {
          const list = Array.isArray(params) ? params : [params]
          const first = list[0] as { dataIndex?: number } | undefined
          const item = data[first?.dataIndex ?? 0]
          if (!item) return ''
          return `<b>${item.name}</b><br/>缺失：${formatInteger(item.missing)} 行<br/>缺失率：${formatPercent(
            item.missingRate,
          )}`
        },
      },
      grid: { left: 130, right: 56, top: 12, bottom: 28 },
      xAxis: {
        type: 'value',
        max: 100,
        ...AXIS_STYLE,
        axisLabel: { ...AXIS_STYLE.axisLabel, formatter: '{value}%' },
      },
      yAxis: { type: 'category', data: data.map((item) => item.name), ...AXIS_STYLE },
      series: [
        {
          type: 'bar',
          barWidth: '70%',
          data: data.map((item) => Number((item.missingRate * 100).toFixed(2))),
          itemStyle: {
            borderRadius: [0, 3, 3, 0],
            color: (params) => {
              const value = (params as { value?: number }).value ?? 0
              return value >= 30 ? '#ef4444' : value >= 10 ? '#f59e0b' : '#6366f1'
            },
          },
        },
      ],
    }
  }, [overview])

  if (!overview) return null

  const hasMissing = overview.missingByField.some((item) => item.missingRate > 0)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatTile label="数据行数" value={formatInteger(overview.rowCount)} hint="已剔除空行" />
        <StatTile
          label="字段数"
          value={overview.fieldCount}
          hint={`指标 ${overview.featureCount} · 标签 ${overview.labelCount} · 忽略 ${overview.ignoreCount}`}
        />
        <StatTile
          label="整体缺失率"
          value={formatPercent(overview.missingRate)}
          hint={`缺失单元格 ${formatInteger(overview.missingCells)}`}
        />
        <StatTile
          label="重复行"
          value={formatInteger(overview.duplicateRows)}
          hint={`占比 ${formatPercent(overview.duplicateRate)}`}
        />
        <StatTile
          label="常量字段"
          value={overview.constantFields.length}
          hint={overview.constantFields.length > 0 ? '无区分度，建议剔除' : '全部字段均有波动'}
        />
        <StatTile
          label="高相关特征对"
          value={overview.highCorrelationPairs.length}
          hint="|r| ≥ 0.8，可能存在共线性"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="字段类型分布">
          <DonutChart data={typeData} height={240} />
        </Card>
        <Card title="缺失率 Top 20" className="lg:col-span-2">
          {hasMissing ? (
            <EChart option={missingOption} height={240} />
          ) : (
            <Empty title="没有缺失值" description="所有字段均完整，可直接进入建模环节。" />
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="高相关特征对（|r| ≥ 0.8）">
          {overview.highCorrelationPairs.length === 0 ? (
            <Empty title="未发现强相关特征对" description="数值型字段两两之间的皮尔逊相关系数均低于 0.8。" />
          ) : (
            <div className="max-h-64 overflow-auto">
              <table className="min-w-full text-xs">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-left text-slate-500">
                    <th className="border-b border-slate-200 py-2 font-medium">字段 A</th>
                    <th className="border-b border-slate-200 py-2 font-medium">字段 B</th>
                    <th className="border-b border-slate-200 py-2 text-right font-medium">r</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.highCorrelationPairs.map((pair) => (
                    <tr key={`${pair.a}-${pair.b}`} className="hover:bg-slate-50">
                      <td className="border-b border-slate-100 py-1.5 text-slate-700">{pair.a}</td>
                      <td className="border-b border-slate-100 py-1.5 text-slate-700">{pair.b}</td>
                      <td className="border-b border-slate-100 py-1.5 text-right font-medium text-slate-800 tabular-nums">
                        {formatNumber(pair.r, 3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="高基数字段（唯一值占比 > 90%）">
          {overview.highCardinalityFields.length === 0 ? (
            <Empty title="没有高基数字段" description="类别型字段的取值分布较为集中。" />
          ) : (
            <div className="max-h-64 overflow-auto">
              <table className="min-w-full text-xs">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-left text-slate-500">
                    <th className="border-b border-slate-200 py-2 font-medium">字段</th>
                    <th className="border-b border-slate-200 py-2 text-right font-medium">唯一值</th>
                    <th className="border-b border-slate-200 py-2 text-right font-medium">占比</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.highCardinalityFields.map((item) => (
                    <tr key={item.name} className="hover:bg-slate-50">
                      <td className="border-b border-slate-100 py-1.5 text-slate-700">{item.name}</td>
                      <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                        {formatInteger(item.unique)}
                      </td>
                      <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                        {formatPercent(item.uniqueRate, 1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="数据质量提示">
          <div className="space-y-3 text-xs">
            <div>
              <p className="mb-1.5 font-medium text-slate-600">常量字段</p>
              {overview.constantFields.length === 0 ? (
                <p className="text-slate-400">无</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {overview.constantFields.map((name) => (
                    <Badge key={name} tone="amber">
                      {name}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="mb-1.5 font-medium text-slate-600">缺失率超过 30% 的字段</p>
              {overview.missingByField.filter((item) => item.missingRate > 0.3).length === 0 ? (
                <p className="text-slate-400">无</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {overview.missingByField
                    .filter((item) => item.missingRate > 0.3)
                    .map((item) => (
                      <Badge key={item.name} tone="rose">
                        {item.name} · {formatPercent(item.missingRate, 1)}
                      </Badge>
                    ))}
                </div>
              )}
            </div>
            <p className="rounded-lg bg-slate-50 px-3 py-2 leading-relaxed text-slate-500">
              建议：先剔除常量与高缺失字段，再处理高相关特征对（可保留其中业务含义更强的一个），
              随后进入「指标-标签分析」筛选有区分度的指标。
            </p>
          </div>
        </Card>
      </div>
    </div>
  )
}
