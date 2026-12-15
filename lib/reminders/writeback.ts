import { createHash } from "node:crypto";

/**
 * A write-back is what n8n reports to the app after trying to deliver a reminder.
 * It is deliberately tiny: the delivery id is the idempotency key, and nothing in
 * it needs a person's address.
 */
export type DeliveryKind = "reminder" | "error";
export type DeliveryStatus = "sent" | "failed";

export interface WritebackPayload {
  kind: DeliveryKind;
  deliveryId: string;
  loanId: string | null;
  status: DeliveryStatus;
  channel: string;
  sentAt: string;
  detail: string | null;
}

export interface DeliveryRecord {
  deliveryId: string;
  kind: DeliveryKind;
  loanId: string | null;
  status: DeliveryStatus;
  channel: string;
  sentAt: string;
  receivedAt: string;
  fingerprint: string;
}

export type WritebackOutcome = "applied" | "duplicate" | "conflict";

export interface WritebackDecision {
  outcome: WritebackOutcome;
  httpStatus: 200 | 409;
  record: DeliveryRecord;
  /** Only a first-time, successful reminder may mark the loan as reminded. */
  markReminderSent: boolean;
  reason: string;
}

const DELIVERY_ID_PATTERN = /^[A-Za-z0-9._:-]{1,120}$/;
const SENTINEL = "\u001f";

/**
 * `detail` is intentionally excluded: it is free text for humans and a retry that
 * adds a provider message id should not turn into a conflict.
 */
export function fingerprintPayload(payload: WritebackPayload): string {
  const canonical = [
    payload.kind,
    payload.deliveryId,
    payload.loanId ?? "",
    payload.status,
    payload.channel,
    payload.sentAt,
  ].join(SENTINEL);
  return createHash("sha256").update(canonical).digest("hex");
}

export function toDeliveryRecord(payload: WritebackPayload, receivedAt: string): DeliveryRecord {
  return {
    deliveryId: payload.deliveryId,
    kind: payload.kind,
    loanId: payload.loanId,
    status: payload.status,
    channel: payload.channel,
    sentAt: payload.sentAt,
    receivedAt,
    fingerprint: fingerprintPayload(payload),
  };
}

export type ParseResult = { ok: true; payload: WritebackPayload } | { ok: false; error: string };

export function parseWritebackPayload(value: unknown): ParseResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: "body must be a JSON object" };
  }

  const input = value as Record<string, unknown>;

  const kind = input.kind;
  if (kind !== "reminder" && kind !== "error") {
    return { ok: false, error: "kind must be 'reminder' or 'error'" };
  }

  const deliveryId = input.deliveryId;
  if (typeof deliveryId !== "string" || !DELIVERY_ID_PATTERN.test(deliveryId)) {
    return { ok: false, error: "deliveryId is missing or has characters outside A-Z a-z 0-9 . _ : -" };
  }

  const rawLoanId = input.loanId;
  let loanId: string | null = null;
  if (rawLoanId !== undefined && rawLoanId !== null) {
    if (typeof rawLoanId !== "string" || rawLoanId.length === 0 || rawLoanId.length > 120) {
      return { ok: false, error: "loanId must be a non-empty string or null" };
    }
    loanId = rawLoanId;
  }
  if (kind === "reminder" && loanId === null) {
    return { ok: false, error: "a reminder write-back needs a loanId" };
  }

  const status = input.status;
  if (status !== "sent" && status !== "failed") {
    return { ok: false, error: "status must be 'sent' or 'failed'" };
  }

  const channel = input.channel;
  if (typeof channel !== "string" || channel.length === 0 || channel.length > 40) {
    return { ok: false, error: "channel must be a short string" };
  }

  const sentAt = input.sentAt;
  if (typeof sentAt !== "string" || Number.isNaN(Date.parse(sentAt))) {
    return { ok: false, error: "sentAt must be an ISO 8601 timestamp" };
  }

  const rawDetail = input.detail;
  let detail: string | null = null;
  if (rawDetail !== undefined && rawDetail !== null) {
    if (typeof rawDetail !== "string" || rawDetail.length > 2000) {
      return { ok: false, error: "detail must be a string under 2000 characters" };
    }
    detail = rawDetail;
  }

  return { ok: true, payload: { kind, deliveryId, loanId, status, channel, sentAt, detail } };
}

/**
 * The single decision point for a write-back, kept pure so both the in-memory
 * store and the Convex path apply exactly the same rules.
 */
export function decideWriteback(
  existing: DeliveryRecord | null,
  payload: WritebackPayload,
  receivedAt: string,
): WritebackDecision {
  const candidate = toDeliveryRecord(payload, receivedAt);

  if (existing !== null) {
    if (existing.fingerprint !== candidate.fingerprint) {
      return {
        outcome: "conflict",
        httpStatus: 409,
        record: existing,
        markReminderSent: false,
        reason: "deliveryId is already recorded with different content",
      };
    }
    return {
      outcome: "duplicate",
      httpStatus: 200,
      record: existing,
      markReminderSent: false,
      reason: "deliveryId was already recorded",
    };
  }

  return {
    outcome: "applied",
    httpStatus: 200,
    record: candidate,
    markReminderSent: payload.kind === "reminder" && payload.status === "sent" && payload.loanId !== null,
    reason: "first write-back for this deliveryId",
  };
}
