# Cron Schedules — Local Testing Guide

The project uses **Vercel Schedules** (`@vercel/schedules` + `vercel.json → "schedules"`) instead of classic Vercel Cron Jobs.

| Schedule           | Cron (Africa/Lagos) | Function                    | Purpose                                       |
| ------------------ | ------------------- | --------------------------- | --------------------------------------------- |
| `accrual-run`      | `10 0 * * *`        | `api/cron/accrual-run`      | Daily interest accrual for `ACCRUAL_LEDGER_ID`|
| `maturity-notices` | `0 8 * * *`         | `api/cron/maturity-notices` | Notify members at 14/7/3/1/0 days to maturity |

Both routes are **private function targets**: they only accept requests signed by the Vercel scheduler
(`handleSchedule` verifies the trigger signature). They intentionally do **not** expose a public GET endpoint.

## Prerequisites

```bash
npm install          # or: pnpm install
```

Required environment variables (`.env.local` for local runs):

```bash
# Xano backend (required by both schedules — see lib/xano-server.ts)
ACCRUAL_LEDGER_ID=1          # optional, defaults to 1

# Optional but recommended: enables idempotency / dedupe (Vercel KV or Upstash REST)
KV_REST_API_URL=...          # or UPSTASH_REDIS_REST_URL
KV_REST_API_TOKEN=...        # or UPSTASH_REDIS_REST_TOKEN

MATURITY_NOTICE_MILESTONES=14,7,3,1,0   # optional override
MATURITY_NOTICE_WINDOW_DAYS=14          # optional override
```

Without KV credentials the routes still run — dedupe reports `unavailable` and falls back to
milestone-only behavior; logs will show `"dedupe":"unavailable"`.

## Run the dev server

```bash
npm run dev
```

## Invoke a schedule locally

Production invocations are signed by Vercel, so locally you have two options:

### Option A — Temporarily bypass signature verification (quickest smoke test)

Extract the handler body into a plain function, then add a temporary export guarded by an env var:

```ts
// LOCAL TESTING ONLY — revert before committing
const inner = async (metadata: { name: string; executionId: string; scheduledAt: Date }) => { /* ... */ }

export const POST = process.env.SKIP_SCHEDULE_AUTH === '1'
  ? async () => {
      await inner({ name: 'local', executionId: 'local', scheduledAt: new Date() })
      return Response.json({ ok: true })
    }
  : handleSchedule(inner)
```

Then:

```bash
SKIP_SCHEDULE_AUTH=1 npm run dev
curl -X POST http://localhost:3000/api/cron/accrual-run
curl -X POST http://localhost:3000/api/cron/maturity-notices
```

Check the dev-server terminal for a single JSON log line like:

```json
{"schedule":"accrual-run","execution_id":"...","scheduled_at":"...","ledger_id":1,"dedupe":"kv","result":{...}}
```

### Option B — Test the business logic directly (no HTTP)

The heavy lifting lives in plain functions (`runAccrual`, `sendNotices`). Temporarily export
`sendNotices` from the maturity route and call it from a script/REPL with your staging Xano token,
or replicate its steps one-by-one (fetch investments → filter milestones → POST notification) to
avoid touching real users.

## Verify idempotency (accrual-run)

With KV configured:

1. Trigger the route twice for the same scheduled slot (same `scheduledAt` UTC hour).
2. First run logs `"result"` normally; second run must log `"status":"skipped_duplicate"` and
   must **not** POST to `/accrual/run` on ledger-api.
3. If the first run throws, the claim is released, so a retry is allowed.

Without KV, dedupe is disabled — make sure `ledger-api`'s `/accrual/run` is itself day-idempotent.

Key format: `accrual-run:<ledgerId>:<YYYY-MM-DDTHH>` with a 24h TTL.

## Deployed verification

```bash
npx vercel deploy --prod   # schedules register from vercel.json
```

Then in the Vercel dashboard: **Project → Observability → Schedules** (or Functions → private
`accrual-run` / `maturity-notices`) to see executions, logs, and retries. You can also manually
trigger a run from the schedule detail page ("Run now").

## Notes

- `accrual-run` authenticates to Xano with `getXanoServiceToken()`. Set `XANO_CRON_TOKEN`, or `XANO_CRON_EMAIL` + `XANO_CRON_PASSWORD`, before running it locally.
- `maxDuration = 60` seconds per execution; maturity notices paginate up to 50 pages × 100 items.
- Failures throw so Vercel marks the execution as failed and applies its retry policy.
- Never commit the `SKIP_SCHEDULE_AUTH` bypass from Option A.
