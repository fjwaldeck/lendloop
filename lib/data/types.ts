import type { DeliveryRecord } from "../reminders/writeback";

export type ToolCategory = "tools" | "garden" | "kitchen" | "outdoors" | "other";

export const TOOL_CATEGORIES: ToolCategory[] = ["tools", "garden", "kitchen", "outdoors", "other"];

export interface Tool {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  category: ToolCategory;
  neighbourhood: string;
  available: boolean;
  createdAt: string;
}

export type LoanStatus = "requested" | "lent" | "returned" | "declined";

export interface Loan {
  id: string;
  toolId: string;
  toolTitle: string;
  borrowerId: string;
  borrowerName: string;
  lenderId: string;
  lenderName: string;
  dueAt: string;
  status: LoanStatus;
  createdAt: string;
  reminderSentAt: string | null;
  lastReminderDeliveryId: string | null;
}

export interface NewToolInput {
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  category: ToolCategory;
  neighbourhood: string;
}

export interface NewLoanInput {
  toolId: string;
  borrowerId: string;
  borrowerName: string;
  dueAt: string;
}

export interface ClaimResult {
  created: boolean;
  existing: DeliveryRecord;
}

/**
 * One interface, two implementations: Convex for real deployments and an
 * in-memory store for local runs, tests and CI. Pages and actions never know
 * which one is behind it.
 */
export interface Store {
  listTools(): Promise<Tool[]>;
  getTool(id: string): Promise<Tool | null>;
  createTool(input: NewToolInput): Promise<Tool>;

  listLoans(): Promise<Loan[]>;
  getLoan(id: string): Promise<Loan | null>;
  createLoan(input: NewLoanInput): Promise<Loan>;
  setLoanStatus(id: string, status: LoanStatus): Promise<Loan | null>;
  markLoanReminderSent(loanId: string, deliveryId: string, sentAt: string): Promise<Loan | null>;

  /** Insert-if-absent. Returns the record that is now stored either way. */
  claimDelivery(record: DeliveryRecord): Promise<ClaimResult>;
  listDeliveries(limit: number): Promise<DeliveryRecord[]>;
}
