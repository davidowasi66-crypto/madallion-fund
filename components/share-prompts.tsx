'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { mutate } from 'swr'
import { InvestmentShareDialog } from '@/components/investment-share-dialog'
import { WithdrawalShareDialog, type WithdrawalShareDetails } from '@/components/withdrawal-share-dialog'
import { certificateIsVerified } from '@/lib/certificate-verification'
import { getWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import type { Investment } from '@/lib/investment-api'

type Row = Record<string, any>

const WITHDRAWAL_PROMPT_KEY = 'madallion_settled_withdrawal_prompted'
const MATURITY_PROMPT_KEY = 'madallion_matured_investment_prompted'
const REFERRAL_PROMPT_KEY = 'madallion_referral_payout_prompted'

function readPrompted(key: string): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : []
  } catch {
    return []
  }
}

function writePrompted(key: string, id: string) {
  try {
    window.localStorage.setItem(key, JSON.stringify([...readPrompted(key).slice(-20), id]))
  } catch {}
}

function timestamp(value: unknown): number {
  if (value == null || value === '') return 0
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e12 ? numeric * 1000 : numeric
  const parsed = Date.parse(String(value))
  return Number.isNaN(parsed) ? 0 : parsed
}

function isWithdrawal(row: Row): boolean {
  const text = [row.type, row.kind, row.description, row.narration, row.reference].filter(Boolean).join(' ').toLowerCase()
  const amount = Number(row.amount ?? row.total_amount ?? row.value ?? 0)
  return /withdraw|cash.?out|payout|disbur/.test(text) || amount < 0
}

function isSettled(row: Row): boolean {
  return /paid|completed|settled|success|credited|approved|posted/i.test(String(row.status ?? ''))
}

export function SettledWithdrawalPrompt({
  transactions,
  memberName = '',
}: {
  transactions: Row[]
  memberName?: string
}) {
  const [prompt, setPrompt] = useState<WithdrawalShareDetails | null>(null)
  const checked = useRef(new Set<string>())

  const candidate = useMemo(
    () =>
      transactions
        .filter((row) => isWithdrawal(row) && isSettled(row))
        .map((row) => {
          const id = row.withdrawal_id ?? row.withdrawalId ?? row.id
          return { row, id: id == null ? '' : String(id) }
        })
        .filter(({ id }) => id)
        .sort(
          (a, b) =>
            timestamp(b.row.settled_at ?? b.row.created_at ?? b.row.createdAt) -
            timestamp(a.row.settled_at ?? a.row.created_at ?? a.row.createdAt),
        )[0],
    [transactions],
  )

  useEffect(() => {
    if (!candidate) return
    const { id, row } = candidate
    if (checked.current.has(id)) return
    checked.current.add(id)
    if (readPrompted(WITHDRAWAL_PROMPT_KEY).includes(id)) return

    let active = true
    getWithdrawalCertificate(id)
      .then((certificate) => {
        if (!active || !certificate) return
        const status = certificate.status ?? String(row.status ?? '')
        if (!certificateIsVerified(certificate.is_verified, status)) return
        mutate(['withdrawal-certificate', id], certificate, { revalidate: false })
        writePrompted(WITHDRAWAL_PROMPT_KEY, id)
        setPrompt({
          id,
          amount: Number(certificate.amount ?? row.amount ?? 0),
          currency: certificate.currency ?? row.currency ?? 'USDT',
          network: certificate.payout_network ?? row.payout_network ?? row.network,
          addressMasked: certificate.payout_address_masked ?? row.payout_address_masked,
          status,
          reference: certificate.reference ?? certificate.payout_reference ?? row.reference ?? row.id,
          createdAt: certificate.settled_at ?? certificate.created_at ?? row.created_at,
        })
      })
      .catch(() => undefined)
    return () => { active = false }
  }, [candidate])

  if (!prompt) return null
  return <WithdrawalShareDialog withdrawal={prompt} memberName={memberName} onClose={() => setPrompt(null)} />
}

function isMatured(investment: Investment): boolean {
  const status = String(investment.status ?? '').toLowerCase()
  if (/matured|completed|settled|paid/.test(status)) return true
  const raw = investment.maturity_at ?? investment.ends_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date
  const ms = timestamp(raw)
  return ms > 0 && ms <= Date.now()
}

export function MaturitySharePrompt({
  investments,
  memberName = '',
}: {
  investments: Investment[]
  memberName?: string
}) {
  const [prompt, setPrompt] = useState<Investment | null>(null)
  const checked = useRef(new Set<string>())

  const candidate = useMemo(
    () =>
      investments
        .filter((investment) => investment.id != null && isMatured(investment))
        .sort((a, b) => Number(b.id) - Number(a.id))[0],
    [investments],
  )

  useEffect(() => {
    if (!candidate || candidate.id == null) return
    const id = String(candidate.id)
    if (checked.current.has(id)) return
    checked.current.add(id)
    if (readPrompted(MATURITY_PROMPT_KEY).includes(id)) return
    writePrompted(MATURITY_PROMPT_KEY, id)
    setPrompt(candidate)
  }, [candidate])

  if (!prompt) return null
  return <InvestmentShareDialog investment={prompt} memberName={memberName} onClose={() => setPrompt(null)} />
}

function isReferralPayout(row: Row): boolean {
  const text = [row.type, row.kind, row.description, row.narration, row.reference, row.category]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return /referral|commission|invite bonus|referral reward/.test(text) && Number(row.amount ?? row.total_amount ?? row.value ?? 0) > 0
}

export function ReferralPayoutPrompt({ transactions }: { transactions: Row[] }) {
  const checked = useRef(new Set<string>())

  const candidate = useMemo(
    () =>
      transactions.find(
        (row) => isReferralPayout(row) && isSettled(row) && (row.id != null || row.transaction_id != null),
      ),
    [transactions],
  )

  useEffect(() => {
    if (!candidate) return
    const id = String(candidate.id ?? candidate.transaction_id)
    if (checked.current.has(id)) return
    checked.current.add(id)
    if (readPrompted(REFERRAL_PROMPT_KEY).includes(id)) return
    writePrompted(REFERRAL_PROMPT_KEY, id)
    const timer = window.setTimeout(() => window.dispatchEvent(new Event('madallion:open-invite-popup')), 600)
    return () => window.clearTimeout(timer)
  }, [candidate])

  return null
}
