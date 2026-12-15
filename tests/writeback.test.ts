import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryStore } from "../lib/data/memory";
import {
  decideWriteback,
  fingerprintPayload,
  parseWritebackPayload,
  toDeliveryRecord,
} from "../lib/reminders/writeback";
import type { WritebackPayload } from "../lib/reminders/writeback";

const RECEIVED_AT = "2026-12-18T09:05:00.000Z";

function reminderPayload(overrides: Partial<WritebackPayload> = {}): WritebackPayload {
  return {
    kind: "reminder",
    deliveryId: "rem_loan-1_2026-12-20",
    loanId: "loan-1",
    status: "sent",
    channel: "email",
    sentAt: "2026-12-18T09:04:58.000Z",
    detail: null,
    ...overrides,
  };
}

test("parses a valid reminder write-back", () => {
  const parsed = parseWritebackPayload({ ...reminderPayload() });
  if (!parsed.ok) assert.fail(parsed.error);
  assert.equal(parsed.payload.loanId, "loan-1");
  assert.equal(parsed.payload.status, "sent");
});

test("rejects bodies that are not objects", () => {
  for (const bad of [null, 42, "text", []]) {
    const parsed = parseWritebackPayload(bad);
    assert.equal(parsed.ok, false);
  }
});

test("rejects a reminder without a loanId", () => {
  const parsed = parseWritebackPayload({ ...reminderPayload(), loanId: null });
  if (parsed.ok) assert.fail("expected a rejection");
  assert.match(parsed.error, /loanId/);
});

test("rejects a deliveryId with unsafe characters", () => {
  const parsed = parseWritebackPayload({ ...reminderPayload(), deliveryId: "rem loan/1 2026" });
  if (parsed.ok) assert.fail("expected a rejection");
  assert.match(parsed.error, /deliveryId/);
});

test("rejects an unknown status and a bad timestamp", () => {
  assert.equal(parseWritebackPayload({ ...reminderPayload(), status: "delivered" }).ok, false);
  assert.equal(parseWritebackPayload({ ...reminderPayload(), sentAt: "yesterday" }).ok, false);
});

test("the first write-back applies and marks the loan reminded", () => {
  const decision = decideWriteback(null, reminderPayload(), RECEIVED_AT);
  assert.equal(decision.outcome, "applied");
  assert.equal(decision.httpStatus, 200);
  assert.equal(decision.markReminderSent, true);
});

test("a failed send is recorded but does not mark the loan reminded", () => {
  const decision = decideWriteback(null, reminderPayload({ status: "failed" }), RECEIVED_AT);
  assert.equal(decision.outcome, "applied");
  assert.equal(decision.markReminderSent, false);
});

test("replaying the same delivery is a duplicate and writes nothing", () => {
  const payload = reminderPayload();
  const existing = toDeliveryRecord(payload, RECEIVED_AT);
  const decision = decideWriteback(existing, payload, "2026-12-18T09:40:00.000Z");

  assert.equal(decision.outcome, "duplicate");
  assert.equal(decision.httpStatus, 200);
  assert.equal(decision.markReminderSent, false);
  assert.equal(decision.record.receivedAt, RECEIVED_AT);
});

test("the same id with different content is a conflict", () => {
  const existing = toDeliveryRecord(reminderPayload(), RECEIVED_AT);
  const decision = decideWriteback(existing, reminderPayload({ status: "failed" }), RECEIVED_AT);

  assert.equal(decision.outcome, "conflict");
  assert.equal(decision.httpStatus, 409);
  assert.equal(decision.markReminderSent, false);
});

test("free-text detail does not change the fingerprint", () => {
  assert.equal(
    fingerprintPayload(reminderPayload()),
    fingerprintPayload(reminderPayload({ detail: "message id 123" })),
  );
});

test("error write-backs never touch a loan", () => {
  const decision = decideWriteback(
    null,
    reminderPayload({ kind: "error", loanId: null, channel: "n8n-error", status: "failed" }),
    RECEIVED_AT,
  );
  assert.equal(decision.outcome, "applied");
  assert.equal(decision.markReminderSent, false);
});

test("the memory store claims a delivery exactly once", async () => {
  const store = createMemoryStore({ seed: false });
  const payload = reminderPayload();

  const first = await store.claimDelivery(toDeliveryRecord(payload, RECEIVED_AT));
  assert.equal(first.created, true);

  const second = await store.claimDelivery(toDeliveryRecord(payload, "2026-12-18T10:00:00.000Z"));
  assert.equal(second.created, false);
  assert.equal(second.existing.receivedAt, RECEIVED_AT);

  const decision = decideWriteback(second.created ? null : second.existing, payload, "2026-12-18T10:00:00.000Z");
  assert.equal(decision.outcome, "duplicate");

  const deliveries = await store.listDeliveries(10);
  assert.equal(deliveries.length, 1);
});

test("write-backs for different loans stay independent", async () => {
  const store = createMemoryStore({ seed: false });

  const a = reminderPayload({ deliveryId: "rem_loan-1_2026-12-20", loanId: "loan-1" });
  const b = reminderPayload({ deliveryId: "rem_loan-2_2026-12-21", loanId: "loan-2", sentAt: "2026-12-18T09:06:00.000Z" });

  assert.equal((await store.claimDelivery(toDeliveryRecord(a, RECEIVED_AT))).created, true);
  assert.equal((await store.claimDelivery(toDeliveryRecord(b, RECEIVED_AT))).created, true);
  assert.equal((await store.listDeliveries(10)).length, 2);
});

test("marking a reminder twice keeps one delivery id on the loan", async () => {
  const store = createMemoryStore({ seed: true });
  const loan = await store.getLoan("loan-tilesaw");
  if (!loan) assert.fail("seed data should contain loan-tilesaw");

  const marked = await store.markLoanReminderSent(loan.id, "rem_loan-tilesaw_2026-12-16", RECEIVED_AT);
  if (!marked) assert.fail("loan should still exist");
  assert.equal(marked.reminderSentAt, RECEIVED_AT);
  assert.equal(marked.lastReminderDeliveryId, "rem_loan-tilesaw_2026-12-16");
});
