export type CsvValue = string | number | boolean | null | undefined

const escapeCell = (value: CsvValue): string => {
  const text = value == null ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(rows: CsvValue[][]): string {
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n')
}

export function recordsToCsv(
  rows: Array<Record<string, unknown>>,
  columns?: string[],
): CsvValue[][] {
  if (!rows.length) return []
  const keys = columns ?? [...new Set(rows.flatMap((row) => Object.keys(row)))]
  const cell = (value: unknown): CsvValue => {
    if (value == null) return ''
    if (typeof value === 'object') return JSON.stringify(value)
    return value as CsvValue
  }
  return [keys, ...rows.map((row) => keys.map((key) => cell(row[key])))]
}

export function downloadCsv(filename: string, rows: CsvValue[][]): void {
  const blob = new Blob([`\uFEFF${toCsv(rows)}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
