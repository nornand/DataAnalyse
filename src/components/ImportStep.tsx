import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, FileSpreadsheet, RefreshCw, Sparkles, Upload } from 'lucide-react'
import {
  DELIMITER_LABELS,
  ENCODING_LABELS,
  decodeText,
  parseDelimited,
  type DelimiterOption,
  type EncodingOption,
} from '../lib/parse/csv'
import { isDelimitedFile, isExcelFile, readWorkbook } from '../lib/parse/excel'
import { buildDataset } from '../lib/parse/build'
import { buildSampleRows } from '../lib/sample'
import { formatBytes, formatInteger } from '../lib/format'
import { useAppStore } from '../store'
import { Badge, Card } from './ui'

const MAX_FILE_SIZE = 300 * 1024 * 1024
const PREVIEW_ROWS = 20
const PREVIEW_COLS = 14

export function ImportStep() {
  const setDataset = useAppStore((s) => s.setDataset)
  const [fileName, setFileName] = useState('')
  const [fileSize, setFileSize] = useState(0)
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null)
  const [kind, setKind] = useState<'delimited' | 'excel' | null>(null)
  const [encoding, setEncoding] = useState<EncodingOption>('auto')
  const [delimiter, setDelimiter] = useState<DelimiterOption>('auto')
  const [sheetNames, setSheetNames] = useState<string[]>([])
  const [sheetName, setSheetName] = useState('')
  const [hasHeader, setHasHeader] = useState(true)
  const [rows, setRows] = useState<string[][] | null>(null)
  const [detected, setDetected] = useState<{ encoding?: string; delimiter?: string }>({})
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function handleFile(file: File) {
    setError(null)
    if (!isExcelFile(file.name) && !isDelimitedFile(file.name)) {
      setError('仅支持 CSV / TSV / TXT 文本文件与 Excel（xlsx / xls）文件')
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setError('文件超过 300MB，请先拆分或抽样后再导入')
      return
    }
    try {
      const buf = await file.arrayBuffer()
      setFileName(file.name)
      setFileSize(file.size)
      setKind(isExcelFile(file.name) ? 'excel' : 'delimited')
      setSheetName('')
      setSheetNames([])
      setRows(null)
      setBuffer(buf)
    } catch (e) {
      setError(`读取文件失败：${e instanceof Error ? e.message : String(e)}`)
    }
  }

  useEffect(() => {
    if (!buffer || !kind) return
    try {
      if (kind === 'excel') {
        const workbook = readWorkbook(buffer)
        const sheet =
          sheetName && workbook.sheetNames.includes(sheetName) ? sheetName : workbook.sheetNames[0]
        setSheetNames(workbook.sheetNames)
        if (sheet && sheet !== sheetName) setSheetName(sheet)
        setRows(sheet ? workbook.rowsOf(sheet) : [])
        setDetected({})
      } else {
        const { text, encoding: usedEncoding } = decodeText(buffer, encoding)
        const parsed = parseDelimited(text, delimiter)
        setRows(parsed.rows)
        setDetected({ encoding: usedEncoding, delimiter: parsed.delimiter })
      }
      setError(null)
    } catch (e) {
      setRows(null)
      setError(`解析失败：${e instanceof Error ? e.message : String(e)}`)
    }
  }, [buffer, kind, encoding, delimiter, sheetName])

  const summary = useMemo(() => {
    if (!rows || rows.length === 0) return null
    let width = 0
    for (const row of rows) if (row.length > width) width = row.length
    const bodyRows = hasHeader ? rows.length - 1 : rows.length
    return { width, bodyRows }
  }, [rows, hasHeader])

  const previewHeader = useMemo(() => {
    if (!rows || rows.length === 0) return []
    const first = rows[0]
    return Array.from({ length: Math.min(first.length, PREVIEW_COLS) }, (_, i) =>
      hasHeader ? String(first[i] ?? '') || `列${i + 1}` : `列${i + 1}`,
    )
  }, [rows, hasHeader])

  const previewBody = useMemo(() => {
    if (!rows) return []
    const start = hasHeader ? 1 : 0
    return rows.slice(start, start + PREVIEW_ROWS)
  }, [rows, hasHeader])

  function handleNext() {
    if (!rows) return
    try {
      setDataset(
        buildDataset({
          fileName,
          sheetName: kind === 'excel' ? sheetName : undefined,
          rows,
          hasHeader,
        }),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function handleSample() {
    try {
      setDataset(
        buildDataset({
          fileName: '示例数据_信贷违约.csv',
          rows: buildSampleRows(),
          hasHeader: true,
        }),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="space-y-4">
      <Card
        title="数据源"
        extra={
          fileName ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              更换文件
            </button>
          ) : null
        }
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void handleFile(file)
            e.target.value = ''
          }}
        />

        {!fileName ? (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              const file = e.dataTransfer.files?.[0]
              if (file) void handleFile(file)
            }}
            onClick={() => inputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-16 transition ${
              dragging
                ? 'border-indigo-400 bg-indigo-50/60'
                : 'border-slate-200 bg-slate-50/50 hover:border-indigo-300 hover:bg-slate-50'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-sm">
              <Upload className="h-5 w-5 text-indigo-600" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-slate-700">拖拽文件到此处，或点击选择文件</p>
              <p className="mt-1 text-xs text-slate-500">
                支持 CSV / TSV / TXT 与 Excel（xlsx / xls），数据仅在浏览器本地处理，不会上传
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleSample()
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
              载入示例数据
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
              <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">{fileName}</p>
                <p className="text-xs text-slate-500">{formatBytes(fileSize)}</p>
              </div>
              {summary ? (
                <div className="flex items-center gap-2">
                  <Badge tone="indigo">{formatInteger(summary.bodyRows)} 行</Badge>
                  <Badge tone="sky">{summary.width} 列</Badge>
                </div>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {kind === 'delimited' ? (
                <>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">文件编码</span>
                    <select
                      value={encoding}
                      onChange={(e) => setEncoding(e.target.value as EncodingOption)}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 pr-7 text-sm text-slate-700"
                    >
                      {Object.entries(ENCODING_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">分隔符</span>
                    <select
                      value={delimiter}
                      onChange={(e) => setDelimiter(e.target.value as DelimiterOption)}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 pr-7 text-sm text-slate-700"
                    >
                      {Object.entries(DELIMITER_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <label className="block">
                  <span className="mb-1 block text-xs text-slate-500">工作表</span>
                  <select
                    value={sheetName}
                    onChange={(e) => setSheetName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 pr-7 text-sm text-slate-700"
                  >
                    {sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={hasHeader}
                  onChange={(e) => setHasHeader(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span className="text-sm text-slate-700">首行为表头</span>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-4 text-xs text-slate-500 lg:justify-end">
                {detected.encoding ? <Badge>编码：{detected.encoding}</Badge> : null}
                {detected.delimiter ? (
                  <Badge>
                    分隔符：{detected.delimiter === '\t' ? 'Tab' : detected.delimiter}
                  </Badge>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
      </Card>

      {rows && rows.length > 0 ? (
        <Card
          title="数据预览"
          extra={
            <span className="text-xs text-slate-500">
              显示前 {previewBody.length} 行、{previewHeader.length} 列
            </span>
          }
          bodyClassName="p-0"
        >
          <div className="max-h-[420px] overflow-auto">
            <table className="min-w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr>
                  <th className="w-10 border-b border-slate-200 px-3 py-2 text-right font-medium text-slate-400">
                    #
                  </th>
                  {previewHeader.map((name, i) => (
                    <th
                      key={i}
                      className="max-w-[200px] truncate border-b border-l border-slate-200 px-3 py-2 text-left font-semibold text-slate-700"
                      title={name}
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewBody.map((row, r) => (
                  <tr key={r} className="hover:bg-slate-50/70">
                    <td className="border-b border-slate-100 px-3 py-1.5 text-right text-slate-400 tabular-nums">
                      {r + 1}
                    </td>
                    {previewHeader.map((_, c) => (
                      <td
                        key={c}
                        className="max-w-[220px] truncate border-b border-l border-slate-100 px-3 py-1.5 text-slate-700"
                        title={String(row[c] ?? '')}
                      >
                        {String(row[c] ?? '') || <span className="text-slate-300">空</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="text-xs text-slate-500">
              下一步将自动推断每个字段的类型与角色，你可以在确认页逐个调整。
            </p>
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              下一步：确认字段
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </Card>
      ) : null}
    </div>
  )
}
