import { handleSchedule } from '@vercel/schedules'
import { claimNotice, releaseNotice } from '@/lib/cron-dedupe'
import { recordCronHeartbeat } from '@/lib/cron-heartbeat'
import { getXanoServiceToken, rowsFrom, timestamp, xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const DEFAULT_MILESTONES = [3]

function parseMilestones(value: string | undefined): number[] {
  const raw = (value ?? '').trim()
  if (!raw) return DEFAULT_MILESTONES
  return [...new Set(raw.split(',').map((part) => Number(part.trim())).filter((day) => Number.isFinite(day) && day >= 0 && day <= 90))]
}

function claimNoticeConfigured(): boolean {
  return Boolean((process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN))
}

async function fetchInvestments(token: string) {
  const perPage = 100
  const investments: Record<string, any>[] = []
  let page = 1
  let pages = 0
  let total: number | null = null

  while (page <= 50) {
    const payload = await xanoServerRequest<Record<string, unknown>>(
      'yYNRHo4K',
      `/fn_admin_investments?page=${page}&per_page=${perPage}`,
      token,
    )
    const rows = rowsFrom(payload)
    pages += 1
    if (!rows.length) break
    investments.push(...rows)

    const payloadRecord = payload as Record<string, any>
    const reportedTotal = Number(payloadRecord.total_count ?? payloadRecord.itemsReceived ?? 0)
    if (Number.isFinite(reportedTotal) && reportedTotal > 0) total = reportedTotal
    if (total != null && investments.length >= total) break

    const nextPage = Number(payloadRecord.nextPage ?? payloadRecord.next_page ?? 0)
    if (Number.isFinite(nextPage) && nextPage > page) page = nextPage
    else if (rows.length < perPage) break
    else page += 1
  }

  return { investments, pages, total: total ?? investments.length }
}

async function sendNotices(now: number) {
  const token = await getXanoServiceToken()
  const windowDays = Math.max(1, Number(process.env.MATURITY_NOTICE_WINDOW_DAYS ?? 14) || 14)
  const milestones = parseMilestones(process.env.MATURITY_NOTICE_MILESTONES)
  const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'Africa/Lagos' })
  const lagosDate = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' })
  const lagosDay = (value: number) => {
    const parts = lagosDate.formatToParts(new Date(value))
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value)
    return Math.floor(Date.UTC(part('year'), part('month') - 1, part('day')) / 86_400_000)
  }
  const results: Array<Record<string, unknown>> = []
  let checked = 0
  let due = 0
  let sent = 0
  let skipped = 0
  let deduped = 0
  let failed = 0

  const { investments, pages, total } = await fetchInvestments(token)

  for (const investment of investments) {
    checked += 1
    const investmentId = Number(investment.id)
    const userId = Number(investment.user?.id ?? investment.user_id ?? investment.member_id ?? investment.investor_id)
    const maturity = timestamp(investment.ends_at ?? investment.maturity_at ?? investment.maturity_date ?? investment.end_date ?? investment.maturity)
    const status = String(investment.status ?? '').toLowerCase()
    if (!Number.isFinite(investmentId) || !Number.isFinite(userId) || userId <= 0 || maturity == null) {
      skipped += 1
      continue
    }
    if (status && !/active|ongoing|open|current|approved/.test(status)) {
      skipped += 1
      continue
    }

    const days = lagosDay(maturity) - lagosDay(now)
    if (days < 0 || days > windowDays || (milestones.length && !milestones.includes(days))) {
      skipped += 1
      continue
    }

    const principal = Number(investment.principal ?? investment.investment_amount ?? 0)
    const accrued = Number(investment.net_accrued_total ?? investment.accrued_total ?? investment.accrued ?? 0)
    const amount = principal > 0 ? principal + accrued : Number(investment.amount ?? investment.total_value ?? 0)
    if (!Number.isFinite(amount) || amount <= 0) {
      skipped += 1
      continue
    }

    due += 1
    const planName = String(investment.plan?.name ?? investment.plan_name ?? 'your investment')
    const autoReinvest = investment.auto_reinvest === true || investment.auto_reinvest === 1 || investment.auto_reinvest === 'true' ||
      investment.plan?.auto_reinvest === true || investment.metadata?.auto_reinvest === true
    const noticeKey = `maturity-notice:${investmentId}:${maturity}:${days}`
    const claim = await claimNotice(noticeKey, 60 * 60 * 24 * 45)
    if (claim === 'duplicate') {
      deduped += 1
      continue
    }

    try {
      await xanoServerRequest(
        'ledger-api',
        '/notifications',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            user_id: userId,
            title: `Maturity in ${days} ${days === 1 ? 'day' : 'days'}`,
            message: `${planName} matures on ${dateLabel.format(new Date(maturity))}. ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT ${autoReinvest ? `is set to reinvest into ${planName} at maturity.` : 'will return to your wallet automatically.'} No action is needed.`,
            type: 'maturity',
            icon: 'calendar',
            action_url: '/dashboard/investments',
            priority: 'normal',
            metadata: {
              investment_id: investmentId,
              maturity_at: maturity,
              estimated_payout: amount,
              milestone_days: days,
              auto_return: !autoReinvest,
              auto_reinvest: autoReinvest,
              source: 'schedule',
              notice_key: noticeKey,
            },
          }),
        },
      )
      sent += 1
      results.push({ investment_id: investmentId, user_id: userId, days, amount, status: 'sent' })
    } catch (cause) {
      failed += 1
      if (claim === 'claimed') await releaseNotice(noticeKey)
      results.push({
        investment_id: investmentId,
        user_id: userId,
        days,
        status: 'error',
        message: cause instanceof Error ? cause.message : 'Notification failed',
      })
    }
  }

  return {
    checked,
    due,
    sent,
    skipped,
    deduped,
    failed,
    pages,
    total,
    windowDays,
    milestones,
    dedupe: claimNoticeConfigured() ? 'kv' : 'milestone-only',
    results: results.slice(0, 50),
  }
}

export const POST = handleSchedule(async (metadata) => {
  const startedAt = Date.now()
  try {
    const summary = await sendNotices(metadata.scheduledAt.getTime())
    const output = {
      schedule: metadata.name,
      execution_id: metadata.executionId,
      scheduled_at: metadata.scheduledAt.toISOString(),
      ...summary,
    }
    console.log(JSON.stringify(output))
    if (summary.due > 0 && summary.sent === 0 && summary.failed > 0) {
      throw new Error('All maturity notifications failed. Check the ledger admin token and permissions.')
    }
    await recordCronHeartbeat({
      job: 'maturity-notices',
      status: 'success',
      startedAt,
      processed: summary.sent,
      message: `Checked ${summary.checked} investments; ${summary.due} due; ${summary.sent} sent; ${summary.failed} failed.`,
    })
  } catch (cause) {
    await recordCronHeartbeat({
      job: 'maturity-notices',
      status: 'error',
      startedAt,
      processed: 0,
      message: cause instanceof Error ? cause.message : 'Maturity notices failed.',
    })
    throw cause
  }
})
