import { BarChart3, ChevronRight, RotateCcw } from 'lucide-react'
import { formatInteger } from '../lib/format'
import { useAppStore, type Step } from '../store'

const STEPS: Array<{ key: Step; label: string }> = [
  { key: 'import', label: '数据导入' },
  { key: 'schema', label: '字段确认' },
  { key: 'analysis', label: '数据分析' },
]

export function Header() {
  const step = useAppStore((s) => s.step)
  const dataset = useAppStore((s) => s.dataset)
  const analysis = useAppStore((s) => s.analysis)
  const setStep = useAppStore((s) => s.setStep)
  const reset = useAppStore((s) => s.reset)

  const currentIndex = STEPS.findIndex((item) => item.key === step)
  const canGo = (key: Step) => {
    if (key === 'import') return true
    if (key === 'schema') return Boolean(dataset)
    return Boolean(analysis)
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center gap-4 px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-slate-900">DataAnalyse</div>
            <div className="text-[11px] text-slate-400">数据诊断工作台</div>
          </div>
        </div>

        <nav className="ml-4 flex items-center gap-1">
          {STEPS.map((item, index) => {
            const active = item.key === step
            const done = index < currentIndex
            const enabled = canGo(item.key)
            return (
              <div key={item.key} className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!enabled}
                  onClick={() => setStep(item.key)}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition ${
                    active
                      ? 'bg-indigo-50 font-medium text-indigo-700'
                      : enabled
                        ? 'text-slate-600 hover:bg-slate-50'
                        : 'cursor-not-allowed text-slate-300'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : done
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {index + 1}
                  </span>
                  {item.label}
                </button>
                {index < STEPS.length - 1 ? (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                ) : null}
              </div>
            )
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          {dataset ? (
            <span className="hidden text-xs text-slate-500 md:inline">
              {dataset.fileName}
              {dataset.sheetName ? ` / ${dataset.sheetName}` : ''} · {formatInteger(dataset.rowCount)} 行 ·{' '}
              {dataset.fields.length} 字段
            </span>
          ) : null}
          {dataset ? (
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重新导入
            </button>
          ) : null}
        </div>
      </div>
    </header>
  )
}
