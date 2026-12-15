import type { Loan } from "../data/types";

/** A reminder goes out when a loan has 2 days or fewer left. */
export const REMINDER_LEAD_DAYS = 2;

const DAY_MS = 86_400_000;

export interface ReminderJob {
  kind: "reminder";
  deliveryId: string;
  loanId: string;
  toolTitle: string;
  borrowerName: string;
  lenderName: string;
  dueAt: string;
  daysUntilDue: number;
  channel: string;
}

/** The calendar day of a timestamp, in UTC, as YYYY-MM-DD. */
export function dueDateKey(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "unknown";
  return new Date(parsed).toISOString().slice(0, 10);
}

/** Calendar days between two timestamps, not elapsed milliseconds. */
export function daysUntil(nowIso: string, dueIso: string): number {
  const nowDay = Date.parse(`${dueDateKey(nowIso)}T00:00:00.000Z`);
  const dueDay = Date.parse(`${dueDateKey(dueIso)}T00:00:00.000Z`);
  if (Number.isNaN(nowDay) || Number.isNaN(dueDay)) return Number.NaN;
  return Math.round((dueDay - nowDay) / DAY_MS);
}

/**
 * Deterministic per loan and due date, so a retry from the scheduler or from n8n
 * reuses the same id and the second write-back becomes a no-op.
 */
export function reminderDeliveryId(loanId: string, dueIso: string): string {
  return `rem_${loanId}_${dueDateKey(dueIso)}`;
}

export function buildDueReminders(
  loans: Loan[],
  nowIso: string,
  leadDays: number = REMINDER_LEAD_DAYS,
): ReminderJob[] {
  const jobs: ReminderJob[] = [];

  for (const loan of loans) {
    if (loan.status !== "lent") continue;
    if (loan.reminderSentAt) continue;

    const days = daysUntil(nowIso, loan.dueAt);
    if (Number.isNaN(days)) continue;
    if (days < 0 || days > leadDays) continue;

    const deliveryId = reminderDeliveryId(loan.id, loan.dueAt);
    if (loan.lastReminderDeliveryId === deliveryId) continue;

    jobs.push({
      kind: "reminder",
      deliveryId,
      loanId: loan.id,
      toolTitle: loan.toolTitle,
      borrowerName: loan.borrowerName,
      lenderName: loan.lenderName,
      dueAt: loan.dueAt,
      daysUntilDue: days,
      channel: "email",
    });
  }

  return jobs.sort((a, b) => a.daysUntilDue - b.daysUntilDue || a.deliveryId.localeCompare(b.deliveryId));
}
