import { z } from "zod"

import { xanoRequest } from "@/lib/xano-auth"

const parseResponse = <T>(schema: z.ZodType<T>, response: unknown, label: string): T => {
  const parsed = schema.safeParse(response)

  if (!parsed.success) {
    console.error(`Invalid ledger response for ${label}:`, parsed.error.format())
    throw new Error(`Invalid ledger response for ${label}`)
  }

  return parsed.data
}

const request = async <T>(
  path: string,
  schema: z.ZodType<T, any, any>,
  options: {
    auth?: boolean
    query?: Record<string, string | number | undefined>
  } = {}
): Promise<T> => {
  const query = new URLSearchParams()

  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      query.set(key, String(value))
    }
  }

  const url = query.size > 0 ? `${path}?${query.toString()}` : path
  const response = await xanoRequest<Record<string, unknown>>(url, {}, { auth: options.auth ?? false })

  return parseResponse(schema, response, path)
}

// ============================================================================
// 1. /api:ledger-api/admin/dashboard
// ============================================================================

export const LedgerAccountSchema = z.object({
  id: z.number(),
  created_at: z.number().nullable().optional(),
  ledger_id: z.number(),
  account_number: z.string(),
  name: z.string(),
  type: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
  currency: z.string(),
  balance: z.number().nullable().optional(),
  debit_balance: z.number().nullable().optional(),
  credit_balance: z.number().nullable().optional(),
  status: z.enum(["active", "frozen", "closed"]).nullable().optional(),
  metadata: z.record(z.string(), z.any()).nullable().optional(),
})

export const LedgerRecentTransactionSchema = z.object({
  id: z.number(),
  created_at: z.number().nullable().optional(),
  ledger_id: z.number(),
  reference: z.string(),
  description: z.string(),
  currency: z.string(),
  amount: z.number(),
  status: z.enum(["posted", "pending", "void", "rejected"]).nullable().optional(),
  metadata: z.record(z.string(), z.any()).nullable().optional(),
  user_id: z.number().nullable().optional(),
})

export const LedgerAdminDashboardResponseSchema = z.object({
  ledger_id: z.number(),
  kpis: z.object({
    total_assets_cents: z.number(),
    total_liabilities_cents: z.number(),
    total_equity_cents: z.number(),
    total_revenue_cents: z.number(),
    total_expenses_cents: z.number(),
    active_principal_cents: z.number(),
    accrued_yield_cents: z.number(),
    account_count: z.number(),
    active_investments_count: z.number(),
  }),
  trial_balance: z.object({
    is_balanced: z.boolean(),
    sum_debits_cents: z.number(),
    sum_credits_cents: z.number(),
    delta_cents: z.number(),
  }),
  recent_transactions: z.array(LedgerRecentTransactionSchema),
  accounts: z.array(LedgerAccountSchema),
})

export type LedgerAdminDashboardResponse = z.infer<typeof LedgerAdminDashboardResponseSchema>

// ============================================================================
// 2. /api:yYNRHo4K/fn_admin_dashboard
// ============================================================================

export const AdminDashboardAlertSchema = z.object({
  severity: z.enum(["critical", "warn"]),
  message: z.string(),
  value: z.number(),
})

export const AdminDashboardResponseSchema = z.object({
  alerts: z.array(AdminDashboardAlertSchema),
  position: z.object({
    assets: z.object({ total: z.number() }),
    liabilities: z.object({ total: z.number() }),
    equity: z.object({
      net: z.number(),
      surplus_ratio: z.number(),
      surplus_status: z.enum(["healthy", "tight", "underwater"]),
    }),
  }),
  aum: z.object({ active_principal: z.number() }),
  today: z.object({
    interest_accrued: z.number(),
    deposits: z.number(),
    withdrawals: z.number(),
    new_users: z.number(),
  }),
  counts: z.object({
    active_investors: z.number(),
    pending_withdrawals: z.number(),
    pending_deposits: z.number(),
    total_pending_approvals: z.number(),
  }),
  interest_forecast: z.object({
    daily_interest_due: z.number(),
    coverage_days: z.number(),
    projected_total: z.number(),
    maturities_30d: z.number(),
  }),
  charts: z.object({
    cashflow: z.array(z.any()),
    liability_vs_asset: z.array(
      z.object({
        name: z.string(),
        value: z.number(),
      })
    ),
    plan_mix: z.array(
      z.object({
        plan_id: z.number(),
        name: z.string(),
        principal: z.number(),
        investors_count: z.number(),
      })
    ),
  }),
  lifetime: z.object({
    total_credited: z.number(),
    total_debited: z.number(),
    net_inflow: z.number(),
  }),
  costs_to_date: z.number(),
  generated_at: z.number(),
})

export type AdminDashboardResponse = z.infer<typeof AdminDashboardResponseSchema>

// ============================================================================
// 3. /api:yYNRHo4K/fn_admin_pending
// ============================================================================

const decodeJsonValue = (value: unknown): unknown => {
  let current = value
  for (let depth = 0; depth < 2 && typeof current === "string"; depth++) {
    const trimmed = current.trim()
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) break
    try {
      current = JSON.parse(trimmed)
    } catch {
      break
    }
  }
  return current
}

const objectValue = (value: unknown): Record<string, unknown> | undefined => {
  const decoded = decodeJsonValue(value)
  return decoded && typeof decoded === "object" && !Array.isArray(decoded)
    ? decoded as Record<string, unknown>
    : undefined
}

const arrayValue = (value: unknown): unknown[] => {
  const rows = (items: unknown[]) => items
    .map(decodeJsonValue)
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
  const decoded = decodeJsonValue(value)
  if (Array.isArray(decoded)) return rows(decoded)
  const object = objectValue(decoded)
  if (!object) return []
  for (const key of ["items", "data", "rows", "records"]) {
    const nested = decodeJsonValue(object[key])
    if (Array.isArray(nested)) return rows(nested)
  }
  return []
}

const booleanValue = (value: unknown): boolean => {
  if (typeof value === "boolean") return value
  if (typeof value === "number") return value !== 0
  return ["true", "1", "yes"].includes(String(value ?? "").trim().toLowerCase())
}

const optionalNumber = z.preprocess(
  (value) => value === null || value === "" ? undefined : value,
  z.coerce.number().optional(),
)

const timestampValue = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") return undefined
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return numeric
  const parsed = Date.parse(String(value))
  return Number.isNaN(parsed) ? undefined : parsed
}

const optionalTimestamp = z.preprocess(timestampValue, z.number().optional())

export const AdminPendingUserSchema = z.preprocess(objectValue, z.object({
  id: z.coerce.number().catch(0),
  name: z.string().nullish().transform((value) => value ?? "Unknown"),
  email: z.string().nullish(),
  created_at: optionalTimestamp,
}).passthrough().nullish())

export const AdminPendingItemSchema = z.object({
  id: z.coerce.number().catch(0),
  reference: z.string().nullish().transform((value) => value ?? ""),
  description: z.string().nullish().transform((value) => value ?? ""),
  amount: z.coerce.number().catch(0),
  currency: z.string().nullish().transform((value) => value ?? "USDT"),
  status: z.string().nullish().transform((value) => value ?? "pending"),
  created_at: z.preprocess(timestampValue, z.number().catch(0)),
  age_seconds: z.coerce.number().catch(0),
  is_overdue: z.preprocess(booleanValue, z.boolean().catch(false)),
  user: AdminPendingUserSchema,
  method: z.string().nullish(),
  gateway_ref: z.string().nullish(),
  tx_hash: z.string().nullish(),
  risk_flags: z.preprocess(decodeJsonValue, z.array(z.any()).catch([])),
  channel: z.string().nullish(),
  partner_name: z.string().nullish(),
  partner_reference: z.string().nullish(),
  proof_url: z.string().nullish(),
}).passthrough()

export const AdminPendingResponseSchema = z.preprocess((response) => {
  const decoded = decodeJsonValue(response)
  if (Array.isArray(decoded)) return { items: decoded }
  const payload = objectValue(decoded) ?? {}
  const source = objectValue(payload.data) ?? payload
  const items = arrayValue(source.items ?? source.data ?? payload.items ?? payload.data ?? decoded)
  return {
    ...payload,
    ...source,
    kind: source.kind ?? source.p_kind ?? payload.kind ?? payload.p_kind,
    items,
    curPage: source.curPage ?? source.cur_page ?? source.page ?? payload.page,
    nextPage: source.nextPage ?? source.next_page ?? payload.next_page,
    prevPage: source.prevPage ?? source.prev_page ?? payload.prev_page,
    itemsReceived: source.itemsReceived ?? source.items_received ?? source.total_count ?? payload.total_count ?? items.length,
    generated_at: source.generated_at ?? source.generatedAt ?? payload.generated_at ?? payload.generatedAt,
  }
}, z.object({
  kind: z.string().nullish(),
  items: z.array(AdminPendingItemSchema),
  curPage: optionalNumber,
  nextPage: optionalNumber,
  prevPage: optionalNumber,
  itemsReceived: z.coerce.number().catch(0),
  generated_at: optionalNumber,
}).passthrough())

export type AdminPendingResponse = z.infer<typeof AdminPendingResponseSchema>

// ============================================================================
// 4. /api:yYNRHo4K/fn_admin_user_list
// ============================================================================

const optionalNumericValue = z.coerce.number().nullable().optional()

export const AdminUserListItemSchema = z.object({
  id: z.coerce.number(),
  name: z.string().nullish().transform((value) => value ?? "Unknown"),
  email: z.string().nullish(),
  role: z.string().nullish(),
  status: z.string().nullish(),
  kyc_status: z.string().nullish(),
  created_at: optionalNumericValue,
  invested: z.coerce.number().catch(0),
  earned: z.coerce.number().catch(0),
  wallet: z.coerce.number().catch(0),
  referral_earned: z.coerce.number().catch(0),
  referrals: z.coerce.number().catch(0),
  deposits_count: z.coerce.number().catch(0),
}).passthrough()

export const AdminUserListResponseSchema = z.preprocess((response) => {
  const decodedResponse = decodeJsonValue(response)
  if (Array.isArray(decodedResponse)) return { items: decodedResponse }
  if (!decodedResponse || typeof decodedResponse !== "object") return decodedResponse

  const payload = decodedResponse as Record<string, unknown>
  const decodedData = decodeJsonValue(payload.data)
  const nested = decodedData && typeof decodedData === "object" && !Array.isArray(decodedData)
    ? decodedData as Record<string, unknown>
    : undefined
  const source = nested ?? payload
  const itemCandidates = [source.items, source.users, source.records, source.data, decodedData]
    .map(decodeJsonValue)
  const items = itemCandidates.find(Array.isArray)

  return {
    ...payload,
    ...source,
    items,
    curPage: source.curPage ?? source.cur_page ?? source.page ?? payload.curPage ?? payload.cur_page ?? payload.page,
    nextPage: source.nextPage ?? source.next_page ?? payload.nextPage ?? payload.next_page,
    prevPage: source.prevPage ?? source.prev_page ?? payload.prevPage ?? payload.prev_page,
    itemsReceived: source.itemsReceived ?? source.items_received ?? payload.itemsReceived ?? payload.items_received ?? (Array.isArray(items) ? items.length : 0),
    generated_at: source.generated_at ?? source.generatedAt ?? payload.generated_at ?? payload.generatedAt,
  }
}, z.object({
  items: z.array(AdminUserListItemSchema),
  curPage: optionalNumericValue,
  nextPage: optionalNumericValue,
  prevPage: optionalNumericValue,
  itemsReceived: z.coerce.number().catch(0),
  generated_at: optionalNumericValue,
}).passthrough())

export type AdminUserListResponse = z.infer<typeof AdminUserListResponseSchema>

// ============================================================================
// 5. /api:yYNRHo4K/fn_admin_investments
// ============================================================================

export const AdminInvestmentUserSchema = z.preprocess(objectValue, z.object({
  id: z.coerce.number().catch(0),
  name: z.string().nullish().transform((value) => value ?? "Unknown"),
  email: z.string().nullish(),
}).passthrough().nullish())

export const AdminInvestmentPlanSchema = z.preprocess(objectValue, z.object({
  id: z.coerce.number().catch(0),
  name: z.string().nullish().transform((value) => value ?? "Unassigned plan"),
  daily_rate_bps: z.coerce.number().catch(0),
  duration_days: z.coerce.number().catch(0),
}).passthrough().nullish())

export const AdminInvestmentItemSchema = z.object({
  id: z.coerce.number().catch(0),
  user: AdminInvestmentUserSchema,
  plan: AdminInvestmentPlanSchema,
  principal: z.coerce.number().catch(0),
  daily_rate_bps: optionalNumber,
  currency: z.string().nullish().transform((value) => value ?? "USDT"),
  status: z.string().nullish(),
  accrued_total: optionalNumber,
  created_at: optionalTimestamp,
  ends_at: optionalTimestamp,
  last_accrual_at: optionalTimestamp,
}).passthrough()

export const AdminInvestmentsResponseSchema = z.preprocess((response) => {
  const decoded = decodeJsonValue(response)
  if (Array.isArray(decoded)) return { items: decoded }
  const payload = objectValue(decoded) ?? {}
  const source = objectValue(payload.data) ?? payload
  const items = arrayValue(source.items ?? source.data ?? payload.items ?? payload.data ?? decoded)
  return {
    ...payload,
    ...source,
    items,
    curPage: source.curPage ?? source.cur_page ?? source.page ?? payload.page,
    nextPage: source.nextPage ?? source.next_page ?? payload.next_page,
    prevPage: source.prevPage ?? source.prev_page ?? payload.prev_page,
    itemsReceived: source.itemsReceived ?? source.items_received ?? source.total_count ?? payload.total_count ?? items.length,
    generated_at: source.generated_at ?? source.generatedAt ?? payload.generated_at ?? payload.generatedAt,
  }
}, z.object({
  items: z.array(AdminInvestmentItemSchema),
  curPage: optionalNumber,
  nextPage: optionalNumber,
  prevPage: optionalNumber,
  itemsReceived: z.coerce.number().catch(0),
  generated_at: optionalNumber,
}).passthrough())

export type AdminInvestmentsResponse = z.infer<typeof AdminInvestmentsResponseSchema>

// ============================================================================
// Fetch helpers
// ============================================================================

export const getLedgerAdminDashboard = async (ledgerId = 1): Promise<LedgerAdminDashboardResponse> => {
  return request<LedgerAdminDashboardResponse>("/api:ledger-api/admin/dashboard", LedgerAdminDashboardResponseSchema, {
    auth: true,
    query: { ledger_id: ledgerId },
  })
}

export const getAdminDashboard = async (): Promise<AdminDashboardResponse> => {
  return request<AdminDashboardResponse>("/api:yYNRHo4K/fn_admin_dashboard", AdminDashboardResponseSchema, {
    auth: true,
  })
}

export const getAdminPending = async (params: { p_kind?: "deposits" | "withdrawals"; p_status?: "pending" | "approved" | "rejected" | "settled"; page?: number; per_page?: number } = {}): Promise<AdminPendingResponse> => {
  return request<AdminPendingResponse>("/api:yYNRHo4K/fn_admin_pending", AdminPendingResponseSchema, {
    auth: true,
    query: params,
  })
}

export const getAdminUserList = async (params: { p_search?: string; p_status?: "admin" | "member"; page?: number; per_page?: number } = {}): Promise<AdminUserListResponse> => {
  return request<AdminUserListResponse>("/api:yYNRHo4K/fn_admin_user_list", AdminUserListResponseSchema, {
    auth: true,
    query: params,
  })
}

export const getAdminInvestments = async (params: { page?: number; per_page?: number } = {}): Promise<AdminInvestmentsResponse> => {
  return request<AdminInvestmentsResponse>("/api:yYNRHo4K/fn_admin_investments", AdminInvestmentsResponseSchema, {
    auth: true,
    query: params,
  })
}

export const approveDeposit = async (payload: Record<string, unknown>) => {
  return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_approve_deposit", { method: "POST", body: JSON.stringify(payload) }, { auth: true })
}

export const settleWithdrawal = async (payload: Record<string, unknown>) => {
  return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_settle_withdrawal", { method: "POST", body: JSON.stringify(payload) }, { auth: true })
}

export const getAdminUser360 = async (id: number | string) => {
  return xanoRequest<Record<string, unknown>>(`/api:yYNRHo4K/fn_admin_user_360?p_user=${encodeURIComponent(String(id))}`, {}, { auth: true })
}

export default {
  getLedgerAdminDashboard,
  getAdminDashboard,
  getAdminPending,
  getAdminUserList,
  getAdminInvestments,
}
