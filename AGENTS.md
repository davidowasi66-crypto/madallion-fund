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
- Meta MCP (workspace writes): `https://x8ki-letl-twmt.n7.xano.io/x2/mcp/meta/mcp/stream`, authenticated with `Authorization: Bearer $XANO_MCP_TOKEN` (Metadata API JWT). The docs-only MCP (`/x2/mcp/AcBu18kt/...`) cannot write to the workspace.
- `user.lock_until` (timestamp) holds the wallet lock. Deposit credit sets it to `now + LOCK_PERIOD_DAYS` (default 30); the plan maturity can override it.
- `account.fee_retained` (int, minor units) tracks cumulative early-exit fees retained on `platform:early_exit_fee:<ledger_id>`.
- `account` has a composite unique index on `(account_number, ledger_id)` so each ledger can hold its own `platform:cash` account.
- `crypto_orders` table (id `921685`) stores CryptAPI, NOWPayments, and static checkout orders: `order_id` (unique), `user_id`, `network`, `asset`, `amount`, `address_in`, `nonce`, `status`, `txid_in`, `value_coin`, `value_forwarded_coin`, `ledger_status`, `paid_at`, `metadata`.

## Payment rails

- `payment_endpoints` table stores admin-managed deposit addresses per asset/network.
- `payment_events` table is the audit trail for webhooks, on-chain verification, and reconciliation.
- `deposit/address` returns only active endpoints to members.
- `admin/payment-endpoints` lists, creates, updates, and archives deposit points.
- `payments/verify-deposit` verifies TRC20 and EVM deposits against public chain RPCs.
- `admin/payment-events` and `admin/reconciliation` power the admin operations pages.
- NOWPayments is an internal multi-coin provider only. Member and admin UI call the lane `auto-convert` or `multi-coin` and never show the provider name.

## Commands

```bash
npm run dev
npm run build
npx tsc --noEmit
```

- Remote preview hosts must be listed in `next.config.mjs` `allowedDevOrigins`. Otherwise Next blocks HMR/font chunks and client hydration stalls with server-rendered loading states.

## Admin pages

- `/admin/payment-points` — deposit wallets per network
- `/admin/payment-events` — webhook and verification log, manual verify
- `/admin/reconciliation` — stale payments and exception queue
- `/admin/liabilities` — live reserve and rail-health panel. `GET /api/admin/treasury/rail-health` reads Crypto Chief balances for BEP20/TRC20 hot and cold wallets; the page combines them with Xano 7d/30d maturities and open sweeps. The route requires an admin session. Unmatched sweeps are pending, broadcast, or completed without a `tx_hash`.
- `/admin/certificates` — withdrawal, deposit, and investment certificate console. Withdrawal and investment records can create signed public links and share to Telegram, WhatsApp, or X. Withdrawal records also have a `Preview & share receipt` action that opens `WithdrawalShareDialog`; deposit records use the `DepositCertificateCard` preview, which opens `PaymentProof`.
- `/preview/certificates` — noindex sample posters for the deposit and withdrawal certificate layouts. It uses the production `proofSvg` renderer with fixed preview data and no member records. `proofSvg` renders the Madallion seal, deposit/withdrawal movement icon, on-chain explorer block (BscScan, Etherscan, Polygonscan, Tronscan, Basescan, Solscan), full transaction hash, explorer URL, website/plans links, verification QR, and Telegram/WhatsApp/X brand icons. `explorerDetails()` maps `network` + tx hash to the correct explorer URL. The QR label switches to `SCAN TO OPEN <EXPLORER>` and the on-chain block is wrapped in an explorer link when a tx URL exists.
- `components/certificate-share-poster.tsx` renders the bold deposit/withdrawal share popup used by `PaymentProof`. It mirrors the withdrawal poster layout: stickers, medallion, large amount, detail grid, on-chain verification card with copyable tx hash, an `Open on <explorer>` action, a certificate preview that links to the explorer, share/download/copy controls, and social links. `WithdrawalShareDialog` remains the dedicated withdrawal flow. Both popups also expose `Download certificate image`, which exports the 1080×1350 certificate PNG separately from the 1080×1920 receipt poster. `/admin/certificates` previews investment records through `InvestmentCertificatePreview`; `/preview/certificates` includes a sample investment certificate alongside the deposit and withdrawal samples.
- `lib/shareable-image.ts` `popupPosterSvg()` renders the 1080×1920 shareable receipt poster used by both deposit and withdrawal popups. Share/download exports this popup poster; `proofSvg` remains the certificate preview. The poster includes stickers, medallion, amount, detail grid, on-chain card with full tx hash and explorer URL, an explorer-targeted verification QR (`SCAN TO OPEN <EXPLORER>`), and site/plans links. The QR falls back to the public proof URL when no tx URL exists.

## Fee settings

- `fee_settings` table stores admin-controlled fee rules by fee type, asset, and network.
- Resolution order: asset+network, asset+ALL, ALL+network, ALL+ALL. Missing specific rules fall back to `withdrawal`.
- `payments/resolve_fee` performs the cascade.
- `ledger-api/fee-policy` reads `fee_settings`; optional `asset` and `network` query params select overrides.
- `withdrawal/request` ignores client `fee_bps` and reads the server fee rule. The legacy input remains only for old clients.
- `/admin/fee-settings` sets rate, min/max fee, minimum amount, and enabled/disabled per stablecoin/network.
- `fee_settings` money fields (`min_fee`, `max_fee`, `min_amount`) are minor units. `getFeePolicy` converts them to major units before display and quote calculations.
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

## Admin alerts

- `ADMIN_ALERT_WEBHOOK` is `/api/admin/alerts/topup`; it resolves via `APP_URL`/`NEXT_PUBLIC_APP_URL`, or `VERCEL_URL` on Vercel. Set `APP_URL` to a custom domain when needed.
- `ADMIN_ALERT_SECRET` signs the JSON body with HMAC-SHA256 (`X-Admin-Alert-Signature`); the sender also sends `X-Admin-Alert-Timestamp`.
- The receiver rejects invalid signatures and timestamps older than 5 minutes.
- The receiver stores alerts in `payment_events` via `POST /api:yYNRHo4K/admin/alerts`; they appear in `/admin/payment-events`.
- `xano-withdraw-handler.js` sends a `withdrawal.queued_for_topup` alert when the vault balance is below the net payout.
- `test-admin-alert.js` verifies signing, replay rejection, and payment_events storage offline.

## Crypto Chief

- Active for hot-wallet payouts. Credentials: `CRYPTO_CHIEF_MERCHANT_ID`, `CRYPTO_CHIEF_API_KEY`; requests are HMAC-SHA256 v1 signed.
- Payout: `POST /v1/payout/execute`; balance: `POST /v1/blockchain/wallet/balance`.
- The earlier 2026-12-01 removal note is obsolete; the integration is back in use.

## Public payout proof

- `GET /api/public/settlements` reads settled withdrawals through `fn_admin_pending` and returns only masked holder names, masked references, timestamps, network, amount, and a validated txid/explorer URL.
- `/proof` renders `PublicSettlementLedger`: searchable across loaded rows, with a “Load all settlements” control capped at 20 pages.
- `ActivityTicker` prefers live ledger rows and falls back to synthetic sample rows when the live feed is empty. The public settlement ledger is always live-only.
- `XANO_SERVICE_TOKEN` can expire. `getXanoLoginToken()` creates a cached admin session from `XANO_SERVICE_EMAIL`/`XANO_SERVICE_PASSWORD` and public/cron callers retry once on a 401.
- `POST /api/cron/settlement-report` posts the weekly settled-payout count and total to Telegram. `vercel.json` schedules it for Monday 09:00 Africa/Lagos.

## Admin-only ledger endpoints

- `POST /api:ledger-api/admin/seed`, `POST /api:ledger-api/transactions/{id}/reverse`, `POST /api:ledger-api/accrual/run`, and `POST /api:ledger-api/bank/sync` require a user token and an admin/superadmin role.
- `/api/cron/accrual-run` authenticates with `getXanoServiceToken()`; do not call `/accrual/run` without a token.
- `POST /api:dKuEO75q/webhook` is still public and does not verify a gateway signature. Add signature verification before exposing it publicly.

## Member wallet

- Withdrawal minimums in `lib/program-limits.ts`: first withdrawal 5 USDT, standard 10 USDT. Rail minimums are Polygon 5, BEP20 10, TRC20 25; the first Polygon withdrawal is free.
- Wallet hero order: Available → total portfolio → status strip (locked principal + accrued with dates) → CTAs → stats strip → activity → ledger row.
- The ledger row opens a sheet ordered Total portfolio → Principal held → Accrued interest → Available. Principal held is non-interactive and muted; it says the money is available when the plan finishes. Only Available is withdrawable.
- `Available` is the ledger wallet balance. `Principal held` comes from active investments. `Accrued interest` is `accrued_total - metadata.settled_interest_total`, so settled interest is not counted twice.
- `normalizeInvestment` converts `accrued_total`, `settled_interest_total`, and `net_accrued_total` from minor units. The investments list exposes `settled_interest_total` and `net_accrued_total`.
- Interest is credited into the member wallet on the plan cadence by `ledger/run_daily_accrual`; once there it is Available and can be withdrawn subject to the programme minimum. Unpaid accrued interest is not withdrawable.
- `lib/payout-cadence.ts#nextSettlementAt` resolves daily, weekly, biweekly, monthly, and at-maturity dates. `currentSettlementCycle` returns the open cycle, including a past end date while the ledger is waiting to credit it.
- `AccrualCycleMeter` in `investment-widgets.tsx` fills with unpaid interest for the current cycle. It resets when `metadata.last_settlement_at` advances after the ledger credits the cycle. Daily plans use the day clock because their interest is credited in the same run; weekly, biweekly, monthly, and at-maturity plans use accrued interest against the cycle target. The full state pulses and says the ledger credits at the next run, then the amount is withdrawable from Available.
- New investments default `rollover_enabled=false`: principal returns to Available at maturity unless the member opts in to auto-reinvest. The maturity nudges and notices say whether the principal is returning or rolling over.
- Certificates live on the investments/profile path, not the wallet.

## Yield compounding, plan clarity, and statements

- `POST /api:ledger-api/investments/{investment_id}/topup` accepts `source: "accrued"`. It moves accrued interest into principal without a cash movement, decrements `accrued_total`, and enforces the plan tier cap for every top-up source. Read the cap from `plan.metadata.max_deposit_cents` (fallback `plan.metadata.max_amount * 100`); top-level `plan.max_amount` is null.
- Top-up metadata timestamps use `"now"|add_secs_to_timestamp:0`. A bare `now` inside a JSON object literal is stored as the string `"now"`.
- `InvestmentTopUpCard` shows a one-click "Compound accrued yield" action when `net_accrued_total > 0` and tier room exists.
- Landing plan cards lead with daily rate, total term return, min-max range, payout cadence, and net illustrative return. Fee and early-exit detail sit behind the "View fee & exit terms" disclosure.
- Plan cards, the comparison table, and the calculator separate daily accrual from payout cadence and show the first payout day. The calculator labels its per-day/week/month figures as accrual, not payout.
- `PlanPayoutChart` compares standard simple-interest cadence with growth-mode daily compounding in the plan calculator.
- Dashboard statement downloads use `lib/csv.ts`. The onboarding checklist and portfolio chart are member-only and delayed behind the first ledger paint.

## Interest settlement cycles

- `POST /api:ledger-api/investments/{id}/settle` accepts `mode: "interest"` (default) or `"maturity"`.
- `interest` settles only a due cycle: daily plans settle daily; weekly, biweekly, and semiannual plans settle after `settlement_interval_days`; monthly plans settle on `settlement_day_of_month` or month-end; at-maturity plans settle at `ends_at`.
- The endpoint returns HTTP 200 with `status: "not_due"` when the cycle is not complete, `settled_amount` in minor units, and the refreshed wallet balance.
- `run_daily_accrual` posts the ledger credit; the daily interest idempotency key keeps repeated calls safe. A missing `metadata.settled_interest_total` is treated as 0, so interval and maturity plans catch up on all unpaid interest.
- The member meter in `components/investment-widgets.tsx` calls the endpoint automatically when the cycle reaches 100% and refreshes the wallet through `refreshWallet`.
- Use `now|to_seconds` for comparisons and `now|add_secs_to_timestamp:0` when storing `now` inside `var.update` or a JSON object literal. Bare `now` can remain the string `"now"`.

## Standard plan cadence

- Starter accrues daily and pays at maturity.
- Bronze and Silver settle weekly (`settlement_interval_days: 7`, `first_settlement_day: 7`) until maturity.
- Gold and Platinum settle monthly (`settlement_interval_days: 30`, `first_settlement_day: 30`, `settlement_day_of_month: 30`).
- Diamond settles semiannually; see the section below.

## Diamond semiannual payouts

- Plan 7 (Diamond) uses `payout_cadence: "semiannual"`, `settlement_interval_days: 90`, `first_settlement_day: 90`, and `settlement_count: 2`.
- It pays accrued interest at day 90 and again at day 180; principal returns at maturity on day 180.
- `run_daily_accrual` treats `semiannual` as a 90-day interval cycle. Do not set Diamond back to `at_maturity`.

## Early exit

- `POST /api:ledger-api/investments/{investment_id}/early-exit` is a **partial** exit. It does not close the position.
- `amount` is in minor units. It must be at least 10 USDT and at most 30% of `metadata.original_principal`. Omit it to take the maximum allowed.
- Partial exits open on day 7 and close 7 days before maturity. Positions that already used their one partial exit are rejected.
- The penalty is fixed at 500 bps = 5% and comes from Xano `payments/resolve_fee` with fee key `early_exit`, applied only to the exited amount. Fee caps are zero; `fee_settings` must hold the early-exit row at 500 bps.
- Wallet withdrawals use the same rule: `withdrawal/request` sets `is_early` when `now < user.lock_until`, resolves `early_exit`, and stores `fee_amount`/`net_amount` in the transaction metadata. The fee base is locked principal only; balance above active principal is treated as unwithdrawn interest.
- `fn_approval_decision` settlement debits the member principal for the full requested amount, credits `platform:cash` for the net payout, credits `platform:early_exit_fee:<ledger_id>` for the fee, and increments `account.fee_retained`.
- `payments/auto_credit_deposit` and the admin deposit approval set `user.lock_until = now + 30 days` (or `lock_period_days`).
- Unpaid accrued interest on the exited slice is paid with the exit. The rest of the unpaid interest stays attached to the remaining principal.
- Ledger entries debit `platform:cash:{ledger_id}` for the exit amount, credit the member principal wallet for the net payout, credit `platform:early_exit_fee:{ledger_id}` for the penalty, and debit `platform:interest_expense:{currency}` for any accrued interest paid.
- A partial exit reduces `principal`, sets `metadata.partial_exit_taken`, and leaves the same rate and original maturity date.
- Requests use the deterministic key `partial_exit:{investment_id}`; a completed replay returns `already_processed` with the original result.
- Plan metadata `early_exit_allowed` gates the endpoint and the member UI. All active plans are enabled. It controls availability only; it does not set the rate.
- Member UI lives in `components/early-exit-card.tsx`, rendered on each active investment row.

### Enforced early exit rate

- `EARLY_EXIT_FEE_BPS = 500` and `EARLY_EXIT_FEE_PCT = 5` live in `lib/fee-schedule.ts`.
- `/api/fee-policy` overrides any Xano response to 500/5, clears fee caps, and logs a warning when Xano returns a different rate. `getFeePolicy` and `buildFeeSchedule` apply the same normalization.
- `/admin/fee-settings` locks the early-exit rate at 5%, keeps it enabled, clears fee caps, and offers `Fix to 5%` for legacy rows. `saveFeeSetting` forces the same values before writing to Xano.
- `ledger-core.js` hard-locks `EARLY_WITHDRAWAL_FEE_RATE = 0.05`; the `EARLY_WITHDRAWAL_FEE_RATE` environment variable is ignored. `test-ledger-flow.js` asserts the 5% rate and the 500 bps constant.
- Xano `payments/resolve_fee` must resolve `early_exit` from `fee_settings` at 500 bps. Remove `early_exit_penalty_bps` and `early_exit_fee_bps` from `plans.metadata` (legacy 300 bps values); the frontend strips and no longer reads those keys.

## Ledger request budget

- Xano rate-limits one IP after roughly ten requests per minute. `lib/xano-auth.ts` keeps a rolling five-request/60s window in `localStorage`, serializes requests with a 2s gap, caches GETs for 5 minutes, and persists a 70s cooldown after a 429.
- Never add fallback chains that call several Xano endpoints after a 429. `getPlans` uses the `/api/plans` BFF once and throws so SWR can retry; plan widgets share `antiThrottleSwrConfig`, which does not add a short 429 retry.
- The dashboard loads profile, accounts, then transactions, and skips later calls while throttled. Activity feed and referral credits are delayed so they do not compete with the first paint.
- Do not mount the investment tracking widget while the dashboard is rate-limited; it would spend another request inside the same window.

## Crypto checkout (CryptAPI) and hot-wallet payouts

- CryptAPI (cryptapi.io) handles deposits and forwards directly to the per-network vault. No API key.
- Create: `GET /{ticker}/create/?address=<vault>&callback=<url>&pending=1&confirmations=N&post=1`.
- Tickers: `bep20/usdt` (BSC), `trc20/usdt` (Tron).
- `POST /api/crypto/create-payment` creates an order and calls CryptAPI with `vaultAddressFor(cfg, network)`.
- Callback: `/api/crypto/webhook?order_id=...&secret=<HMAC(order_id)>`; key is `CRYPTAPI_WEBHOOK_SECRET`.
- Verify the `x-ca-signature` RSA-SHA256 header over the raw POST body and the per-order secret. Respond `*ok*`.
- `CRYPTAPI_CALLBACK_URL` must be a public HTTPS URL on a domain verified at cryptapi.io.
- Crypto Chief requests use HMAC-SHA256 v1: `Merchant`, `X-CC-Timestamp`, `X-CC-Nonce`, `X-CC-Signature: v1=...`.
- Payout: `POST /v1/payout/execute` body `{order_id, amount, network, coin, to_address}`; networks `BSC_MAINNET`, `TRON_MAINNET`, `ETH_MAINNET`, `POLYGON_MAINNET`; coin follows the withdrawal asset (`USDT`/`USDC`).
- Balance: `POST /v1/blockchain/wallet/balance` body `{chain, addresses:[vault], contracts:[usdt]}`; read `human_value`.
- Crypto Chief holds the internal hot wallet; CryptAPI deposits land directly in the per-network vault.
- `crypto-orders.js` uses Xano when a Xano origin (`XANO_BASE_URL`, `XANO_LEDGER_URL`, or `XANO_ADMIN_URL`) and a usable token/login are set. Outside production it warns and uses an in-memory store; in production it throws unless `ALLOW_IN_MEMORY_ORDER_STORE=true`. It normalizes quoted/`Bearer ` values and tries `XANO_SERVICE_TOKEN`, `XANO_ADMIN_TOKEN`, then `XANO_CRON_TOKEN`; on 401 it logs in with `XANO_SERVICE_EMAIL`/`XANO_ADMIN_EMAIL`/`XANO_CRON_EMAIL` plus the matching password and retries.
- Xano order endpoints (Ledger group, user auth): `POST /api:ledger-api/crypto-orders`, `GET /api:ledger-api/crypto-orders/{order_id}`, `POST /api:ledger-api/crypto-orders/{order_id}/status`.
- `XANO_SERVICE_TOKEN` must be a Xano **user login token** from `POST /api:r2YmAApr/auth/login` (or another token carrying a user ID). The Metadata API JWT (`XANO_MCP_TOKEN`, `aud: xano:meta`) and workspace/dev API tokens are rejected by the Ledger API with 401. Login tokens expire; setting `XANO_SERVICE_EMAIL`/`XANO_SERVICE_PASSWORD` lets the order store refresh automatically.
- Active service admin: `service.agent.<timestamp>@madallion.fund` (user 62, role admin). `XANO_SERVICE_TOKEN` and `XANO_ADMIN_TOKEN` are its login token; `XANO_SERVICE_EMAIL`/`XANO_SERVICE_PASSWORD` and `XANO_ADMIN_EMAIL`/`XANO_ADMIN_PASSWORD` let the order store refresh. Rotate by logging in again and replacing the tokens.
- Legacy service account: `service.openhands@madallion.fund` (user 61) is retained for audit/history but demoted to `member`; its password was rotated to an unknown value, its reset token is empty, and its old token is invalid. Do not delete it because `ledger` and `event_log` rows reference `user_id` 61. Local `.env` and Vercel production/preview use user 62 only.
- The local `.env` was reconstructed from the prior workspace. It also carries `XANO_MCP_TOKEN`, Crypto Chief, and CryptAPI settings; it is gitignored and must never be committed. The previous `service.openhands` login token is stale; user 61 remains for audit.
- Vercel project `madallion-fund` production/preview env now uses user 62 for `XANO_SERVICE_*` and `XANO_ADMIN_*`; `EARLY_WITHDRAWAL_FEE_RATE=0.05` is set for consistency (the ledger hard-locks 5%). The local `.env` stores `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`, and `VERCEL_PROJECT_NAME`; these are gitignored. Rotate the recovered Vercel token after use.
- Production deployment `dpl_H73HJPnE9wJWpuNwL9S7cKyKq52n` (commit `56f91b3`) is READY. `/api/fee-policy` returns 500 bps and `create-payment` no longer returns Xano 401. CryptAPI domain verification remains pending, so the static deposit fallback is active. Xano's 10 requests/20s limit can still return 429 under bursts.
- `test-ledger-flow.js` verifies the Crypto Chief signing vector and the CryptAPI RSA callback path offline.

### Static deposit fallback while the callback domain is unverified

- CryptAPI returns `400 Please verify your domain` for new addresses until the callback host is verified at https://cryptapi.io/verify_domain.
- `POST /api/crypto/create-payment` catches that error and falls back to the active `payment_endpoints` row for USDT on the requested network.
- The fallback response sets `provider: "static"`; the member sends USDT to the configured address and submits the transaction hash in the checkout.
- `POST /api/crypto/verify` forwards the hash to `payments/verify-deposit` with the member's Xano session cookie, then marks the `crypto_orders` row paid with the service token.
- Active static endpoints: USDT BEP20 `0x09417bc372cF3F77c901393F2840bDb50C9CA7e2` (min 10 USDT), USDT TRC20 `TZ7uikcN7EXv4DPCGSUqBwienWGdmtu1tH` (min 25 USDT).
- When the callback domain is verified, the dynamic CryptAPI address flow resumes automatically; the static path only triggers on the domain-verification error.

### Checkout UX and rail labels

- `components/crypto-checkout.tsx` uses automated CryptAPI for USDT on TRC20/ERC20/BEP20/Polygon and USDC on BEP20/Polygon. Other asset/network pairs use `components/deposit-network-panel.tsx` via `deposit/address`.
- The checkout shows a 30-minute quote countdown (`expires_at`), an estimated confirmation window, a copy-amount button, and a bold wrong-network warning above the QR.
- `POST /api/crypto/create-payment` returns `expires_at` and `confirmations`; the quote expiry is also stored in the order `metadata`.
- Withdrawal rail minimums are shared in `lib/program-limits.ts` as `WITHDRAWAL_RAIL_MINIMUMS` (Polygon 5, BEP20 10, TRC20 25). The FAQ uses the same constants.

### Crypto route auth and static deposit review (2026-12-14)

- `POST /api/crypto/create-payment`, `GET /api/crypto/status`, and `POST /api/crypto/verify` require `madallion_xano_session`; they resolve the user through `/api:r2YmAApr/auth/me` and reject orders owned by another member.
- `create-payment` ignores a client-supplied `userId` for members. Admins may still target another user explicitly.
- Static deposit claims are **not auto-credited**. `verify` marks the order `ledger_status: "pending_review"`, records the tx hash, and posts a `deposit.static_claim_review` event through `admin/alerts` for operator review.
- CryptAPI orders keep the existing auto-verification path.
- Session cookies are `secure` only on HTTPS and use path `/api`; the legacy `/api/xano` path is deleted on login/logout.
- Xano proxy writes invalidate only the caller's cached reads; admin plan/fee writes also clear public reads. Never restore the global `readCache.clear()`.

### Xano wallet credit for confirmed deposits

- A confirmed CryptAPI or NOWPayments deposit credits the member wallet through the existing admin functions:
  `POST /api:yYNRHo4K/fn_admin_record_deposit` then `POST /api:yYNRHo4K/fn_approval_decision` (`p_kind: "deposit"`, `p_decision: "approve"`).
- `fn_admin_record_deposit` accepts optional `p_currency` (default `NGN`; crypto uses `USD`, with the original `USDT`/`USDC` asset in the note) and caps USD/stablecoin deposits at 100,000. Ledger accounts are USD-denominated, so posting a USDC transaction currency directly would fail `ledger/record_transaction`.
- `creditConfirmedDeposit` fails closed when the existing-deposit lookup fails, reuses an existing deposit on a duplicate-reference 409 or a unique-constraint response, and calls `onRecorded(deposit_id)` so webhooks persist the id before approval. Retries pass that id back instead of recording again. The `deposits.partner_reference` unique index is the cross-request race guard; after a duplicate it checks pending, approved, rejected, and settled statuses.
- `fn_approval_decision` treats `posted` and `completed` idempotency rows as already done, and returns already-approved/already-settled for terminal deposits/withdrawals. A `202 status: processing` response is retryable: `creditConfirmedDeposit` and the CryptAPI webhook throw before marking the order paid.
- Required: `XANO_ADMIN_URL` plus `XANO_ADMIN_TOKEN` (or `XANO_ADMIN_EMAIL`/`XANO_ADMIN_PASSWORD` + `XANO_AUTH_URL`).
- `CRYPTAPI_DEPOSIT_CHANNEL` selects the channel code; default `other`.
- Orders expose `ledger_status`: `credited`, `pending_second_approval`, or `pending_configuration`.
- If Xano admin is not configured, the webhook marks the order paid with `ledger_status: "pending_configuration"` instead of silently claiming a credit. A later webhook retry credits it once Xano is configured.
- `getAdminToken` ignores expired JWT values in `XANO_ADMIN_TOKEN`/`XANO_CRON_TOKEN` and falls back to the configured admin login.
- Verified with four test credits to user 58 (`user:58:principal`, ledger 33): 1.00 + 0.50 + 0.25 + 0.10 USD, final balance `185`, `lock_until` 2027-01-11. The composite `account` index was required so `platform:cash` can exist in each ledger.

## CryptAPI deposit split and Crypto Chief wallets (2026-12-12)

- Cold (Trust Wallet): BSC `0x09417bc372cF3F77c901393F2840bDb50C9CA7e2`, TRON `TZ7uikcN7EXv4DPCGSUqBwienWGdmtu1tH`.
- Hot (Crypto Chief internal): BSC `0x722EC4a5a1eF1526d8316d33DEeA66eD6170379c` ("Hotwallet payout"), TRON `THLcEjxuAcCnXQ4gfkcn2yynQJew6GokXn` ("Hot wallet TRON", generated with `POST /v1/wallets/generate`).
- `CRYPTAPI_COLD_WALLET_BSC` / `CRYPTAPI_COLD_WALLET_TRON` hold the cold addresses. `CC_VAULT_ADDRESS_BSC` / `CC_VAULT_ADDRESS_TRON` hold the internal hot masters.
- CryptAPI address string is `0.8@cold|0.2@hot` (`CRYPTAPI_COLD_SPLIT=0.8`, `CRYPTAPI_HOT_SPLIT=0.2`). It falls back to 100% hot if the cold address is missing or equal to hot.
- Crypto Chief wallet discovery: `POST /v1/wallets/list` with an empty JSON body. Generation: `POST /v1/wallets/generate` with `{wallet_type, chain_family, label}`.

## Public stats and sample activity (2026-12-13)

- `/api/stats` reads `fn_admin_dashboard`, `ledger/admin/dashboard`, and `fn_admin_plan_accruals`; `getXanoServiceToken()` prefers `XANO_SERVICE_TOKEN`, then `XANO_CRON_TOKEN`/`XANO_ADMIN_TOKEN`, then `XANO_SERVICE_EMAIL`/`XANO_SERVICE_PASSWORD`. When active principal is null or zero, it serves the labelled seeded launch baseline instead of publishing zero AUM; live figures replace it once investments exist.
- When live figures are unavailable, `seededPublicStats()` serves a launch baseline. The UI labels it `Launch baseline` and says live ledger totals replace it; do not call seeded figures ledger-reported.
- `ActivityTicker` fills with sample rows only when the live feed is empty. Sample rows carry no UI label; live rows show a `Live` badge. Live and sample rows are never mixed.
- `ActivityTicker variant="header"` is activity only (deposits, withdrawals, payouts) and scrolls horizontally. TVL, AUM, users, and plan totals stay in the separate `PublicStats` component, not the header.

## Static deposit claim risk (2026-12-13)

- A shared `payment_endpoints` address cannot identify the sender. `/api/crypto/verify` now sends `order_id`, `expected_amount`, `network`, and `asset` with the member-supplied hash; Xano checks order ownership, network, and amount before credit. Static claims still queue for admin review in the app route.
- Until the CryptAPI callback domain is verified, require admin review for static deposits or match the tx amount/recipient to a pending order before crediting. The long-term fix is a unique address per order.
- The public proof page shows user 58's test deposits as live proof cards. Mark or remove test deposits before launch.

## Ledger cleanup (2026-12-13)

- Investment #1 (user 1, plan 8) was orphaned test data: user 1 does not exist and plan 8 is not in the live catalogue. Its void transaction 18 was deleted on 2026-12-14, then the cancelled investment was removed and plan 8 (High-Yield 30-Day Tier) was hard-deleted.
- Transaction 18 (`INT-1-2026-12-10`, 1,250 cents) had already been reversed with transaction 27 before deletion. Ledger 22 nets to zero.
- The admin dashboard no longer reports a capital reserve deficit. The remaining warning is a zero surplus buffer (assets = liabilities), not a deficit.
- Ledger 33 (user 58) is fully backed: 185 cents of `platform:cash` against 185 cents of principal.

## Telegram social proof

- `TELEGRAM_BOT_TOKEN` plus `TELEGRAM_PUBLIC_CHANNEL_ID` (fallbacks `TELEGRAM_CHANNEL_ID` and `TELEGRAM_CHAT_ID`) power public channel posts. `TELEGRAM_ADMIN_CHAT_ID` is reserved for private ops.
- `lib/telegram-broadcast.ts` masks holder names and references, adds explorer links, and builds inline buttons: Verify Proof (`/proof?withdrawal_id=...`) and Start Earning (`/plans`).
- `POST /api/telegram/broadcast` accepts `x-telegram-broadcast-secret: $TELEGRAM_BROADCAST_SECRET` or an admin session.
- A successful Crypto Chief payout posts the withdrawal automatically from `/api/admin/withdrawals/pay`. A non-crypto withdrawal approved in the admin queue also posts after the approval settles. Telegram failures are logged and never fail the payout.
- Deposit posts are on by default for CryptAPI, NOWPayments, admin on-chain verification, and approved manual/OTC deposits. Set `TELEGRAM_POST_DEPOSITS=false` to disable them.
- `/api/admin/certificates/broadcast` powers the admin buttons on `/admin/certificates` and `/admin/withdrawals`.
- `SettledWithdrawalPrompt` opens the withdrawal certificate after a payout settles. Wallet activation opens `InvestmentShareDialog` immediately after a successful investment. Withdrawal share popups require a verified certificate; pending withdrawals do not prompt.

## Member deposit and proof UI

- Deposit mode in `components/member-workspace-page.tsx` renders only `CryptoCheckout`; it owns asset/network selection, amount presets, order creation, and a single tx-hash verification box.
- `/proof` supports `?withdrawal_id=`, `?id=`, and `?ref=` lookups. `PaymentProofGallery` links `tx_hash`/`network` through `explorerTxUrl`.
- `PlanSubscribe` reads `plan.early_exit_allowed` and the live fee policy; the FAQ uses the same 500 bps / 5% early-exit copy. The live policy is normalized to the fixed 500 bps.

## Tier caps, liquidity marketing, and cadence

- `tierCapBoundary` returns the exact cap, the closest next plan (a fitting tier, or the smallest top-up/overflow gap), `nextPlanAmount`, and `leftover`. `PlanSubscribe` and `InvestmentTopUpCard` show "Deposit/Top up cap" and "Open next tier with [amount]" buttons; they never silently truncate.
- `TierMigrationNotice` auto-queues a migration when a position crosses its cap and the next tier can hold it. If the next tier minimum is higher, it shows the top-up gap; if no tier fits, it links to `/plans`.
- Public plan cards and the calculator advertise the 30% partial early exit (after day 7, before the final 7 days, live penalty) and the free first Polygon withdrawal. `early_exit_allowed` defaults to true when the catalogue omits it.
- `PlanSubscribe` only shows "Early exit: not available" when the plan explicitly sets `early_exit_allowed: false`. The FAQ early-exit penalty is read from the live fee policy via `useFeeSchedule`; do not hardcode a different rate in UI copy. The enforced 500 bps constants live in `lib/fee-schedule.ts`.
- The member UI no longer blocks a second active position in the same tier. The Xano `POST /api:ledger-api/investments` function still enforces one active position per plan; remove that precondition in Xano to allow staggered maturities.
- `planPayoutMode` follows the stored Xano cadence for every plan; do not add a name-based override.
- `settlementIntervalDays` no longer shifts weekly to 14 days for long terms and no longer caps weekly/biweekly at 25% of term length. `cadenceLabel` reflects an explicit non-standard interval (e.g. "Every 10 days").
- `firstSettlementDay` honors an explicit `first_settlement_day` (bounded by the term) instead of clamping it to the interval. `settlementDayShortLabel` gives the calculator a compact monthly label.
- Monthly plans use `settlementDayLabel`, which says "30th/31st ... or the last day when the month is shorter." Xano must apply the same clamp in the monthly settlement scheduler; the frontend only describes it.

## Plan catalogue and standard preset (2026-12-13)

- Plan 1 (**Trial**) has been deleted. The one legacy Trial investment was migrated to Starter with its original principal and daily rate, so no investment references plan 1.
- Starter is the entry tier: 50–150 USDT, 30 days, 42 bps/day, 12.6% total, daily accrual, payout at maturity.
- `POST /api:ledger-api/investments` enforces `plan.metadata.min_deposit_cents` (or `min_amount × 100`) and the max band before debiting the wallet. A sub-minimum deposit stays in Available and returns `ERROR_CODE_INPUT_ERROR`.
- Republishing `investments` through `updateAPI` rewrites object literals into fenced blocks. Keep the certificate `start_date` in a numeric `$start_at` variable (`now|add_secs_to_timestamp:0`); a literal `"now"|add_secs_to_timestamp:0` inside the fenced certificate object returns `500 A non-numeric value encountered` after the investment is already created.
- `lib/plan-template.ts` holds the standard six tiers. `/admin/plans` → **Apply 6-tier preset** upserts them by name.
- `findPlansForAmount` sorts matching tiers by highest minimum first, so shared boundaries resolve upward: 500 → Silver, 5,000 → Diamond. `PlanSubscribe` also offers a one-click switch to the higher tier at an exact boundary.
- `PlanComparisonTable` renders the side-by-side matrix on both `/` and `/plans`. Platinum and Diamond have separate palettes in `lib/plan-theme.ts`.
- Amounts above a plan cap suggest the immediate higher tier that accepts the full amount (`nextPlanForAmount`), rather than splitting into the current cap plus a remainder. The split path remains only when no single higher tier can hold the whole amount.
- Plan cards and the calculator show the referral bounty when it is above zero. Total-return labels use `formatPercent` in `lib/format.ts`, so Bronze renders `20.25%`, not `20.3%`.
- Member dashboard balances and portfolio summary metrics use `AnimatedNumber` for a short count-up on load and update; reduced-motion users get the final value immediately.

## Maturity preference and portfolio APY

- New positions default to payout at maturity (`rollover_enabled: false`). `PlanSubscribe` and `MemberMaturityPreview` show an explicit two-button choice: "Payout at maturity" vs "Auto-rollover +bonus". Auto-rollover, growth, and reinvestment mode are opt-in.
- `PlanSubscribe` only sends `rollover_mode`, `growth`, and `rollover_terms` when the member chooses auto-rollover; payout positions send `rollover_enabled: false` alone.
- `rememberPendingPlan` stores the explicit rollover choice on the pending plan, and `MemberMaturityPreview` initializes its two-button choice from it. The pending-plan principal clamp preserves the choice.
- `PortfolioSummary` treats `rollover_mode === 'growth'` (unless `rollover_enabled` is explicitly false) as compounding when it annualizes APY. Legacy `auto_compound_enabled`/`auto_compound` remains a fallback for older rows.

## Member checkout, admin exports, and cron health (2026-12-14)

- `CryptoCheckout` defaults to BEP20 for USDT and USDC, not TRC20. Deposits below a selected rail's floor auto-route to BEP20 (10–24 USDT) or Polygon (5–9 USDT); TRC20 stays available from 25 USDT.
- `/api/crypto/verify` now sends `order_id`, `expected_amount`, `network`, and `asset` to `payments/verify-deposit`. Xano checks the order owner, network, and amount, and uses the order amount for an exact on-chain match.
- Xano `withdrawal/request` charges the 5% early-exit fee on locked principal only. It sums active investment principal and treats `user:<id>:principal` balance above that as unwithdrawn interest.
- `/dashboard/investments` renders `SettlementCalendar` for monthly and at-maturity plans and `TierLadderCard` on each active position. The ladder uses `nextRateTier` and `tierCapBoundary` from `lib/plan-tiers.ts`.
- `/affiliate` and `InviteEarnPopup` state that Tier 1 is a 0-bounty entry tier; commissions start on Starter at 50 USDT+.
- Admin CSV buttons use `components/csv-download-button.tsx`, `downloadCsv`, and `recordsToCsv` from `lib/csv.ts`.
- Cron routes write `cron.<job>` records through `admin/alerts` into `payment_events`. `/api/admin/cron-health` reads the latest heartbeat for `accrual-run`, `payment-ops`, and `maturity-notices`; `CronHealthPanel` shows status, processed count, duration, and message on `/admin/accruals` and `/admin/payment-controls`.

## Fast session and bootstrap checks (2026-12-14)

- `GET /api/session` validates the HttpOnly Xano session server-side and returns `{ authenticated, admin, role, user }`. Use `getSiteSession()` from `lib/site-session.ts` for member auth checks instead of calling `xanoMe()` through the client rate limiter.
- `GET /api/admin/session` is the admin gate used by `AdminShell`. It fails fast and `AdminShell` shows a retry panel after a timeout instead of waiting indefinitely.
- `GET /api/member/bootstrap` returns the session profile, ledger accounts, recent transactions, and member investments in one browser request. It keeps a 10s per-token server snapshot; add `?fresh=1` to bypass it after a deposit or activation. `/dashboard` and every member workspace tab use it instead of sequential Xano calls.
- Client Xano smoothing is now two concurrent requests, a 750 ms gap, an eight-request/60s window, and a 45s 429 cooldown. Keep an eye on Xano 429s before raising these limits further.


## Wallet deposit handoff and pending activity (2026-12-14)

- `PlanSubscribe` sends members to `/dashboard/wallet?mode=deposit&plan=<id>&amount=<principal>` and stores the pending plan name in `madallion_pending_plan`.
- `MemberWorkspacePage` resolves the plan name from the live catalogue, then from the pending plan, so the deposit banner never shows a raw plan id when either source is available.
- `CryptoCheckout` accepts `initialAmount`; the wallet passes the URL principal so the deposit form is prefilled. Deposits default to BEP20, and amounts below the selected rail's floor auto-route to BEP20 (10–24 USDT) or Polygon (5–9 USDT).
- The wallet keeps `depositNetwork` separate from the saved payout destination, so a saved TRC20 payout wallet no longer forces the deposit checkout back to Tron.
- `CryptoCheckout.onVerified` fires once after a confirmed credit. The wallet refreshes through `/api/member/bootstrap?fresh=1` and renders a one-click `Activate <plan> now` action inside the paid checkout state. The same action appears outside the checkout for a background order that settles while the member is on the wallet page.
- Active CryptAPI orders are stored per member in `lib/pending-wallet-activity.ts` (`madallion_pending_deposit_orders`). Static claims are stored as `pending_review`. The wallet polls `/api/crypto/status` every 15s and shows deposits plus pending withdrawals in the "Pending activity" strip.
- `verifyCryptoOrder(orderId, txHash, { expectedAmount, network, asset })` sends the order context to `/api/crypto/verify`. The route still prefers the stored order values and uses client values only as fallbacks.
- Member-facing number and date formatting uses `en-US` throughout. `toMoney` in `lib/xano-client.ts` is fixed to `en-US`; do not reintroduce `en-NG` in member or admin surfaces.


## CryptAPI ticker matrix (2026-12-14)

- Automated deposit tickers: `USDT` on `trc20/usdt`, `erc20/usdt`, `bep20/usdt`, `polygon/usdt`; `USDC` on `bep20/usdc`, `polygon/usdc`.
- `cryptapiTickerFor(cfg, network, asset)` resolves `tickerByAssetNetwork` first and only falls back to `tickerByNetwork` for USDT. The client mirror is `CRYPTAPI_TICKERS` in `lib/stablecoins.ts`.
- Env overrides: `CRYPTAPI_TICKER_ERC20`, `CRYPTAPI_TICKER_POLYGON`, `CRYPTAPI_TICKER_BSC_USDC`, `CRYPTAPI_TICKER_POLYGON_USDC`; legacy `CRYPTAPI_TICKER_BSC`/`CRYPTAPI_TICKER_TRON` still apply to USDT.
- New networks need payout addresses before automated checkout works: `CRYPTAPI_COLD_WALLET_ERC20`, `CRYPTAPI_HOT_WALLET_ERC20`, `CRYPTAPI_COLD_WALLET_POLYGON`, `CRYPTAPI_HOT_WALLET_POLYGON` (or `CC_VAULT_ADDRESS_ERC20`/`CC_VAULT_ADDRESS_POLYGON` for the hot leg). If an address is missing, `create-payment` falls back to the active static endpoint for that asset/network when one exists.
- `POST /api/crypto/create-payment` accepts `{ asset, network, amount }`, validates the asset/network, and stores the asset on the order. `CryptoCheckout` defaults USDC to BEP20 and USDT to TRC20, and only uses automated checkout for ticker-backed pairs.


## Polygon and USDC payout rails (2026-12-14)

- `cryptoChief.networkByNetwork` maps `ERC20` to `ETH_MAINNET` and `POLYGON` to `POLYGON_MAINNET`; override with `CRYPTO_CHIEF_NETWORK_ERC20` / `CRYPTO_CHIEF_NETWORK_POLYGON`.
- `tokenContractFor(cfg, network, asset)` selects USDT/USDC contracts per chain. Override with `CRYPTO_CHIEF_USDT_CONTRACT_*` / `CRYPTO_CHIEF_USDC_CONTRACT_*`.
- `vaultAddressFor` and the CryptAPI hot/cold wallet lookup may reuse the generic EVM address only for `BSC`/`ERC20`. `TRON` and `POLYGON` must have their own wallet; a missing address returns `null` instead of silently using a BSC address.
- `/api/admin/withdrawals/pay` and `xano-withdraw-handler.js` read the withdrawal asset, resolve the matching contract, check the correct vault balance, and send `coin: USDT|USDC` with the chain network.
- `/api/admin/treasury/rail-health` reports BEP20/TRC20/ERC20/Polygon USDT and USDC rails. The admin liabilities table keys rows by `network + asset`.
- Crypto Chief must have payout liquidity on the target chain/asset. If the API returns `NO_AVAILABLE_WALLETS`, top up/enable that rail before retrying the payout; the route will not fall back to a different chain.


## Brand assets and NOWPayments (2026-12-17)

- Brand SVGs: `public/icon.svg`, `public/images/madallion-seal.svg`, and `public/images/madallion-custody-flow.svg`. Coin/network icons live in `public/icons/` (`usdt`, `usdc`, `bep20`, `polygon`, `trc20`, `btc`, `eth`, `sol`, `ton`).
- Raster art: `public/images/madallion-hero-backdrop.jpg` (1600×900), `public/images/madallion-vault-custody.jpg` (1600×900), and `public/images/madallion-og-share.jpg` (1200×675).
- Reference public assets from the root URL (`/images/...`, `/icons/...`), never `/public/...`. Keep `referrerPolicy="no-referrer"` on every `<img>`.
- `app/layout.tsx` points `icons.icon`, `icons.apple`, `openGraph.images`, and `twitter.images` at those files.
- Home hero uses the backdrop as a low-opacity texture. The `#safety` section renders the vault raster with an `onError` fallback, then the custody-flow SVG.
- Shareable certificates inline the `madallion-seal.svg` geometry in the header and keep the verified badge on the right.
- NOWPayments is the second checkout provider: `POST /api/crypto/create-payment` accepts `nowpayments` pairs outside the CryptAPI network allow-list, and `POST /api/crypto/nowpayments-webhook` verifies the `x-nowpayments-sig` HMAC-SHA512 signature over sorted JSON. Only `finished` credits; `waiting`, `confirming`, `confirmed`, `sending`, and `partially_paid` are non-final. Configure with `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`, and `NOWPAYMENTS_CALLBACK_URL`; see `.env.example`.


## Anti-bot, proxy, and SEO (2026-12-17)

- Next.js 16 uses `proxy.ts` (the renamed middleware convention) for security headers, bot blocking, and per-IP sliding-window rate limits. It applies `X-Robots-Tag: noindex` to private paths and rate-limits `/api/crypto/create-payment`, `/api/crypto/verify`, `/api/crypto/status`, `/api/security/verify-human`, `/api/plans`, `/api/stats`, and `/api/fee-policy`.
- Payment webhooks, cron routes, admin alerts, and Telegram broadcasts bypass bot blocking and rate limits so provider callbacks keep working.
- `lib/anti-bot.ts` holds shared bot patterns, rate-limit helpers, and honeypot/dwell/Turnstile checks. `components/human-check-fields.tsx` renders the hidden honeypot and optional Turnstile widget on login, registration, and password reset.
- Turnstile is optional: set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Honeypot and dwell-time checks run without it.
- `lib/site-url.ts` resolves canonical URLs from `APP_URL`, `NEXT_PUBLIC_APP_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, then `NEXT_PUBLIC_SITE_URL`. `app/robots.ts`, `app/sitemap.ts`, and `app/manifest.ts` are the SEO metadata routes. Root JSON-LD is injected in `app/layout.tsx`.


## Ledger idempotency and principal custody (2026-12-22)

- `withdrawal/request` accepts `idempotency_key` and stores `withdrawal_request:<user_id>:<key>` in `idempotency_key`. Completed replays return the original response with `idempotent: true`; a concurrent request returns HTTP 202 with `status: "processing"`. The member UI reuses one key until the request succeeds and resets it when amount, mode, or payout destination changes.
- `fn_approval_decision` short-circuits completed deposit/withdrawal approvals and reconciles a still-pending deposit/withdrawal status so a ledger post is never repeated. The withdrawal approval patches the original pending transaction to `posted`.
- `ledger/record_transaction` reopens stale `processing` or `failed` idempotency rows, so a retry after a crash can complete the same key instead of posting a second transaction.
- `POST /api:ledger-api/investments` now debits the member wallet and credits `platform:cash` for the principal. It requires `wallet.balance >= principal`, accepts `idempotency_key`, and stores `investment_create:<user_id>:<key>` plus `investment_debit:<user_id>:<key>`. The idempotency check runs before the one-active-position rule, so a replay returns the original investment even after the position exists. Insufficient balances fail before any ledger entry.
- `platform:cash` is the canonical per-ledger cash account. Maturity and partial-exit functions use the same name and filter by `ledger_id`; do not add a ledger suffix.
- `POST /api:ledger-api/investments/{id}/topup` moves wallet-funded top-ups through `ledger/record_transaction` and uses `investment_topup:<investment_id>:<key>` / `investment_topup_debit:<investment_id>:<key>`.
- Investment creation completes the idempotency key before the referral payout. A referral failure must not force a retry that debits the wallet again. If a stale `processing` create key already has its deterministic `INV-<user>-<hash>` debit transaction, the API returns `status: "needs_reconciliation"` instead of reopening the key.
- The wallet is liquid funds only. Locked principal sits in investments, so a wallet withdrawal does not charge the early-exit fee; `investments/{id}/early-exit` charges it when principal leaves a position.
- Existing positions created before the principal debit (for example investment `11`) are not retroactively funded. Review them before maturity; a maturity return for an unfunded position would create principal.
- `ledger/process_referral_payout` reads user metadata through `|get:"key"` because an empty metadata object raises on direct property access.
