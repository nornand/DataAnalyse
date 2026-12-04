import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { formatDateTime, formatInteger, formatNumber, formatPercent } from '../../lib/format'
import { TYPE_LABELS, useAppStore } from '../../store'
import type { FieldProfile, FieldType } from '../../types'
import { Badge, Card, Empty, StatTile } from '../ui'
import { BoxPlotChart, DonutChart, HistogramChart, ValueBarChart } from './charts'

const TYPE_TONES: Record<FieldType, 'indigo' | 'sky' | 'emerald' | 'amber' | 'violet' | 'slate'> = {
  numeric: 'indigo',
  categorical: 'sky',
  boolean: 'emerald',
  datetime: 'amber',
  text: 'violet',
  id: 'slate',
}

export function DistributionTab() {
  const analysis = useAppStore((s) => s.analysis)
  const profiles = useMemo(() => analysis?.profiles ?? [], [analysis])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? profiles.filter((p) => p.name.toLowerCase().includes(q)) : profiles
  }, [profiles, query])

  const profile = useMemo(
    () => profiles.find((p) => p.name === selected) ?? filtered[0] ?? profiles[0],
    [profiles, filtered, selected],
  )

  if (!analysis) return null

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <aside className="w-full shrink-0 lg:w-64">
        <Card bodyClassName="p-2">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索字段"
              className="w-full rounded-lg border border-slate-200 py-1.5 pr-2 pl-8 text-xs text-slate-700 outline-none focus:border-indigo-400"
            />
          </div>
          <div className="max-h-[calc(100vh-260px)] min-h-[200px] space-y-0.5 overflow-auto">
            {filtered.map((item) => {
              const active = profile?.name === item.name
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => setSelected(item.name)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate" title={item.name}>
                    {item.name}
                  </span>
                  <Badge tone={TYPE_TONES[item.type]}>{TYPE_LABELS[item.type]}</Badge>
                </button>
              )
            })}
            {filtered.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-slate-400">没有匹配的字段</p>
            ) : null}
          </div>
        </Card>
      </aside>

      <div className="min-w-0 flex-1">
        {profile ? <ProfileDetail profile={profile} /> : <Empty title="暂无字段" />}
      </div>
    </div>
  )
}

function ProfileDetail({ profile }: { profile: FieldProfile }) {
  if (profile.type === 'numeric') return <NumericDetail profile={profile} />
  if (profile.type === 'datetime') return <DateDetail profile={profile} />
  return <CategoricalDetail profile={profile} />
}

function FieldHeader({ profile }: { profile: FieldProfile }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-base font-semibold text-slate-900">{profile.name}</h2>
      <Badge tone={TYPE_TONES[profile.type]}>{TYPE_LABELS[profile.type]}</Badge>
      {profile.invalidCount > 0 ? (
        <Badge tone="rose">{formatInteger(profile.invalidCount)} 个值无法解析，已按缺失处理</Badge>
      ) : null}
    </div>
  )
}

function NumericDetail({ profile }: { profile: FieldProfile }) {
  const stats = profile.stats
  if (!stats || stats.count === 0) {
    return (
      <Card title={<FieldHeader profile={profile} />}>
        <Empty title="该字段没有有效数值" description="所有取值均为缺失或无法解析为数值。" />
      </Card>
    )
  }

  const rows: Array<[string, string]> = [
    ['非空值数量', formatInteger(stats.count)],
    ['缺失率', formatPercent(profile.missingRate)],
    ['唯一值数量', formatInteger(profile.unique)],
    ['均值', formatNumber(stats.mean)],
    ['标准差', formatNumber(stats.std)],
    ['最小值', formatNumber(stats.min)],
    ['5% 分位', formatNumber(stats.p5)],
    ['25% 分位 (Q1)', formatNumber(stats.q1)],
    ['中位数', formatNumber(stats.median)],
    ['75% 分位 (Q3)', formatNumber(stats.q3)],
    ['95% 分位', formatNumber(stats.p95)],
    ['99% 分位', formatNumber(stats.p99)],
    ['最大值', formatNumber(stats.max)],
    ['偏度', formatNumber(stats.skew)],
    ['峰度（超额）', formatNumber(stats.kurtosis)],
    ['零值占比', formatPercent(stats.zeroRate)],
    ['异常值占比（1.5×IQR）', formatPercent(stats.outlierRate)],
  ]

  return (
    <div className="space-y-4">
      <FieldHeader profile={profile} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="均值" value={formatNumber(stats.mean)} hint={`标准差 ${formatNumber(stats.std)}`} />
        <StatTile
          label="中位数"
          value={formatNumber(stats.median)}
          hint={`Q1 ${formatNumber(stats.q1)} · Q3 ${formatNumber(stats.q3)}`}
        />
        <StatTile
          label="取值范围"
          value={formatNumber(stats.min)}
          hint={`~ ${formatNumber(stats.max)}`}
        />
        <StatTile
          label="分布形态"
          value={formatNumber(stats.skew, 2)}
          hint={`偏度 · 峰度 ${formatNumber(stats.kurtosis, 2)}`}
        />
      </div>

      <Card title="分布直方图">
        {profile.histogram ? <HistogramChart histogram={profile.histogram} height={300} /> : null}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="箱形图">
          {profile.box ? (
            <BoxPlotChart items={[{ name: profile.name, box: profile.box }]} height={220} xName={profile.name} />
          ) : null}
        </Card>
        <Card title="描述统计">
          <div className="max-h-[220px] overflow-auto">
            <table className="min-w-full text-xs">
              <tbody>
                {rows.map(([label, value]) => (
                  <tr key={label} className="hover:bg-slate-50">
                    <td className="border-b border-slate-100 py-1.5 text-slate-500">{label}</td>
                    <td className="border-b border-slate-100 py-1.5 text-right font-medium text-slate-800 tabular-nums">
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  )
}

function CategoricalDetail({ profile }: { profile: FieldProfile }) {
  const values = profile.topValues ?? []
  const donutData = useMemo(() => {
    const top = values.slice(0, 8).map((v) => ({ name: v.value, value: v.count }))
    const restCount = values.slice(8).reduce((sum, v) => sum + v.count, 0)
    if (restCount > 0) top.push({ name: '其他', value: restCount })
    return top
  }, [values])

  return (
    <div className="space-y-4">
      <FieldHeader profile={profile} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="唯一值数量" value={formatInteger(profile.unique)} />
        <StatTile label="众数" value={profile.mode ?? '—'} hint={`占比 ${formatPercent(profile.modeRate)}`} />
        <StatTile label="缺失率" value={formatPercent(profile.missingRate)} hint={`缺失 ${formatInteger(profile.missing)} 行`} />
        <StatTile label="非空值数量" value={formatInteger(profile.count)} />
      </div>

      {profile.type === 'text' || profile.type === 'id' ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          该字段唯一值占比很高，直接建模容易过拟合。若要使用，建议先做分词、聚类或手工归类。
        </p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="取值频数（Top 20）" className="xl:col-span-2">
          {values.length > 0 ? (
            <ValueBarChart values={values} height={Math.max(240, Math.min(values.length, 20) * 26 + 60)} />
          ) : (
            <Empty title="没有有效取值" />
          )}
        </Card>
        <Card title="占比分布">
          <DonutChart data={donutData} height={280} />
        </Card>
      </div>

      <Card title="取值明细">
        <div className="max-h-64 overflow-auto">
          <table className="min-w-full text-xs">
            <thead className="sticky top-0 bg-white">
              <tr className="text-left text-slate-500">
                <th className="border-b border-slate-200 py-2 font-medium">取值</th>
                <th className="border-b border-slate-200 py-2 text-right font-medium">数量</th>
                <th className="border-b border-slate-200 py-2 text-right font-medium">占比</th>
              </tr>
            </thead>
            <tbody>
              {values.map((item) => (
                <tr key={item.value} className="hover:bg-slate-50">
                  <td className="max-w-[320px] truncate border-b border-slate-100 py-1.5 text-slate-700" title={item.value}>
                    {item.value}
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
      </Card>
    </div>
  )
}

function DateDetail({ profile }: { profile: FieldProfile }) {
  const range = profile.dateRange
  const spanDays = range ? (range.max - range.min) / 86_400_000 : 0

  return (
    <div className="space-y-4">
      <FieldHeader profile={profile} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="最早时间" value={range ? formatDateTime(range.min) : '—'} />
        <StatTile label="最晚时间" value={range ? formatDateTime(range.max) : '—'} />
        <StatTile label="时间跨度" value={`${formatNumber(spanDays, 1)} 天`} />
        <StatTile
          label="缺失率"
          value={formatPercent(profile.missingRate)}
          hint={`唯一时间点 ${formatInteger(profile.unique)} 个`}
        />
      </div>
      <Card title="时间分布">
        {profile.histogram && profile.histogram.counts.length > 0 ? (
          <HistogramChart histogram={profile.histogram} height={300} format={formatDateTime} />
        ) : (
          <Empty title="没有有效日期" />
        )}
      </Card>
    </div>
  )
}
