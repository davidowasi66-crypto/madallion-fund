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

- Workspace `170283`, branch `v1`, Crypto Chief project `1933`.
- API group "Crypto Chief" id `442747`, canonical slug `5JVNGXFd`, base URL `https://x8ki-letl-twmt.n7.xano.io/api:5JVNGXFd`.
- Tables: `crypto_chief_settings` `921512` (singleton id 1), `crypto_chief_events` `921513`, `crypto_chief_wallets` `921514`.
- APIs: `POST /webhook` `4148994` (HMAC verified), `POST /wallet-sign` `4148998` (Ed25519-verified signing callback), `settings` `4148999` (admin auth `910697`), `POST /wallet-challenge` `4149005`, `POST /wallet-register` `4149006`.
- Workspace functions: `crypto_chief_status` `365833`, `crypto_chief_list_wallets` `365829`, `crypto_chief_wallet_info` `365832`, `crypto_chief_freeze_wallet` `365834`, `crypto_chief_create_static_evm` `365831`, `crypto_chief_create_static_tron` `365839`, `crypto_chief_request_external_challenge` `365835`, `crypto_chief_complete_external_registration` `365836`, `crypto_chief_register_external_evm` `365830`.
- External wallet registration: `POST /wallet-challenge` with `chain_family` and `address`; sign SHA-256 of the decoded `message_hex` with ECDSA (secp256k1, 33-byte compressed public key, 64-byte `r+s`, low-S); then `POST /wallet-register` with `challenge_id`, `public_key_hex`, `signature_hex`, `address`, `chain_family`.
- Never use `personal_sign` for the registration challenge; it adds an EIP-191 prefix. MetaMask `eth_sign` signs the raw digest when enabled in Advanced settings.
- Wallet roles: external master = user cold wallet; internal static = Crypto Chief deposit wallet with `callback_url` set to `/webhook`.
- Current state: external wallet registration was abandoned. `crypto_chief_wallets` is empty; `crypto_chief_settings.wallet_address` and `wallet_private_key` are empty. Frozen placeholder/test wallets remain in Crypto Chief but are disabled; Crypto Chief has no wallet-delete endpoint, so only support can remove them.
- Trust Wallet disables raw `eth_sign` and only supports `personal_sign`, which Crypto Chief rejects. A Trust Wallet external wallet needs a raw-signing tool or a different wallet.
- `crypto_chief_create_static_evm` reads `crypto_chief_settings.wallet_address`; `crypto_chief_create_static_tron` takes the TRON master address explicitly.
- `/wallet-sign` signs only when `crypto_chief_settings.wallet_private_key` is set. External cold wallets keep no key in Xano, so spending from them needs an external signer.
- The project is on testnets. Switch Crypto Chief to mainnet/production before real funds. Rotate the API key after setup.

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
