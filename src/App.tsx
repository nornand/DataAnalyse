import { AnalysisStep } from './components/AnalysisStep'
import { Header } from './components/Header'
import { ImportStep } from './components/ImportStep'
import { SchemaStep } from './components/SchemaStep'
import { ErrorBanner, LoadingOverlay } from './components/ui'
import { useAppStore } from './store'

export default function App() {
  const step = useAppStore((s) => s.step)
  const analyzing = useAppStore((s) => s.analyzing)
  const progress = useAppStore((s) => s.progress)
  const error = useAppStore((s) => s.error)
  const setError = useAppStore((s) => s.setError)

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-6 py-6">
        {error ? <ErrorBanner message={error} onClose={() => setError(null)} /> : null}
        {step === 'import' ? <ImportStep /> : null}
        {step === 'schema' ? <SchemaStep /> : null}
        {step === 'analysis' ? <AnalysisStep /> : null}
      </main>
      {analyzing ? <LoadingOverlay text={progress} /> : null}
    </div>
  )
}
