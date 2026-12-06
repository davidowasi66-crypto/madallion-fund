import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'
import { AUTO_ROLLOVER_CANCEL_DAYS_BEFORE, AUTO_ROLLOVER_DEFAULT_TERMS, ROLLOVER_OFFER_BONUS_BPS, LOCK_BOOST_RATE_BONUS_BPS } from '@/lib/payout-cadence'

/** GET /api:ledger-api/fee-policy — published fee schedule for the member's currency. */
export type InvestmentFeePolicy = {
  currency: string
  management_fee_bps?: number
  withdrawal_fee_bps?: number
  withdrawal_fee_pct?: number
  deposit_fee_bps?: number
  rollover_fee_bps?: number
  early_exit_fee_bps?: number
  early_exit_penalty_pct?: number
  min_withdrawal_fee?: number
  max_withdrawal_fee?: number
  maturity_principal_fee_bps?: number
  scheduled_settlement_fee_bps?: number
  scheduled_settlement_min_amount?: number
  first_withdrawal_fee_bps?: number
  first_withdrawal_min_amount?: number
  on_demand_withdrawal_fee_bps?: number
  on_demand_withdrawal_min_amount?: number
  effective_from?: string
}

/** GET /api:ledger-api/investments/{investment_id}/fees — settlement fee calculation. */
export type InvestmentFeeSummary = {
  investment_id?: string
  currency: string
  principal?: number
  accrued_total?: number
  is_early_exit?: boolean
  early_exit_fee?: number
  withdrawal_fee?: number
  management_fee?: number
  rollover_fee?: number
  total_fees?: number
  net_payout?: number
}

/** GET /api:ledger-api/investments/{investment_id}/schedule */
export type InvestmentSchedule = {
  investment_id?: string
  plan_name?: string
  principal?: number
  currency?: string
  start_date?: string
  maturity_date?: string
  status?: string
  rollover_enabled?: boolean
  rollover_mode?: string
}

export type RolloverMode = 'both' | 'principal_only' | 'growth'

export type RolloverPreference = {
  success?: boolean
  investment_id?: string
  rollover_enabled?: boolean
  rollover_mode?: RolloverMode
  rollover_terms?: number
  cancel_before_days?: number
  next_rollover_at?: string
}

export type RolloverOfferResult = {
  success?: boolean
  status?: string
  message?: string
  investment_id?: string
  bonus_bps?: number
  term_days?: number
  next_maturity_at?: string
}

export type InvestmentTopUpResult = {
  success?: boolean
  status?: string
  message?: string
  investment_id?: string
  principal?: number
  new_principal?: number
  cap?: number
}

export type LockBoostResult = {
  success?: boolean
  status?: string
  message?: string
  investment_id?: string
  extension_days?: number
  bonus_bps?: number
  new_maturity_at?: string
}

export type MaturityResolutionAction = 'payout_all' | 'rollover_all' | 'rollover_principal'

export type TierMigrationResult = {
  success?: boolean
  status?: string
  message?: string
  investment_id?: string
  from_plan_id?: number
  to_plan_id?: number
  target_plan_id?: number
  migrated_at?: string
}

export type MaturityResolution = {
  success?: boolean
  resolution: MaturityResolutionAction
  status: string
  message?: string
}

const asRecord = (value: unknown): Record<string, unknown> => {
  const body = value as Record<string, unknown> | null
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

const unwrap = (value: unknown) => {
  const body = asRecord(value)
  return asRecord(body.data ?? body)
}

const optionalNumber = (value: unknown): number | undefined => {
  if (value == null || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

const optionalString = (value: unknown): string | undefined =>
  value == null || value === '' ? undefined : String(value)

const optionalBoolean = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1' || value === 'true') return true
  if (value === 0 || value === '0' || value === 'false') return false
  return undefined
}

const investmentPath = (investmentId: string | number, suffix: string) =>
  `/api:ledger-api/investments/${encodeURIComponent(String(investmentId))}${suffix}`

export async function getFeePolicy(): Promise<InvestmentFeePolicy | null> {
  try {
    const body = unwrap(await xanoRequest('/api:ledger-api/fee-policy', { method: 'GET' }, { auth: true }))
    if (!Object.keys(body).length) return null
    const withdrawalPct = optionalNumber(body.withdrawal_fee_pct)
    return {
      currency: optionalString(body.currency) ?? 'NGN',
      management_fee_bps: optionalNumber(body.management_fee_bps),
      withdrawal_fee_bps: optionalNumber(body.withdrawal_fee_bps) ?? (withdrawalPct != null ? withdrawalPct * 100 : undefined),
      withdrawal_fee_pct: withdrawalPct,
      deposit_fee_bps: optionalNumber(body.deposit_fee_bps),
      rollover_fee_bps: optionalNumber(body.rollover_fee_bps),
      early_exit_fee_bps:
        optionalNumber(body.early_exit_fee_bps) ?? optionalNumber(body.early_exit_penalty_bps),
      early_exit_penalty_pct: optionalNumber(body.early_exit_penalty_pct),
      min_withdrawal_fee: optionalNumber(body.min_withdrawal_fee),
      max_withdrawal_fee: optionalNumber(body.max_withdrawal_fee),
      maturity_principal_fee_bps: optionalNumber(body.maturity_principal_fee_bps),
      scheduled_settlement_fee_bps: optionalNumber(body.scheduled_settlement_fee_bps),
      scheduled_settlement_min_amount: optionalNumber(body.scheduled_settlement_min_amount),
      first_withdrawal_fee_bps: optionalNumber(body.first_withdrawal_fee_bps),
      first_withdrawal_min_amount: optionalNumber(body.first_withdrawal_min_amount),
      on_demand_withdrawal_fee_bps: optionalNumber(body.on_demand_withdrawal_fee_bps),
      on_demand_withdrawal_min_amount: optionalNumber(body.on_demand_withdrawal_min_amount),
      effective_from: optionalString(body.effective_date) ?? optionalString(body.effective_from),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

export async function getInvestmentFeeSummary(
  investmentId: string | number,
): Promise<InvestmentFeeSummary | null> {
  try {
    const body = unwrap(
      await xanoRequest(investmentPath(investmentId, '/fees'), { method: 'GET' }, { auth: true }),
    )
    if (!Object.keys(body).length) return null
    return {
      investment_id: optionalString(body.investment_id),
      currency: optionalString(body.currency) ?? 'NGN',
      principal: optionalNumber(body.principal),
      accrued_total: optionalNumber(body.accrued_total),
      is_early_exit: optionalBoolean(body.is_early_exit),
      early_exit_fee: optionalNumber(body.early_exit_fee),
      withdrawal_fee: optionalNumber(body.withdrawal_fee),
      management_fee: optionalNumber(body.management_fee),
      rollover_fee: optionalNumber(body.rollover_fee),
      total_fees: optionalNumber(body.total_fees),
      net_payout: optionalNumber(body.net_payout),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

function normalizeSchedule(payload: unknown): InvestmentSchedule | null {
  const body = unwrap(payload)
  if (!Object.keys(body).length) return null
  return {
    investment_id: optionalString(body.investment_id),
    plan_name: optionalString(body.plan_name),
    principal: optionalNumber(body.principal),
    currency: optionalString(body.currency),
    start_date: optionalString(body.start_date),
    maturity_date: optionalString(body.maturity_date),
    status: optionalString(body.status),
    rollover_enabled: optionalBoolean(body.rollover_enabled),
    rollover_mode: optionalString(body.rollover_mode),
  }
}

export async function getInvestmentSchedule(investmentId: string | number): Promise<InvestmentSchedule | null> {
  try {
    return normalizeSchedule(
      await xanoRequest(investmentPath(investmentId, '/schedule'), { method: 'GET' }, { auth: true }),
    )
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** GET /api:ledger-api/investments/{investment_id}/rollover */
export async function getAutoRollover(
  investmentId: string | number,
): Promise<RolloverPreference | null> {
  try {
    const body = unwrap(
      await xanoRequest(investmentPath(investmentId, '/rollover'), { method: 'GET' }, { auth: true }),
    )
    if (!Object.keys(body).length) return null
    return {
      success: optionalBoolean(body.success),
      investment_id: optionalString(body.investment_id) ?? String(investmentId),
      rollover_enabled: optionalBoolean(body.rollover_enabled),
      rollover_mode: optionalString(body.rollover_mode) as RolloverMode | undefined,
      rollover_terms: optionalNumber(body.rollover_terms),
      cancel_before_days: optionalNumber(body.cancel_before_days),
      next_rollover_at: optionalString(body.next_rollover_at),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** PATCH /api:ledger-api/investments/{investment_id}/rollover */
export async function setAutoRollover(
  investmentId: string | number,
  enabled: boolean,
  mode?: RolloverMode,
  options?: { terms?: number; cancelBeforeDays?: number },
): Promise<RolloverPreference | null> {
  try {
    const body = unwrap(
      await xanoRequest(
        investmentPath(investmentId, '/rollover'),
        {
          method: 'PATCH',
          body: JSON.stringify({
            rollover_enabled: enabled,
            ...(mode ? { rollover_mode: mode } : {}),
            ...(options?.terms != null ? { rollover_terms: options.terms } : {}),
            ...(options?.cancelBeforeDays != null ? { cancel_before_days: options.cancelBeforeDays } : {}),
          }),
        },
        { auth: true },
      ),
    )
    // A successful PATCH may answer with an empty body; that still means the
    // preference was saved, so never report it back as an unconnected route.
    if (!Object.keys(body).length) {
      return {
        success: true,
        investment_id: String(investmentId),
        rollover_enabled: enabled,
        rollover_mode: mode,
        rollover_terms: options?.terms,
        cancel_before_days: options?.cancelBeforeDays,
      }
    }
    return {
      success: optionalBoolean(body.success),
      investment_id: optionalString(body.investment_id),
      rollover_enabled: optionalBoolean(body.rollover_enabled) ?? enabled,
      rollover_mode: optionalString(body.rollover_mode) as RolloverMode | undefined,
      rollover_terms: optionalNumber(body.rollover_terms) ?? options?.terms,
      cancel_before_days: optionalNumber(body.cancel_before_days) ?? options?.cancelBeforeDays,
      next_rollover_at: optionalString(body.next_rollover_at),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/investments/{investment_id}/rollover/offer — accept the T-3 retention offer. */
export async function acceptRolloverOffer(
  investmentId: string | number,
  options?: { bonusBps?: number; termDays?: number },
): Promise<RolloverOfferResult | null> {
  const bonusBps = options?.bonusBps ?? ROLLOVER_OFFER_BONUS_BPS
  try {
    const body = unwrap(
      await xanoRequest(
        investmentPath(investmentId, '/rollover/offer'),
        {
          method: 'POST',
          body: JSON.stringify({
            accept: true,
            bonus_bps: bonusBps,
            ...(options?.termDays ? { term_days: options.termDays } : {}),
          }),
        },
        { auth: true },
      ),
    )
    if (!Object.keys(body).length) {
      return { success: true, status: 'recorded', investment_id: String(investmentId), bonus_bps: bonusBps }
    }
    return {
      success: optionalBoolean(body.success),
      status: optionalString(body.status) ?? 'recorded',
      message: optionalString(body.message),
      investment_id: optionalString(body.investment_id) ?? String(investmentId),
      bonus_bps: optionalNumber(body.bonus_bps) ?? bonusBps,
      term_days: optionalNumber(body.term_days),
      next_maturity_at: optionalString(body.next_maturity_at),
    }
  } catch (cause) {
    if (!isPendingRoute(cause)) throw cause
    // Keep the retention offer usable on ledgers that only expose the standing
    // rollover preference; the bonus is applied when the renewal is posted.
    const saved = await setAutoRollover(investmentId, true, 'both', {
      terms: AUTO_ROLLOVER_DEFAULT_TERMS,
      cancelBeforeDays: AUTO_ROLLOVER_CANCEL_DAYS_BEFORE,
    }).catch(() => null)
    if (!saved || saved.success === false) return null
    return {
      success: true,
      status: 'rollover_enabled',
      message: 'Auto-reinvest is on. The bonus rollover rate applies when the ledger posts the renewal.',
      investment_id: String(investmentId),
      bonus_bps: bonusBps,
    }
  }
}

/** POST /api:ledger-api/investments/{investment_id}/top-up — add principal to an active position. */
export async function topUpInvestment(
  investmentId: string | number,
  amount: number,
  currency = 'NGN',
): Promise<InvestmentTopUpResult | null> {
  try {
    const body = unwrap(
      await xanoRequest(
        investmentPath(investmentId, '/top-up'),
        { method: 'POST', body: JSON.stringify({ amount, currency }) },
        { auth: true },
      ),
    )
    if (!Object.keys(body).length) {
      return { success: true, status: 'recorded', investment_id: String(investmentId) }
    }
    return {
      success: optionalBoolean(body.success),
      status: optionalString(body.status) ?? 'recorded',
      message: optionalString(body.message),
      investment_id: optionalString(body.investment_id) ?? String(investmentId),
      principal: optionalNumber(body.principal),
      new_principal: optionalNumber(body.new_principal),
      cap: optionalNumber(body.cap),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/investments/{investment_id}/lock-boost — extend a term mid-flight. */
export async function boostInvestmentLock(
  investmentId: string | number,
  extensionDays: number,
  bonusBps = LOCK_BOOST_RATE_BONUS_BPS,
): Promise<LockBoostResult | null> {
  try {
    const body = unwrap(
      await xanoRequest(
        investmentPath(investmentId, '/lock-boost'),
        {
          method: 'POST',
          body: JSON.stringify({ extension_days: extensionDays, bonus_bps: bonusBps }),
        },
        { auth: true },
      ),
    )
    if (!Object.keys(body).length) {
      return {
        success: true,
        status: 'recorded',
        investment_id: String(investmentId),
        extension_days: extensionDays,
        bonus_bps: bonusBps,
      }
    }
    return {
      success: optionalBoolean(body.success),
      status: optionalString(body.status) ?? 'recorded',
      message: optionalString(body.message),
      investment_id: optionalString(body.investment_id) ?? String(investmentId),
      extension_days: optionalNumber(body.extension_days) ?? extensionDays,
      bonus_bps: optionalNumber(body.bonus_bps) ?? bonusBps,
      new_maturity_at: optionalString(body.new_maturity_at),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/investments/{investment_id}/migrate — move a position to a higher tier. */
export async function migrateInvestmentTier(
  investmentId: string | number,
  targetPlanId: number,
  reason = 'cap_growth',
): Promise<TierMigrationResult | null> {
  try {
    const body = unwrap(
      await xanoRequest(
        investmentPath(investmentId, '/migrate'),
        { method: 'POST', body: JSON.stringify({ target_plan_id: targetPlanId, reason }) },
        { auth: true },
      ),
    )
    if (!Object.keys(body).length) {
      return { success: true, status: 'recorded', investment_id: String(investmentId), target_plan_id: targetPlanId }
    }
    const success = optionalBoolean(body.success)
    return {
      success,
      status: optionalString(body.status) ?? (success === false ? 'failed' : 'recorded'),
      message: optionalString(body.message),
      investment_id: optionalString(body.investment_id) ?? String(investmentId),
      from_plan_id: optionalNumber(body.from_plan_id),
      to_plan_id: optionalNumber(body.to_plan_id) ?? optionalNumber(body.target_plan_id) ?? targetPlanId,
      target_plan_id: optionalNumber(body.target_plan_id) ?? targetPlanId,
      migrated_at: optionalString(body.migrated_at),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/investments/{investment_id}/early-exit */
export type EarlyExitResult = {
  success?: boolean
  status?: string
  message?: string
  investment_id?: string
  penalty?: number
  penalty_bps?: number
  net_payout?: number
  currency?: string
}

export async function requestEarlyExit(
  investmentId: string | number,
  reason = 'member_request',
  penaltyBps = 500,
): Promise<EarlyExitResult | null> {
  try {
    const body = unwrap(
      await xanoRequest(
        investmentPath(investmentId, '/early-exit'),
        {
          method: 'POST',
          body: JSON.stringify({ reason, penalty_bps: penaltyBps, forfeit_unpaid_interest: true }),
        },
        { auth: true },
      ),
    )
    if (!Object.keys(body).length) {
      return { success: true, status: 'recorded', investment_id: String(investmentId) }
    }
    const success = optionalBoolean(body.success)
    return {
      success,
      status: optionalString(body.status) ?? (success === false ? 'failed' : 'recorded'),
      message: optionalString(body.message),
      investment_id: optionalString(body.investment_id) ?? String(investmentId),
      penalty: optionalNumber(body.penalty) ?? optionalNumber(body.early_exit_fee),
      penalty_bps: optionalNumber(body.penalty_bps) ?? optionalNumber(body.early_exit_fee_bps),
      net_payout: optionalNumber(body.net_payout),
      currency: optionalString(body.currency),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/investments/{investment_id}/maturity-resolution */
export async function resolveMaturity(
  investmentId: string | number,
  resolution: MaturityResolutionAction,
): Promise<MaturityResolution | null> {
  try {
    const body = unwrap(
      await xanoRequest(
        investmentPath(investmentId, '/maturity-resolution'),
        { method: 'POST', body: JSON.stringify({ resolution }) },
        { auth: true },
      ),
    )
    // A successful POST may answer with an empty body; the instruction is
    // already recorded, so treat it as accepted rather than "not connected".
    if (!Object.keys(body).length) {
      return { success: true, resolution, status: 'recorded' }
    }
    const success = optionalBoolean(body.success)
    return {
      success,
      resolution: (optionalString(body.resolution) as MaturityResolutionAction | undefined) ?? resolution,
      status: success === false ? 'failed' : 'recorded',
      message: optionalString(body.message),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}
