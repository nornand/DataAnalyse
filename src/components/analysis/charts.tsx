import { useMemo } from 'react'
import type { EChartsOption } from 'echarts'
import { formatInteger, formatNumber, formatPercent } from '../../lib/format'
import { AXIS_STYLE, CHART_COLORS, TOOLTIP_STYLE } from '../../lib/palette'
import type { BoxStats, CrosstabResult, Histogram, ScatterResult, ValueCount } from '../../types'
import { EChart } from '../EChart'

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

export function HistogramChart({
  histogram,
  height = 300,
  format = (v: number) => formatNumber(v),
}: {
  histogram: Histogram
  height?: number
  format?: (v: number) => string
}) {
  const option = useMemo<EChartsOption>(() => {
    const { counts, edges } = histogram
    const labels = counts.map((_, i) => `${format(edges[i])} ~ ${format(edges[i + 1])}`)
    return {
      tooltip: {
        trigger: 'axis',
        ...TOOLTIP_STYLE,
        formatter: (params) => {
          const list = Array.isArray(params) ? params : [params]
          const first = list[0] as { dataIndex?: number } | undefined
          const index = first?.dataIndex ?? 0
          const total = counts.reduce((s, v) => s + v, 0)
          return `${labels[index]}<br/>频数：<b>${formatInteger(counts[index])}</b>（${formatPercent(
            total > 0 ? counts[index] / total : 0,
          )}）`
        },
      },
      grid: { left: 56, right: 20, top: 24, bottom: 58 },
      xAxis: {
        type: 'category',
        data: labels,
        ...AXIS_STYLE,
        axisLabel: {
          ...AXIS_STYLE.axisLabel,
          interval: Math.max(0, Math.ceil(counts.length / 10) - 1),
          rotate: counts.length > 12 ? 30 : 0,
        },
      },
      yAxis: { type: 'value', name: '频数', ...AXIS_STYLE },
      series: [
        {
          type: 'bar',
          data: counts,
          barWidth: '94%',
          itemStyle: { color: CHART_COLORS[0], borderRadius: [2, 2, 0, 0] },
        },
      ],
    }
  }, [histogram, format])

  return <EChart option={option} height={height} />
}

export interface BoxItem {
  name: string
  box: BoxStats
}

export function BoxPlotChart({
  items,
  height = 240,
  horizontal = true,
  xName,
}: {
  items: BoxItem[]
  height?: number
  horizontal?: boolean
  xName?: string
}) {
  const option = useMemo<EChartsOption>(() => {
    const categories = items.map((item) => truncate(item.name, 14))
    const boxData = items.map((item) => [
      item.box.lowerWhisker,
      item.box.q1,
      item.box.median,
      item.box.q3,
      item.box.upperWhisker,
    ])
    const outliers: Array<[number, number]> = []
    items.forEach((item, index) => {
      for (const v of item.box.outliers) {
        outliers.push(horizontal ? [v, index] : [index, v])
      }
    })

    const valueAxis = {
      type: 'value' as const,
      scale: true,
      name: horizontal ? xName : undefined,
      ...AXIS_STYLE,
    }
    const categoryAxis = {
      type: 'category' as const,
      data: categories,
      ...AXIS_STYLE,
    }

    return {
      tooltip: {
        trigger: 'item',
        ...TOOLTIP_STYLE,
        formatter: (params) => {
          const p = params as { seriesType?: string; data?: unknown; dataIndex?: number }
          if (p.seriesType === 'scatter') {
            const value = (p.data as [number, number])[horizontal ? 0 : 1]
            return `异常值：<b>${formatNumber(value)}</b>`
          }
          const index = p.dataIndex ?? 0
          const box = items[index]?.box
          if (!box) return ''
          return [
            `<b>${items[index].name}</b>`,
            `上须：${formatNumber(box.upperWhisker)}`,
            `Q3：${formatNumber(box.q3)}`,
            `中位数：${formatNumber(box.median)}`,
            `Q1：${formatNumber(box.q1)}`,
            `下须：${formatNumber(box.lowerWhisker)}`,
            `异常值：${box.outliers.length} 个（抽样显示）`,
          ].join('<br/>')
        },
      },
      grid: { left: horizontal ? 56 : 70, right: 24, top: 24, bottom: 32 },
      xAxis: horizontal ? valueAxis : categoryAxis,
      yAxis: horizontal ? categoryAxis : valueAxis,
      series: [
        {
          name: '箱形图',
          type: 'boxplot',
          data: boxData,
          itemStyle: { color: '#eef2ff', borderColor: CHART_COLORS[0], borderWidth: 1.5 },
        },
        {
          name: '异常值',
          type: 'scatter',
          data: outliers,
          symbolSize: 4,
          itemStyle: { color: '#ef4444', opacity: 0.55 },
        },
      ],
    }
  }, [items, horizontal, xName])

  return <EChart option={option} height={height} />
}

export function ValueBarChart({
  values,
  height = 320,
  color = CHART_COLORS[0],
}: {
  values: ValueCount[]
  height?: number
  color?: string
}) {
  const option = useMemo<EChartsOption>(() => {
    const data = values.slice(0, 20).reverse()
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
          return `<b>${item.value}</b><br/>数量：${formatInteger(item.count)}<br/>占比：${formatPercent(
            item.rate,
          )}`
        },
      },
      grid: { left: 110, right: 56, top: 12, bottom: 28 },
      xAxis: { type: 'value', ...AXIS_STYLE },
      yAxis: {
        type: 'category',
        data: data.map((d) => truncate(d.value, 14)),
        ...AXIS_STYLE,
      },
      series: [
        {
          type: 'bar',
          data: data.map((d) => d.count),
          barWidth: '70%',
          itemStyle: { color, borderRadius: [0, 3, 3, 0] },
          label: {
            show: true,
            position: 'right',
            color: '#667085',
            fontSize: 11,
            formatter: (params) => {
              const item = data[(params as { dataIndex: number }).dataIndex]
              return item ? formatPercent(item.rate, 1) : ''
            },
          },
        },
      ],
    }
  }, [values, color])

  return <EChart option={option} height={height} />
}

export function DonutChart({
  data,
  height = 240,
}: {
  data: Array<{ name: string; value: number }>
  height?: number
}) {
  const option = useMemo<EChartsOption>(
    () => ({
      tooltip: {
        trigger: 'item',
        ...TOOLTIP_STYLE,
        formatter: (params) => {
          const p = params as { name: string; value: number; percent: number }
          return `<b>${p.name}</b><br/>数量：${formatInteger(p.value)}<br/>占比：${p.percent}%`
        },
      },
      legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11, color: '#667085' } },
      color: CHART_COLORS,
      series: [
        {
          type: 'pie',
          radius: ['45%', '70%'],
          center: ['50%', '45%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: '#fff', borderWidth: 2 },
          label: { show: false },
          data,
        },
      ],
    }),
    [data],
  )

  return <EChart option={option} height={height} />
}

export function ScatterChart({
  result,
  height = 340,
}: {
  result: ScatterResult
  height?: number
}) {
  const option = useMemo<EChartsOption>(() => {
    const grouped = new Map<string, Array<[number, number]>>()
    for (const point of result.points) {
      const key = point.g ?? ''
      let list = grouped.get(key)
      if (!list) {
        list = []
        grouped.set(key, list)
      }
      list.push([point.x, point.y])
    }

    const series: NonNullable<EChartsOption['series']> = []
    const keys = Array.from(grouped.keys())
    keys.slice(0, 10).forEach((key, index) => {
      series.push({
        name: key || '样本',
        type: 'scatter',
        data: grouped.get(key)!,
        symbolSize: 4,
        itemStyle: { color: CHART_COLORS[index % CHART_COLORS.length], opacity: 0.45 },
      })
    })

    if (result.ols && result.points.length > 1) {
      let minX = Infinity
      let maxX = -Infinity
      for (const point of result.points) {
        if (point.x < minX) minX = point.x
        if (point.x > maxX) maxX = point.x
      }
      series.push({
        name: '拟合直线',
        type: 'line',
        data: [
          [minX, result.ols.slope * minX + result.ols.intercept],
          [maxX, result.ols.slope * maxX + result.ols.intercept],
        ],
        symbol: 'none',
        lineStyle: { color: '#ef4444', width: 2 },
        tooltip: { show: false },
      })
    }

    return {
      tooltip: {
        trigger: 'item',
        ...TOOLTIP_STYLE,
        formatter: (params) => {
          const p = params as { seriesName?: string; data?: [number, number] }
          const data = p.data
          if (!data) return ''
          return `${result.xName}：<b>${formatNumber(data[0])}</b><br/>${result.yName}：<b>${formatNumber(
            data[1],
          )}</b>${p.seriesName && p.seriesName !== '样本' ? `<br/>${p.seriesName}` : ''}`
        },
      },
      legend: keys.length > 1 ? { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11 } } : undefined,
      grid: { left: 60, right: 24, top: 28, bottom: keys.length > 1 ? 44 : 36 },
      xAxis: { type: 'value', name: result.xName, scale: true, ...AXIS_STYLE },
      yAxis: { type: 'value', name: result.yName, scale: true, ...AXIS_STYLE },
      series,
    }
  }, [result])

  return <EChart option={option} height={height} />
}

export function StackedRateChart({
  data,
  height = 340,
}: {
  data: CrosstabResult
  height?: number
}) {
  const option = useMemo<EChartsOption>(() => {
    const series = data.groups.map((group, gi) => ({
      name: truncate(group, 14),
      type: 'bar' as const,
      stack: 'total',
      barWidth: '60%',
      itemStyle: { color: CHART_COLORS[gi % CHART_COLORS.length] },
      data: data.categories.map((_, ci) => Number((data.rowRates[ci][gi] * 100).toFixed(2))),
    }))
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        ...TOOLTIP_STYLE,
        formatter: (params) => {
          const list = Array.isArray(params) ? params : [params]
          const first = list[0] as { dataIndex?: number } | undefined
          const ci = first?.dataIndex ?? 0
          const lines = [`<b>${data.categories[ci]}</b>`]
          for (const p of list as Array<{ seriesName: string; dataIndex: number }>) {
            const gi = data.groups.findIndex((g) => truncate(g, 14) === p.seriesName)
            lines.push(
              `${p.seriesName}：${formatInteger(data.counts[ci][gi] ?? 0)}（${formatPercent(
                data.rowRates[ci][gi] ?? 0,
                1,
              )}）`,
            )
          }
          return lines.join('<br/>')
        },
      },
      legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11 } },
      grid: { left: 56, right: 20, top: 20, bottom: 64 },
      xAxis: {
        type: 'category',
        data: data.categories.map((c) => truncate(c, 12)),
        ...AXIS_STYLE,
        axisLabel: { ...AXIS_STYLE.axisLabel, rotate: data.categories.length > 8 ? 30 : 0 },
      },
      yAxis: { type: 'value', name: '占比 %', max: 100, ...AXIS_STYLE },
      series,
    }
  }, [data])

  return <EChart option={option} height={height} />
}
