import assert from "node:assert/strict";
import { test } from "node:test";
import { REMINDER_LEAD_DAYS, buildDueReminders, daysUntil, reminderDeliveryId } from "../lib/reminders/dispatch";
import type { Loan } from "../lib/data/types";

const NOW = "2026-12-15T15:00:00.000Z";
const DUE = "2026-12-16T09:00:00.000Z";

function loan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: "loan-1",
    toolId: "tool-1",
    toolTitle: "Cordless drill",
    borrowerId: "demo-ada",
    borrowerName: "Ada",
    lenderId: "demo-sam",
    lenderName: "Sam",
    dueAt: DUE,
    status: "lent",
    createdAt: "2026-12-10T09:00:00.000Z",
    reminderSentAt: null,
    lastReminderDeliveryId: null,
    ...overrides,
  };
}

test("calendar days, not elapsed milliseconds", () => {
  assert.equal(daysUntil(NOW, "2026-12-15T23:30:00.000Z"), 0);
  assert.equal(daysUntil(NOW, "2026-12-16T01:00:00.000Z"), 1);
  assert.equal(daysUntil(NOW, "2026-12-14T01:00:00.000Z"), -1);
});

test("the delivery id is stable per loan and due date", () => {
  assert.equal(reminderDeliveryId("loan-1", DUE), "rem_loan-1_2026-12-16");
  assert.equal(
    reminderDeliveryId("loan-1", DUE),
    reminderDeliveryId("loan-1", "2026-12-16T21:45:00.000Z"),
  );
});

test("a loan due tomorrow produces one reminder", () => {
  const jobs = buildDueReminders([loan()], NOW);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].deliveryId, "rem_loan-1_2026-12-16");
  assert.equal(jobs[0].daysUntilDue, 1);
  assert.equal(jobs[0].channel, "email");
});

test("a loan due today still gets its reminder", () => {
  const jobs = buildDueReminders([loan({ dueAt: "2026-12-15T18:00:00.000Z" })], NOW);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].daysUntilDue, 0);
});

test("loans beyond the lead window, overdue or not lent are skipped", () => {
  const loans: Loan[] = [
    loan({ id: "too-far", dueAt: "2026-12-19T09:00:00.000Z" }),
    loan({ id: "overdue", dueAt: "2026-12-14T09:00:00.000Z" }),
    loan({ id: "requested", status: "requested" }),
    loan({ id: "returned", status: "returned" }),
    loan({ id: "declined", status: "declined" }),
  ];
  assert.deepEqual(buildDueReminders(loans, NOW), []);
});

test("a loan already reminded is skipped, even inside the window", () => {
  const loans: Loan[] = [
    // Already marked as reminded at some point.
    loan({ id: "reminded-at", reminderSentAt: "2026-12-15T09:00:00.000Z" }),
    // This exact delivery id is already on the loan, so a retry must not re-send.
    loan({ id: "reminded-id", lastReminderDeliveryId: reminderDeliveryId("reminded-id", DUE) }),
  ];
  assert.deepEqual(buildDueReminders(loans, NOW), []);
});

test("a reminder recorded under a stale delivery id does not block a new one", () => {
  // Same loan id, same due date, different delivery id: the guard is about the id,
  // not about the presence of any id at all.
  const loans: Loan[] = [
    loan({ id: "stale-id", lastReminderDeliveryId: "rem_stale-id_2026-12-01" }),
  ];
  const jobs = buildDueReminders(loans, NOW);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].deliveryId, "rem_stale-id_2026-12-16");
});

test("the lead window is configurable and defaults to two days", () => {
  assert.equal(REMINDER_LEAD_DAYS, 2);
  const due = loan({ dueAt: "2026-12-18T09:00:00.000Z" });
  assert.equal(buildDueReminders([due], NOW).length, 0);
  assert.equal(buildDueReminders([due], NOW, 3).length, 1);
});

test("jobs are ordered by how soon they are due", () => {
  const jobs = buildDueReminders(
    [
      loan({ id: "later", dueAt: "2026-12-17T09:00:00.000Z" }),
      loan({ id: "today", dueAt: "2026-12-15T20:00:00.000Z" }),
    ],
    NOW,
  );
  assert.deepEqual(
    jobs.map((job) => job.loanId),
    ["today", "later"],
  );
});

test("an unparseable due date does not produce a job", () => {
  assert.deepEqual(buildDueReminders([loan({ dueAt: "not-a-date" })], NOW), []);
});
