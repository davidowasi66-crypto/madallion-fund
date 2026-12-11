# Madallion Fund

Next.js 16 frontend with a Xano backend and double-entry ledger.

## Xano

- Workspace: `170283`
- Ledger API group: `438134`
- Payments API group: `439002`
- Admin API group: `438767`
- Admin frontend uses `/api:yYNRHo4K/*` through `xanoAdminFunctionRequest`.
- Member payment routes use `/api:dKuEO75q/*` through `xanoPaymentRequest`.
- Xano has no `timestamp_add_days` filter. Use `add_secs_to_timestamp` (for example, `"now"|add_secs_to_timestamp:86400`).
- `now` inside a JSON object literal is stored as the string `"now"`. Use `"now"|add_secs_to_timestamp:0` when writing a timestamp into `metadata`.

## Payment rails

- `payment_endpoints` table stores admin-managed deposit addresses per asset/network.
- `payment_events` table is the audit trail for webhooks, on-chain verification, and reconciliation.
- `deposit/address` returns only active endpoints to members.
- `admin/payment-endpoints` lists, creates, updates, and archives deposit points.
- `payments/verify-deposit` verifies TRC20 and EVM deposits against public chain RPCs.
- `admin/payment-events` and `admin/reconciliation` power the admin operations pages.

## Commands

```bash
npm run dev
npm run build
npx tsc --noEmit
```

## Admin pages

- `/admin/payment-points` — deposit wallets per network
- `/admin/payment-events` — webhook and verification log, manual verify
- `/admin/reconciliation` — stale payments and exception queue

## Fee settings

- `fee_settings` table stores admin-controlled fee rules by fee type, asset, and network.
- Resolution order: asset+network, asset+ALL, ALL+network, ALL+ALL. Missing specific rules fall back to `withdrawal`.
- `payments/resolve_fee` performs the cascade.
- `ledger-api/fee-policy` reads `fee_settings`; optional `asset` and `network` query params select overrides.
- `withdrawal/request` ignores client `fee_bps` and reads the server fee rule. The legacy input remains only for old clients.
- `/admin/fee-settings` sets rate, min/max fee, minimum amount, and enabled/disabled per stablecoin/network.
- Fee split controls remain separate in `/admin/payment-controls`.

## Payment automation

- `payment_settings` is a singleton row (id=1) controlling auto-credit, fee split, and sweep automation.
- `wallet_sweep_targets` stores the cold wallet per asset/network and threshold.
- `wallet_sweeps` is the hot-to-cold instruction queue.
- `payments/auto_credit_deposit` credits a verified deposit and optionally queues a sweep.
- `admin/apply-fee-split` posts fee revenue/reserve entries for settled withdrawals.
- `/admin/payment-controls` controls the switches and targets.
- `/admin/wallet-sweeps` records broadcast hashes and completion.
- `/api/cron/payment-ops` runs the fee split daily.

## Crypto Chief

- Removed on 2026-12-01. The API group, tables, and workspace functions were deleted; no merchant credentials remain in Xano. The external Crypto Chief account itself is not deletable from Xano and must be closed on crypto-chief.com.

## Admin-only ledger endpoints

- `POST /api:ledger-api/admin/seed`, `POST /api:ledger-api/transactions/{id}/reverse`, `POST /api:ledger-api/accrual/run`, and `POST /api:ledger-api/bank/sync` require a user token and an admin/superadmin role.
- `/api/cron/accrual-run` authenticates with `getXanoServiceToken()`; do not call `/accrual/run` without a token.
- `POST /api:dKuEO75q/webhook` is still public and does not verify a gateway signature. Add signature verification before exposing it publicly.

## Member wallet

- Withdrawal minimums in `lib/program-limits.ts`: first withdrawal 5 USDT, standard 10 USDT. Rail minimums are Polygon 5, BEP20 10, TRC20 25; the first Polygon withdrawal is free.
- Wallet hero order: Available → status strip (locked principal + accrued with dates) → CTAs → stats strip → activity → ledger row.
- The ledger row opens a sheet ordered Principal held → Accrued interest → Available; it is an internal view, not a set of member-facing balance cards.
- Certificates live on the investments/profile path, not the wallet.

## Early exit

- `POST /api:ledger-api/investments/{investment_id}/early-exit` is a **partial** exit. It does not close the position.
- `amount` is in minor units. It must be at least 10 USDT and at most 30% of `metadata.original_principal`. Omit it to take the maximum allowed.
- Partial exits open on day 7 and close 7 days before maturity. Trial positions and positions that already used their one partial exit are rejected.
- The penalty comes from `payments/resolve_fee` with fee key `early_exit` (currently 300 bps = 3%) and applies only to the exited amount. Min/max fee rules are honoured.
- Unpaid accrued interest on the exited slice is paid with the exit. The rest of the unpaid interest stays attached to the remaining principal.
- Ledger entries debit `platform:cash:{ledger_id}` for the exit amount, credit the member principal wallet for the net payout, credit `platform:early_exit_fee:{ledger_id}` for the penalty, and debit `platform:interest_expense:{currency}` for any accrued interest paid.
- A partial exit reduces `principal`, sets `metadata.partial_exit_taken`, and leaves the same rate and original maturity date.
- Requests use the deterministic key `partial_exit:{investment_id}`; a completed replay returns `already_processed` with the original result.
- Plan metadata `early_exit_allowed` gates the endpoint and the member UI. All active plans are enabled.
- Member UI lives in `components/early-exit-card.tsx`, rendered on each active investment row.

## Ledger request budget

- Xano rate-limits one IP after roughly ten requests per minute. `lib/xano-auth.ts` keeps a rolling five-request/60s window in `localStorage`, serializes requests with a 2s gap, caches GETs for 5 minutes, and persists a 70s cooldown after a 429.
- Never add fallback chains that call several Xano endpoints after a 429. `getPlans` uses the `/api/plans` BFF once and throws so SWR can retry; plan widgets share `antiThrottleSwrConfig`, which does not add a short 429 retry.
- The dashboard loads profile, accounts, then transactions, and skips later calls while throttled. Activity feed and referral credits are delayed so they do not compete with the first paint.
- Do not mount the investment tracking widget while the dashboard is rate-limited; it would spend another request inside the same window.
