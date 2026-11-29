import type { AdminInvestmentsResponse, AdminPendingResponse } from '@/lib/xano-admin'
import { isMaturityPayoutText } from '@/lib/maturity-payout-api'
import { toTimestamp } from '@/lib/pending-route'

export type InvestmentRow = AdminInvestmentsResponse['items'][number]
export type PendingRow = AdminPendingResponse['items'][number]
export type MaturityStage = 'upcoming' | 'pending-review' | 'approved' | 'paid' | 'exception'

export type MaturityRow = {
  investment: InvestmentRow
  userId: number | null
  maturity: number | null
  days: number | null
  amount: number
  pending: PendingRow | null
  ledgerPaid: boolean
  stage: MaturityStage
  exception: string
}

const statusText = (value: unknown) => String(value ?? '').toLowerCase()

export function rowText(row: PendingRow | Record<string, any> | null): string {
  if (!row) return ''
  return [row.description, row.reference, row.partner_reference, row.note, row.type, row.kind]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

function findPending(investment: InvestmentRow, amount: number, pending: PendingRow[]): PendingRow | null {
  const exact = pending.filter((row) => isMaturityPayoutText(rowText(row), investment.id))
  const activeExact = exact.find((row) => !/fail|reject|cancel/.test(statusText(row.status)))
  if (activeExact) return activeExact
  if (exact[0]) return exact[0]
  const fallback = pending.filter(
    (row) =>
      Number(row.user?.id) === Number(investment.user?.id) &&
      Math.abs(Number(row.amount) - amount) < 1 &&
      /maturity|payout/i.test(rowText(row)),
  )
  return fallback.find((row) => !/fail|reject|cancel/.test(statusText(row.status))) ?? fallback[0] ?? null
}

function findLedgerPaid(investment: InvestmentRow, amount: number, ledger: Record<string, any>[] | null): boolean {
  if (!ledger?.length) return false
  const successful = (row: Record<string, any>) => !row.status || /paid|completed|posted|settled|success/i.test(statusText(row.status))
  const markerRows = ledger.filter((row) => isMaturityPayoutText(rowText(row), investment.id))
  if (markerRows.some(successful)) return true
  return ledger.some(
    (row) =>
      /maturity|payout/i.test(rowText(row)) &&
      Math.abs(Number(row.amount ?? row.value) - amount) < 1 &&
      successful(row),
  )
}

export function buildMaturityRow(
  investment: InvestmentRow,
  pendingRows: PendingRow[],
  ledger: Record<string, any>[] | null,
  now: number | null,
): MaturityRow {
  const userId = Number(investment.user?.id) > 0 ? Number(investment.user?.id) : null
  const maturity = toTimestamp(investment.ends_at)
  const days = maturity != null && now != null ? Math.ceil((maturity - now) / 86_400_000) : null
  const amount = Number(investment.principal ?? 0) + Number(investment.net_accrued_total ?? investment.accrued_total ?? 0)
  const pending = findPending(investment, amount, pendingRows)
  const ledgerPaid = findLedgerPaid(investment, amount, ledger)
  const pendingStatus = statusText(pending?.status)
  let stage: MaturityStage = 'upcoming'
  let exception = ''

  if (userId == null) {
    stage = 'exception'
    exception = 'Member ID missing'
  } else if (maturity == null) {
    stage = 'exception'
    exception = 'Maturity date missing'
  } else if (amount <= 0) {
    stage = 'exception'
    exception = 'Payout amount is zero'
  } else if (pending && /fail|reject|cancel/.test(pendingStatus)) {
    stage = 'exception'
    exception = `Payout ${pendingStatus}`
  } else if (ledgerPaid) {
    stage = 'paid'
  } else if (pending && /paid|settled|complete|success/.test(pendingStatus)) {
    stage = 'paid'
  } else if (pending && /approv/.test(pendingStatus)) {
    stage = 'approved'
  } else if (pending) {
    stage = 'pending-review'
    if (!pending.channel) exception = 'Payout channel missing'
  } else if (now != null && maturity <= now) {
    stage = 'exception'
    exception = 'Matured without payout record'
  }

  return { investment, userId, maturity, days, amount, pending, ledgerPaid, stage, exception }
}
