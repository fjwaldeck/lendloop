import { NextResponse } from "next/server";
import { getStore } from "../data";
import { webhookSecret } from "../env";
import { decideWriteback, parseWritebackPayload, toDeliveryRecord } from "../reminders/writeback";
import type { DeliveryKind } from "../reminders/writeback";
import { SIGNATURE_HEADER, verifySignature } from "./signature";

/**
 * One implementation of "a signed write-back arrived": verify, validate, claim the
 * delivery id, apply at most once. Both the reminder and the error endpoint use it.
 */
export async function receiveSignedWriteback(
  request: Request,
  expectedKind: DeliveryKind,
): Promise<NextResponse> {
  const secret = webhookSecret();
  if (!secret) {
    return NextResponse.json({ error: "LENDLOOP_WEBHOOK_SECRET is not configured" }, { status: 503 });
  }

  // Read the body as raw text: the signature covers these exact bytes.
  const rawBody = await request.text();
  const verdict = verifySignature({
    secret,
    rawBody,
    header: request.headers.get(SIGNATURE_HEADER),
  });
  if (!verdict.ok) {
    return NextResponse.json({ error: "invalid signature", reason: verdict.reason }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody) as unknown;
  } catch {
    return NextResponse.json({ error: "body is not valid JSON" }, { status: 400 });
  }

  const parsed = parseWritebackPayload(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  if (parsed.payload.kind !== expectedKind) {
    return NextResponse.json({ error: `expected a ${expectedKind} write-back` }, { status: 400 });
  }

  const store = getStore();
  const receivedAt = new Date().toISOString();

  // Claim first: inserting nothing when the id exists is what makes a retry safe.
  const claim = await store.claimDelivery(toDeliveryRecord(parsed.payload, receivedAt));
  const decision = decideWriteback(claim.created ? null : claim.existing, parsed.payload, receivedAt);

  if (decision.outcome === "applied" && decision.markReminderSent && parsed.payload.loanId) {
    await store.markLoanReminderSent(
      parsed.payload.loanId,
      parsed.payload.deliveryId,
      parsed.payload.sentAt,
    );
  }

  return NextResponse.json(
    { outcome: decision.outcome, deliveryId: parsed.payload.deliveryId, reason: decision.reason },
    { status: decision.httpStatus },
  );
}
