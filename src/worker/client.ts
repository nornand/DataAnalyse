import type {
  AnalysisResult,
  CrosstabResult,
  Dataset,
  FieldSpec,
  GroupBoxResult,
  ScatterResult,
  WorkerRequest,
  WorkerResponse,
} from '../types'

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
type RequestBody = DistributiveOmit<WorkerRequest, 'id'>

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

class AnalysisClient {
  private worker: Worker
  private seq = 0
  private pending = new Map<number, Pending>()
  private progressHandler: ((text: string) => void) | null = null

  constructor() {
    this.worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    this.worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data
      if ('progress' in msg) {
        this.progressHandler?.(msg.progress)
        return
      }
      const entry = this.pending.get(msg.id)
      if (!entry) return
      this.pending.delete(msg.id)
      if (msg.ok) entry.resolve(msg.result)
      else entry.reject(new Error(msg.error))
    })
  }

  onProgress(handler: (text: string) => void) {
    this.progressHandler = handler
  }

  private send<T>(body: RequestBody): Promise<T> {
    const id = ++this.seq
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      this.worker.postMessage({ ...body, id })
    })
  }

  init(dataset: Dataset): Promise<boolean> {
    return this.send<boolean>({ type: 'init', dataset })
  }

  analyze(fields: FieldSpec[]): Promise<AnalysisResult> {
    return this.send<AnalysisResult>({ type: 'analyze', fields })
  }

  scatter(params: {
    x: string
    y: string
    groupBy?: string
    maxPoints?: number
  }): Promise<ScatterResult> {
    return this.send<ScatterResult>({ type: 'scatter', ...params })
  }

  groupBox(feature: string, group: string): Promise<GroupBoxResult> {
    return this.send<GroupBoxResult>({ type: 'groupBox', feature, group })
  }

  crosstab(feature: string, group: string): Promise<CrosstabResult> {
    return this.send<CrosstabResult>({ type: 'crosstab', feature, group })
  }
}

export const analysisClient = new AnalysisClient()
