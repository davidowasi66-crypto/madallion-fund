'use client'

import { Download } from 'lucide-react'
import { downloadCsv, type CsvValue } from '@/lib/csv'

export function CsvDownloadButton({
  filename,
  rows,
  label = 'Export CSV',
  disabled = false,
}: {
  filename: string
  rows: CsvValue[][]
  label?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={() => downloadCsv(filename, rows)}
      disabled={disabled || rows.length <= 1}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Download size={14} aria-hidden="true" />
      {label}
    </button>
  )
}
