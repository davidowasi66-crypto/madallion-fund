export function formatPercent(value: number, maximumFractionDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0
  return safe.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits })
}
