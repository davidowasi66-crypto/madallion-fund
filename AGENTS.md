# Madallion Fund

Next.js 16 frontend with a Xano backend and double-entry ledger.

## Xano

- Workspace: `170283`
- Ledger API group: `438134`
- Payments API group: `439002`
- Admin API group: `438767`
- Admin frontend uses `/api:yYNRHo4K/*` through `xanoAdminFunctionRequest`.
- Member payment routes use `/api:dKuEO75q/*` through `xanoPaymentRequest`.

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

## Member wallet

- Withdrawal minimum is 2 USDT (200 minor units) in `fee_settings` and `lib/program-limits.ts`.
- Wallet hero order: Available → status strip (locked principal + accrued with dates) → CTAs → stats strip → activity → ledger row.
- The ledger row opens a sheet ordered Principal held → Accrued interest → Available; it is an internal view, not a set of member-facing balance cards.
- Certificates live on the investments/profile path, not the wallet.

## Early exit

- `POST /api:ledger-api/investments/{investment_id}/early-exit` partially or fully exits an active investment before maturity.
- `amount` is in minor units. Omit it to exit the full remaining principal.
- The penalty comes from `payments/resolve_fee` with fee key `early_exit` (currently 500 bps = 5%) and applies only to the exited amount. Min/max fee rules are honoured.
- Ledger entries debit `platform:cash:{ledger_id}` for the exit amount, credit the member principal wallet for the net payout, and credit `platform:early_exit_fee:{ledger_id}` for the penalty.
- A full exit sets the investment status to `cancelled` and forfeits unpaid accrued interest. A partial exit reduces `principal` and leaves the contract active.
- Requests accept an `idempotency_key`; replays return `already_processed` with the original transaction.
- Plan metadata `early_exit_allowed` gates the endpoint and the member UI. All active plans are enabled.
- Member UI lives in `components/early-exit-card.tsx`, rendered on each active investment row.

## Ledger request budget

- Xano rate-limits one IP after roughly ten requests per minute. `lib/xano-auth.ts` keeps a rolling seven-request/60s window in `localStorage`, serializes requests, and persists a 65s cooldown after a 429.
- Never add fallback chains that call several Xano endpoints after a 429. `getPlans` uses the `/api/plans` BFF once and throws so SWR can retry; plan widgets share `antiThrottleSwrConfig`.
- The dashboard loads profile, accounts, then transactions, and skips later calls while throttled. Activity feed and referral credits are delayed so they do not compete with the first paint.
