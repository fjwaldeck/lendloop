# LendLoop

A neighbourhood tool-lending board. Neighbours list what they own, ask to borrow what they need, and every open loan gets a signed reminder before it is due back.

Built for the Fluence International full-stack take-home: **Next.js App Router, Clerk, Convex, TypeScript throughout, n8n for lending reminders**, plus the deliverables the brief asked for: repo, exported workflow JSON, README, docker-compose, signed webhooks, idempotent write-backs and an error workflow.

## What runs

- **Board** (`/`): available tools, a request form per tool (3, 7 or 14 days), tools currently out on loan, and a form to list one of your own.
- **Dashboard** (`/dashboard`): requests to approve or decline, what you are lending, what you are borrowing and when it is due, your listed tools, the last reminder deliveries, and closed loans.
- **Dispatch** (`POST /api/n8n/dispatch`): finds `lent` loans due within 2 calendar days that have no reminder recorded, and posts one signed job per loan to n8n.
- **Write-back** (`POST /api/webhooks/n8n/writeback`): verifies the signature, claims the delivery id, records the result and marks the loan reminded exactly once.
- **Error write-back** (`POST /api/webhooks/n8n/error`): the n8n error workflow reports failed runs here.
- **Health** (`GET /api/health`): which store, which auth mode, and whether the webhook secret, dispatch token and n8n URL are configured.

Every page is a server component and every form posts to a server action, so the board works without client-side JavaScript and there is no client state to fall out of sync.

## Quick start

```bash
npm install
cp .env.example .env      # optional; the app also runs with no env at all
npm run dev               # http://localhost:3000
```

`npm run typecheck`, `npm test` and `npm run build` are the same three commands CI runs.

## The two local stand-ins

No Clerk account and no Convex deployment are needed to run, review or test this repo. Both integrations sit behind interfaces, and the stand-ins implement the same interfaces:

| concern | with keys | without keys |
| --- | --- | --- |
| identity | Clerk (`auth()` + `currentUser()`) | one fixed demo viewer, "Ada" (`lib/auth.ts`) |
| data | Convex over its HTTP API (`lib/data/convex-http.ts`) | in-memory store, seeded with demo tools and loans (`lib/data/memory.ts`) |

The pages and server actions call `getViewer()` and `getStore()` and never branch on which one is live. `/api/health` reports the current mode. The in-memory store is process-local and reseeds on restart: it is the demo and test path, not a durability claim.

### Switching to Convex

```bash
npx convex dev          # creates the deployment and generates convex/_generated
npx convex deploy       # or deploy the functions to production
```

Then set `NEXT_PUBLIC_CONVEX_URL` (for example `https://your-deployment.convex.cloud`) and restart. The free tier is enough.

The app calls Convex through its documented HTTP API (`/api/query`, `/api/mutation`) rather than the generated typed client, so a fresh clone typechecks and builds before `convex/_generated` exists. The function names in `convex/*.ts` are the ones the adapter uses (`tools:list`, `loans:create`, `deliveries:claim`, and so on). Because those files import `./_generated/server`, `convex/` is excluded from `tsc`; otherwise `npm run typecheck` would fail on a checkout that has not run the Convex CLI yet.

### Switching to Clerk

Create a free Clerk application and set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`, then restart. The root layout mounts `ClerkProvider` only when both are present, `/sign-in` renders Clerk's `<SignIn />`, and pages redirect there when there is no session. There is no `middleware.ts`: authorisation is enforced where the data is touched, in each page and in every server action, which keeps the demo path runnable and is the harder place to forget a check.

## Environment

| variable | needed for | notes |
| --- | --- | --- |
| `LENDLOOP_BASE_URL` | n8n callbacks | the app as n8n sees it |
| `LENDLOOP_WEBHOOK_SECRET` | both webhook directions | `openssl rand -hex 32` |
| `LENDLOOP_DISPATCH_TOKEN` | dispatch endpoint | bearer token your scheduler sends |
| `N8N_REMINDER_WEBHOOK_URL` | dispatch endpoint | inside compose: `http://n8n:5678/webhook/lendloop-reminder` |
| `NEXT_PUBLIC_CONVEX_URL` | Convex | unset means the in-memory store |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk | both or neither |
| `LENDLOOP_NOTIFY_EMAIL`, `LENDLOOP_FROM_EMAIL` | n8n only | the app never reads or stores these |

No secret is in the repo, and `.env.example` documents every value.

## The reminder pipeline

```
scheduler --POST /api/n8n/dispatch--> app
                                       | picks loans due in <= 2 days
                                       | signs each job
                                       v
                              n8n webhook --> verify --> send email
                                       |
                                       +--signed write-back--> POST /api/webhooks/n8n/writeback
                                                                 verify --> claim deliveryId
                                                                        --> mark loan reminded (once)
```

1. A scheduler (cron, Vercel Cron, a GitHub Action, or `curl`) calls the dispatch endpoint with `Authorization: Bearer $LENDLOOP_DISPATCH_TOKEN`.
2. The app builds one job per due loan and posts it to `N8N_REMINDER_WEBHOOK_URL` with an `x-lendloop-signature` header.
3. n8n verifies the signature, composes and sends the email, then posts a write-back with its own signature.
4. The app verifies, claims the `deliveryId`, and answers `applied`, `duplicate` or `conflict`.

```bash
curl -X POST http://localhost:3000/api/n8n/dispatch \
  -H "authorization: Bearer $LENDLOOP_DISPATCH_TOKEN"
```

Dispatch deliberately writes nothing: the write-back is the only writer, so a hand-off that fails cannot leave a loan marked as reminded.

### Webhook contract

```
x-lendloop-signature: t=<unix-seconds>,v1=<hex hmac-sha256>
HMAC-SHA256 key = LENDLOOP_WEBHOOK_SECRET
signed text     = "<t>.<raw request body>"
accepted window = +/- 300 seconds
```

Write-back body:

```json
{
  "kind": "reminder",
  "deliveryId": "rem_loan-1_2026-12-16",
  "loanId": "loan-1",
  "status": "sent",
  "channel": "email",
  "sentAt": "2026-12-18T09:04:58.000Z",
  "detail": null
}
```

| response | meaning |
| --- | --- |
| `200 {"outcome":"applied"}` | first write-back for this id; the loan is now marked reminded |
| `200 {"outcome":"duplicate"}` | same id, identical content; nothing changed |
| `409 {"outcome":"conflict"}` | same id, different content; nothing changed, investigate |
| `401` | bad or missing signature, or a timestamp outside the window |
| `400` | body is not valid JSON, does not validate, or is the wrong kind |
| `503` | the webhook secret is not configured |

### Idempotency rules

- `deliveryId` is deterministic per loan and due date: `rem_<loanId>_<YYYY-MM-DD>`. A scheduler retry reuses the same id, so the second attempt is a no-op rather than a second email.
- The store claims the id **before** anything is applied. `claimDelivery` inserts only when absent and returns the stored record either way; in Convex this is a serialisable mutation, so two concurrent deliveries cannot both win.
- A first `sent` reminder marks the loan reminded. A `failed` reminder is recorded but leaves the loan unmarked, so the next run tries again.
- A write-back whose fingerprint differs from the stored one is a `409` and changes nothing. Free-text `detail` is excluded from the fingerprint, so adding a provider message id is not a conflict.
- `markLoanReminderSent` is guarded on `lastReminderDeliveryId` inside the Convex mutation as well.

## Tests

```bash
npm test
```

Tests are TypeScript, compiled by `tsc -p tsconfig.test.json` into `.test-build/`, then run on Node's built-in test runner. `scripts/run-tests.mjs` passes the compiled files explicitly, so the run never depends on a Node version's directory discovery, and it fails with the reason if the test build emitted nothing. No test framework is installed on purpose: the dependency list stays at what the brief asked for.

- **Signature**: valid request, tampered body, wrong secret, stale timestamp, future timestamp, the exact edge of the 300 s window, seven malformed headers, and the constant-time comparison including empty values.
- **Idempotent write-back**: parsing and rejection of bad bodies, fingerprint stability, `applied` on a first delivery, `duplicate` on replay with the store unchanged, `conflict` for the same id with different content, failed sends not marking the loan, error write-backs never touching a loan, claim-once at the store level, and independence between loans.
- **Dispatch**: calendar-day arithmetic rather than elapsed milliseconds, the lead window and its configurability, filtering by status, already-reminded loans, stable delivery ids, ordering, and unparseable dates.

## CI

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests: Node 22, `npm install`, `npm run typecheck`, `npm test`, `npm run build`. No lockfile is committed because every version is pinned exactly in `package.json`; run `npm install` once locally if you would rather commit one.

## Docker

```bash
cp .env.example .env       # set LENDLOOP_WEBHOOK_SECRET and LENDLOOP_DISPATCH_TOKEN
docker compose up --build
```

That starts the app on :3000 and n8n on :5678, with `N8N_REMINDER_WEBHOOK_URL` pointed at the n8n service. The image is a multi-stage build on `node:22-alpine` using Next's standalone output and a non-root user.

Then import the two workflows from `n8n/`; `n8n/README.md` has the steps, including the `NODE_FUNCTION_ALLOW_BUILTIN=crypto` setting the Code nodes need.

## Security and privacy

**The consideration implemented on purpose: reminder payloads carry no address for anyone.** A job holds a first name, the tool, the due date and the delivery id. The mailbox a reminder is delivered to lives in n8n's environment, not in the app's database, not in the payload, and not in a log line the app writes. A captured webhook body therefore leaks no contact details, only a name and an object.

The rest follows from that:

- **Signed, not trusted.** Both directions are HMAC-SHA256 over the raw request bytes with a 300 second window, so an altered body fails and a captured one expires. Bodies are read as text before parsing, because a signature over a re-serialised object proves nothing.
- **Replay-safe.** Delivery-id idempotency means a replayed request cannot send twice, duplicate a record or overwrite state; a different body under a used id is refused with `409` rather than silently applied.
- **Constant-time comparisons** for the signature and the dispatch bearer token, with length checks that treat empty values as mismatches.
- **Authorisation where the data is.** Every server action re-reads the loan and checks that the caller is its lender (to approve, decline or close) or a party to it (to close), and refuses silently on a mismatch. Ownership comes from the identity that made the request, never from a hidden form field.
- **Input bounds.** Titles, notes and areas are length-capped, the category is whitelisted, `deliveryId` is pattern-checked before it reaches storage, and write-back fields are validated as a whole before anything is written.
- **Least data on screen.** The dashboard shows the loans you are the borrower or lender on, not the whole street's history.

## Known limitations

Stated plainly, because these are the parts to look at first:

- **The n8n workflows were not executed here.** They are importable JSON built to the node schemas, and the app half of the contract is covered by tests. `n8n/README.md` includes a curl check for the signature and flags n8n's side as the part to smoke-test first.
- **`convex/` needs `npx convex dev` once** to generate `_generated`, which is why it sits outside `tsc`. The functions the app calls are real Convex code, not a mock.
- **The in-memory store is process-local.** Fine for the demo and CI, not durable.
- **No rate limiting** on the webhook endpoints beyond signature verification and bounded bodies.
- **Email delivery is whatever SMTP credential you attach in n8n.** No provider is bundled.
- **No client-side interactivity**, by choice: forms are server actions, so there is no hydration mismatch and no client state to test.

## Layout

```
app/
  page.tsx                     board
  dashboard/page.tsx           lending, borrowing, deliveries
  actions.ts                   server actions (request, list, approve, decline, return)
  api/n8n/dispatch/route.ts    finds due loans, posts signed jobs
  api/webhooks/n8n/            signed write-back endpoints (reminder, error)
  api/health/route.ts          mode report
  sign-in/[[...sign-in]]/      Clerk sign-in, or the demo-mode notice
components/ui.tsx              shared server-rendered bits
lib/
  auth.ts                      Clerk or the demo viewer
  data/                        Store interface, memory and Convex implementations
  reminders/dispatch.ts        which loans are due, and the delivery id
  reminders/writeback.ts       parse, fingerprint, decide (pure)
  webhooks/signature.ts        sign, verify, constant-time compare
convex/                        schema and functions
n8n/                           two exported workflows and their setup notes
scripts/run-tests.mjs          runs the compiled test files
tests/                         node:test suites
```
