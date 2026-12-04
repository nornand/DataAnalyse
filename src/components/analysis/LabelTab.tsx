import { useEffect, useMemo, useState } from 'react'
import { formatInteger, formatNumber, formatPercent, formatPValue } from '../../lib/format'
import { TYPE_LABELS, useAppStore } from '../../store'
import type { AssociationRow, CrosstabResult, GroupBoxResult, ScatterResult } from '../../types'
import { analysisClient } from '../../worker/client'
import { Badge, Card, Empty, StatTile } from '../ui'
import { BoxPlotChart, HistogramChart, ScatterChart, StackedRateChart, ValueBarChart } from './charts'

const KIND_LABELS = {
  binary: '二分类',
  multiclass: '多分类',
  regression: '回归（数值标签）',
} as const

interface Detail {
  groupBox?: GroupBoxResult
  crosstab?: CrosstabResult
  scatter?: ScatterResult
}

export function LabelTab() {
  const analysis = useAppStore((s) => s.analysis)
  const setStep = useAppStore((s) => s.setStep)
  const labels = useMemo(() => analysis?.labels ?? [], [analysis])
  const [labelName, setLabelName] = useState('')
  const [featureName, setFeatureName] = useState('')
  const [detail, setDetail] = useState<Detail | null>(null)
  const [loading, setLoading] = useState(false)

  const label = labels.find((item) => item.label === labelName) ?? labels[0]
  const rows = useMemo(() => label?.rows ?? [], [label])
  const selectedRow = rows.find((row) => row.feature === featureName) ?? rows[0]

  const labelProfile = useMemo(
    () => analysis?.profiles.find((p) => p.name === label?.label),
    [analysis, label],
  )

  useEffect(() => {
    if (!label || !selectedRow) {
      setDetail(null)
      return
    }
    let cancelled = false
    setLoading(true)
    const numericFeature = selectedRow.featureType === 'numeric'
    const request: Promise<Detail> =
      label.kind === 'regression'
        ? numericFeature
          ? analysisClient
              .scatter({ x: selectedRow.feature, y: label.label, maxPoints: 4000 })
              .then((scatter) => ({ scatter }))
          : analysisClient.groupBox(label.label, selectedRow.feature).then((groupBox) => ({ groupBox }))
        : numericFeature
          ? analysisClient
              .groupBox(selectedRow.feature, label.label)
              .then((groupBox) => ({ groupBox }))
          : analysisClient
              .crosstab(selectedRow.feature, label.label)
              .then((crosstab) => ({ crosstab }))

    request
      .then((result) => {
        if (!cancelled) {
          setDetail(result)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDetail(null)
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [label?.label, label?.kind, selectedRow?.feature, selectedRow?.featureType])

  if (!analysis) return null

  if (labels.length === 0) {
    return (
      <Empty
        title="尚未指定标签字段"
        description="在「字段确认」中将目标字段的角色设为「标签」，即可查看各指标与标签的相关性、区分度与分箱表现。"
        action={
          <button
            type="button"
            onClick={() => setStep('schema')}
            className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
          >
            前往字段确认
          </button>
        }
      />
    )
  }

  if (!label) return null

  const strongCount = rows.filter((row) => row.strength >= (label.kind === 'binary' ? 0.1 : 0.3)).length
  const positiveRate = label.classes.find((c) => c.value === label.positiveClass)?.rate

  return (
    <div className="space-y-4">
      <Card
        title="标签概览"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            {labels.length > 1 ? (
              <select
                value={label.label}
                onChange={(e) => {
                  setLabelName(e.target.value)
                  setFeatureName('')
                }}
                className="rounded-lg border border-slate-200 px-2.5 py-1 pr-7 text-xs text-slate-700"
              >
                {labels.map((item) => (
                  <option key={item.label} value={item.label}>
                    {item.label}
                  </option>
                ))}
              </select>
            ) : null}
            <Badge tone="indigo">{KIND_LABELS[label.kind]}</Badge>
            {label.positiveClass ? <Badge tone="rose">正类：{label.positiveClass}</Badge> : null}
          </div>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="参与分析的指标"
            value={rows.length}
            hint={`标签类型：${TYPE_LABELS[label.labelType]}`}
          />
          {label.kind === 'regression' ? (
            <StatTile
              label="标签均值"
              value={formatNumber(labelProfile?.stats?.mean)}
              hint={`标准差 ${formatNumber(labelProfile?.stats?.std)}`}
            />
          ) : (
            <StatTile label="类别数" value={label.classes.length} hint={`缺失率 ${formatPercent(labelProfile?.missingRate)}`} />
          )}
          {label.kind === 'binary' ? (
            <StatTile label="正类占比" value={formatPercent(positiveRate)} hint="少数类样本比例" />
          ) : (
            <StatTile label="样本量" value={formatInteger(analysis.overview.rowCount)} />
          )}
          <StatTile
            label="强区分度指标"
            value={strongCount}
            hint={label.kind === 'binary' ? 'IV ≥ 0.1' : '关联强度 ≥ 0.3'}
          />
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {label.kind === 'regression' ? (
            labelProfile?.histogram ? (
              <div className="xl:col-span-2">
                <p className="mb-2 text-xs font-medium text-slate-600">标签分布</p>
                <HistogramChart histogram={labelProfile.histogram} height={240} />
              </div>
            ) : null
          ) : (
            <>
              <div>
                <p className="mb-2 text-xs font-medium text-slate-600">类别分布</p>
                <ValueBarChart values={label.classes} height={Math.max(160, label.classes.length * 34 + 60)} />
              </div>
              <div className="overflow-auto">
                <p className="mb-2 text-xs font-medium text-slate-600">类别明细</p>
                <table className="min-w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className="border-b border-slate-200 py-2 font-medium">取值</th>
                      <th className="border-b border-slate-200 py-2 text-right font-medium">数量</th>
                      <th className="border-b border-slate-200 py-2 text-right font-medium">占比</th>
                    </tr>
                  </thead>
                  <tbody>
                    {label.classes.map((item) => (
                      <tr key={item.value} className="hover:bg-slate-50">
                        <td className="border-b border-slate-100 py-1.5 text-slate-700">
                          {item.value}
                          {item.value === label.positiveClass ? (
                            <Badge tone="rose" className="ml-2">
                              正类
                            </Badge>
                          ) : null}
                        </td>
                        <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                          {formatInteger(item.count)}
                        </td>
                        <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                          {formatPercent(item.rate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </Card>

      <Card
        title="指标与标签关联强度"
        extra={<span className="text-xs text-slate-500">按强度降序排列，点击行查看明细</span>}
        bodyClassName="p-0"
      >
        <div className="max-h-[420px] overflow-auto">
          <table className="min-w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr className="text-left text-slate-500">
                <th className="border-b border-slate-200 px-3 py-2 font-medium">指标</th>
                <th className="border-b border-slate-200 px-3 py-2 font-medium">类型</th>
                <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">缺失率</th>
                {label.kind === 'binary' ? (
                  <>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">IV</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">KS</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">AUC</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">Cramér's V</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">p 值</th>
                  </>
                ) : label.kind === 'multiclass' ? (
                  <>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">相关比 η</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">Cramér's V</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">p 值</th>
                  </>
                ) : (
                  <>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">Pearson</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">Spearman</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">相关比 η</th>
                  </>
                )}
                <th className="w-40 border-b border-slate-200 px-3 py-2 font-medium">强度</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.feature}
                  onClick={() => setFeatureName(row.feature)}
                  className={`cursor-pointer ${
                    selectedRow?.feature === row.feature ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="border-b border-slate-100 px-3 py-2 font-medium text-slate-800">
                    {row.feature}
                  </td>
                  <td className="border-b border-slate-100 px-3 py-2 text-slate-500">
                    {TYPE_LABELS[row.featureType]}
                  </td>
                  <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-600 tabular-nums">
                    {formatPercent(row.missingRate, 1)}
                  </td>
                  {label.kind === 'binary' ? (
                    <>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.iv, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.ks, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.auc, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.cramersV, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-600 tabular-nums">
                        {formatPValue(row.pValue)}
                      </td>
                    </>
                  ) : label.kind === 'multiclass' ? (
                    <>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.eta, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.cramersV, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-600 tabular-nums">
                        {formatPValue(row.pValue)}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.pearson, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.spearman, 3)}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right text-slate-700 tabular-nums">
                        {formatNumber(row.eta, 3)}
                      </td>
                    </>
                  )}
                  <td className="border-b border-slate-100 px-3 py-2">
                    <StrengthBar row={row} />
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-8 text-center text-slate-400">
                    没有可分析的指标字段
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      {selectedRow ? (
        <DetailPanel row={selectedRow} labelName={label.label} detail={detail} loading={loading} />
      ) : null}
    </div>
  )
}

function StrengthBar({ row }: { row: AssociationRow }) {
  const width = Math.min(100, Math.max(2, row.strength * 100))
  const tone = row.strength >= 0.3 ? 'bg-indigo-600' : row.strength >= 0.1 ? 'bg-indigo-400' : 'bg-slate-300'
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
      </div>
      <span className="w-12 text-right text-slate-600 tabular-nums">{formatNumber(row.strength, 3)}</span>
    </div>
  )
}

function DetailPanel({
  row,
  labelName,
  detail,
  loading,
}: {
  row: AssociationRow
  labelName: string
  detail: Detail | null
  loading: boolean
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card
        title={`${row.feature} × ${labelName}`}
        className="xl:col-span-2"
        extra={<Badge tone="slate">{row.method}</Badge>}
      >
        {loading ? (
          <div className="flex h-[320px] items-center justify-center text-xs text-slate-400">正在生成图表…</div>
        ) : detail?.scatter ? (
          <>
            <ScatterChart result={detail.scatter} height={320} />
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <StatTile label="有效样本" value={formatInteger(detail.scatter.total)} />
              <StatTile label="拟合 R²" value={detail.scatter.ols ? formatNumber(detail.scatter.ols.r2, 3) : '—'} />
              <StatTile
                label="拟合斜率"
                value={detail.scatter.ols ? formatNumber(detail.scatter.ols.slope, 4) : '—'}
              />
            </div>
          </>
        ) : detail?.groupBox ? (
          <>
            <BoxPlotChart
              items={detail.groupBox.groups.map((g) => ({ name: g.group, box: g.box }))}
              height={320}
              horizontal={false}
            />
            <div className="mt-3 max-h-48 overflow-auto">
              <table className="min-w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="border-b border-slate-200 py-1.5 font-medium">分组</th>
                    <th className="border-b border-slate-200 py-1.5 text-right font-medium">样本数</th>
                    <th className="border-b border-slate-200 py-1.5 text-right font-medium">均值</th>
                    <th className="border-b border-slate-200 py-1.5 text-right font-medium">中位数</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.groupBox.groups.map((g) => (
                    <tr key={g.group} className="hover:bg-slate-50">
                      <td className="border-b border-slate-100 py-1.5 text-slate-700">{g.group}</td>
                      <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                        {formatInteger(g.count)}
                      </td>
                      <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                        {formatNumber(g.mean)}
                      </td>
                      <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                        {formatNumber(g.box.median)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : detail?.crosstab ? (
          <StackedRateChart data={detail.crosstab} height={340} />
        ) : (
          <Empty title="无法生成图表" description="该字段可能没有有效取值。" />
        )}
      </Card>

      <Card title={row.bins ? `分箱与 WOE（IV ${formatNumber(row.iv, 3)}）` : '指标说明'}>
        {row.bins && row.bins.length > 0 ? (
          <div className="max-h-[420px] overflow-auto">
            <table className="min-w-full text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-slate-500">
                  <th className="border-b border-slate-200 py-2 font-medium">分箱</th>
                  <th className="border-b border-slate-200 py-2 text-right font-medium">样本数</th>
                  <th className="border-b border-slate-200 py-2 text-right font-medium">正类占比</th>
                  <th className="border-b border-slate-200 py-2 text-right font-medium">WOE</th>
                  <th className="border-b border-slate-200 py-2 text-right font-medium">IV 贡献</th>
                </tr>
              </thead>
              <tbody>
                {row.bins.map((bin) => (
                  <tr key={bin.label} className="hover:bg-slate-50">
                    <td className="max-w-[140px] truncate border-b border-slate-100 py-1.5 text-slate-700" title={bin.label}>
                      {bin.label}
                    </td>
                    <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                      {formatInteger(bin.total)}
                    </td>
                    <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                      {formatPercent(bin.badRate, 1)}
                    </td>
                    <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                      {formatNumber(bin.woe, 3)}
                    </td>
                    <td className="border-b border-slate-100 py-1.5 text-right text-slate-600 tabular-nums">
                      {formatNumber(bin.iv, 4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-2 text-xs leading-relaxed text-slate-500">
            <p>
              该指标使用 <span className="font-medium text-slate-700">{row.method}</span> 衡量与标签的关联。
            </p>
            <p>缺失率 {formatPercent(row.missingRate, 1)}，唯一值 {formatInteger(row.unique)} 个。</p>
            <p className="rounded-lg bg-slate-50 px-3 py-2">
              提示：二分类标签下可对指标做分箱并查看 WOE；当前标签类型或指标类型不适用分箱。
            </p>
          </div>
        )}
      </Card>
    </div>
  )
}
