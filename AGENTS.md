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

## Payment automation

- `payment_settings` is a singleton row (id=1) controlling auto-credit, fee split, and sweep automation.
- `wallet_sweep_targets` stores the cold wallet per asset/network and threshold.
- `wallet_sweeps` is the hot-to-cold instruction queue.
- `payments/auto_credit_deposit` credits a verified deposit and optionally queues a sweep.
- `admin/apply-fee-split` posts fee revenue/reserve entries for settled withdrawals.
- `/admin/payment-controls` controls the switches and targets.
- `/admin/wallet-sweeps` records broadcast hashes and completion.
- `/api/cron/payment-ops` runs the fee split daily.
