// Dates are formatted for one explicit zone so server rendering is deterministic
// and a reviewer in another timezone still sees South African local dates.
export const DISPLAY_TIME_ZONE = "Africa/Johannesburg";

const dayFormatter = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: DISPLAY_TIME_ZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: DISPLAY_TIME_ZONE,
});

export function formatDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return dayFormatter.format(new Date(parsed));
}

export function formatDateTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return dateTimeFormatter.format(new Date(parsed));
}

export function relativeDays(days: number): string {
  if (!Number.isFinite(days)) return "due date unknown";
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  if (days > 1) return `due in ${days} days`;
  const late = Math.abs(days);
  return late === 1 ? "1 day overdue" : `${late} days overdue`;
}
