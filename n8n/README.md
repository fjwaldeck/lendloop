# n8n workflows

Two importable exports:

- `lendloop-lending-reminders.json` is the reminder workflow: webhook in, verified signature, email out, signed write-back.
- `lendloop-error-workflow.json` is attached to it as its error workflow, so a failed run reports itself back to the app instead of dying silently.

## Import

1. Open n8n, **Workflows → Import from File**, and import both JSON files.
2. Open the error workflow, save it, then check that the reminder workflow's settings still point at it (Settings → Error Workflow).
3. In **Send reminder email**, pick or create an SMTP credential. The JSON ships with a placeholder credential id on purpose; no credentials are in the repo.
4. Set the environment variables below on the n8n service and activate both workflows.

## Environment

| variable | used by | meaning |
| --- | --- | --- |
| `LENDLOOP_BASE_URL` | both | Where the app listens, as n8n sees it (inside compose: `http://app:3000`). |
| `LENDLOOP_WEBHOOK_SECRET` | both | Same HMAC secret the app uses. Generate with `openssl rand -hex 32`. |
| `LENDLOOP_NOTIFY_EMAIL` | reminders | Destination for reminders. Kept in n8n so the app never stores anyone's address. |
| `LENDLOOP_FROM_EMAIL` | reminders | From address for the SMTP credential. |
| `NODE_FUNCTION_ALLOW_BUILTIN` | both | Must include `crypto`. The Code nodes sign and verify with `node:crypto`. |

The webhook node is set to **Raw Body: on**, because signatures are computed over the exact request bytes. Reading a re-serialised `body` object would break verification.

## Signature, both directions

`x-lendloop-signature: t=<unix-seconds>,v1=<hex hmac-sha256>` over `<t>.<raw body>`, keys from `LENDLOOP_WEBHOOK_SECRET`, with a ±300 second window. The Code nodes implement exactly what `lib/webhooks/signature.ts` implements, and that file is the one covered by tests.

## Checking it without n8n

You can exercise the app's half with curl. This is the same check CI's unit tests make in-process:

```bash
SECRET=test-secret
BODY='{"kind":"reminder","deliveryId":"rem_loan-1_2026-12-20","loanId":"loan-1","status":"sent","channel":"email","sentAt":"2026-12-18T09:04:58.000Z","detail":null}'
TS=$(date +%s)
SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" -r | cut -d' ' -f1)

curl -i -X POST http://localhost:3000/api/webhooks/n8n/writeback \
  -H 'content-type: application/json' \
  -H "x-lendloop-signature: t=$TS,v1=$SIG" \
  --data "$BODY"
```

The first call answers `{"outcome":"applied"}`; sending the same body again answers `{"outcome":"duplicate"}` and changes nothing.

## Status

These exports were written from the n8n node schemas but were **not executed against a live n8n instance** while building this repo. The app side of the contract (signature verification, payload validation, idempotent write-back) is covered by unit tests; n8n's half is the part to smoke-test first when you import it.
