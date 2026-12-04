import * as XLSX from 'xlsx'

export interface WorkbookReader {
  sheetNames: string[]
  rowsOf: (sheetName: string) => string[][]
}

/** 读取 Excel 工作簿（xlsx / xls），按需提取指定工作表为字符串表格 */
export function readWorkbook(buffer: ArrayBuffer): WorkbookReader {
  const workbook = XLSX.read(buffer, { type: 'array' })
  return {
    sheetNames: workbook.SheetNames,
    rowsOf(sheetName: string) {
      const sheet = workbook.Sheets[sheetName]
      if (!sheet) return []
      const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: false,
      })
      return raw.map((row) => row.map((cell) => (cell == null ? '' : String(cell))))
    },
  }
}

export function isExcelFile(fileName: string): boolean {
  return /\.(xlsx|xls|xlsm)$/i.test(fileName)
}

export function isDelimitedFile(fileName: string): boolean {
  return /\.(csv|tsv|txt)$/i.test(fileName)
}
