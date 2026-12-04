import { BarChart2, Grid3x3, LayoutGrid, Target } from 'lucide-react'
import { useAppStore, type AnalysisTab } from '../store'
import { CorrelationTab } from './analysis/CorrelationTab'
import { DistributionTab } from './analysis/DistributionTab'
import { LabelTab } from './analysis/LabelTab'
import { OverviewTab } from './analysis/OverviewTab'

const TABS: Array<{ key: AnalysisTab; label: string; icon: typeof LayoutGrid }> = [
  { key: 'overview', label: '数据概览', icon: LayoutGrid },
  { key: 'distribution', label: '分布分析', icon: BarChart2 },
  { key: 'correlation', label: '相关性分析', icon: Grid3x3 },
  { key: 'label', label: '指标-标签分析', icon: Target },
]

export function AnalysisStep() {
  const tab = useAppStore((s) => s.tab)
  const setTab = useAppStore((s) => s.setTab)
  const analysis = useAppStore((s) => s.analysis)

  if (!analysis) return null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {TABS.map((item) => {
          const Icon = item.icon
          const active = tab === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition ${
                active
                  ? 'bg-indigo-600 font-medium text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'overview' ? <OverviewTab /> : null}
      {tab === 'distribution' ? <DistributionTab /> : null}
      {tab === 'correlation' ? <CorrelationTab /> : null}
      {tab === 'label' ? <LabelTab /> : null}
    </div>
  )
}
