import { randomUUID } from "node:crypto";
import type { ClaimResult, Loan, LoanStatus, NewLoanInput, NewToolInput, Store, Tool } from "./types";
import type { DeliveryRecord } from "../reminders/writeback";

const DAY_MS = 86_400_000;

interface MemoryState {
  tools: Map<string, Tool>;
  loans: Map<string, Loan>;
  deliveries: Map<string, DeliveryRecord>;
}

function emptyState(): MemoryState {
  return { tools: new Map(), loans: new Map(), deliveries: new Map() };
}

/** Demo data relative to the day the process starts, so the board is never empty. */
function seedState(now: Date): MemoryState {
  const state = emptyState();
  const iso = (offsetDays: number) => new Date(now.getTime() + offsetDays * DAY_MS).toISOString();

  const tools: Tool[] = [
    {
      id: "tool-drill",
      ownerId: "demo-sam",
      ownerName: "Sam",
      title: "Cordless drill and bit set",
      description: "18V drill with a full bit set, two batteries and a charger. Happy for it to leave the street.",
      category: "tools",
      neighbourhood: "Avalon Place",
      available: true,
      createdAt: iso(-40),
    },
    {
      id: "tool-ladder",
      ownerId: "demo-jo",
      ownerName: "Jo",
      title: "Aluminium extension ladder",
      description: "3.5 m extension ladder. Two people to carry it safely, please.",
      category: "outdoors",
      neighbourhood: "Mark Street",
      available: true,
      createdAt: iso(-30),
    },
    {
      id: "tool-tiller",
      ownerId: "demo-ada",
      ownerName: "Ada",
      title: "Garden tiller",
      description: "Petrol tiller for beds and vegetable patches. I can drop it off if it is close.",
      category: "garden",
      neighbourhood: "Avalon Place",
      available: true,
      createdAt: iso(-20),
    },
    {
      id: "tool-tilesaw",
      ownerId: "demo-sam",
      ownerName: "Sam",
      title: "Wet tile cutter",
      description: "750W wet saw, good for porcelain up to 900 mm. Currently out on loan.",
      category: "tools",
      neighbourhood: "Avalon Place",
      available: false,
      createdAt: iso(-15),
    },
  ];
  for (const tool of tools) state.tools.set(tool.id, tool);

  const loans: Loan[] = [
    {
      id: "loan-tilesaw",
      toolId: "tool-tilesaw",
      toolTitle: "Wet tile cutter",
      borrowerId: "demo-ada",
      borrowerName: "Ada",
      lenderId: "demo-sam",
      lenderName: "Sam",
      dueAt: iso(1),
      status: "lent",
      createdAt: iso(-4),
      reminderSentAt: null,
      lastReminderDeliveryId: null,
    },
    {
      id: "loan-tiller",
      toolId: "tool-tiller",
      toolTitle: "Garden tiller",
      borrowerId: "demo-jo",
      borrowerName: "Jo",
      lenderId: "demo-ada",
      lenderName: "Ada",
      dueAt: iso(4),
      status: "requested",
      createdAt: iso(-1),
      reminderSentAt: null,
      lastReminderDeliveryId: null,
    },
    {
      id: "loan-drill",
      toolId: "tool-drill",
      toolTitle: "Cordless drill and bit set",
      borrowerId: "demo-ada",
      borrowerName: "Ada",
      lenderId: "demo-sam",
      lenderName: "Sam",
      dueAt: iso(-6),
      status: "returned",
      createdAt: iso(-13),
      reminderSentAt: iso(-8),
      lastReminderDeliveryId: null,
    },
  ];
  for (const loan of loans) state.loans.set(loan.id, loan);

  return state;
}

export function createMemoryStore(options: { seed?: boolean; now?: Date } = {}): Store {
  const state = options.seed === false ? emptyState() : seedState(options.now ?? new Date());

  return {
    async listTools(): Promise<Tool[]> {
      return [...state.tools.values()].sort((a, b) => a.title.localeCompare(b.title));
    },

    async getTool(id: string): Promise<Tool | null> {
      return state.tools.get(id) ?? null;
    },

    async createTool(input: NewToolInput): Promise<Tool> {
      const tool: Tool = {
        id: `tool-${randomUUID()}`,
        ownerId: input.ownerId,
        ownerName: input.ownerName,
        title: input.title,
        description: input.description,
        category: input.category,
        neighbourhood: input.neighbourhood,
        available: true,
        createdAt: new Date().toISOString(),
      };
      state.tools.set(tool.id, tool);
      return tool;
    },

    async listLoans(): Promise<Loan[]> {
      return [...state.loans.values()].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    },

    async getLoan(id: string): Promise<Loan | null> {
      return state.loans.get(id) ?? null;
    },

    async createLoan(input: NewLoanInput): Promise<Loan> {
      const tool = state.tools.get(input.toolId);
      if (!tool) throw new Error(`tool ${input.toolId} does not exist`);

      const loan: Loan = {
        id: `loan-${randomUUID()}`,
        toolId: tool.id,
        toolTitle: tool.title,
        borrowerId: input.borrowerId,
        borrowerName: input.borrowerName,
        lenderId: tool.ownerId,
        lenderName: tool.ownerName,
        dueAt: input.dueAt,
        status: "requested",
        createdAt: new Date().toISOString(),
        reminderSentAt: null,
        lastReminderDeliveryId: null,
      };
      state.loans.set(loan.id, loan);
      return loan;
    },

    async setLoanStatus(id: string, status: LoanStatus): Promise<Loan | null> {
      const loan = state.loans.get(id);
      if (!loan) return null;
      const next: Loan = { ...loan, status };
      state.loans.set(id, next);
      return next;
    },

    async markLoanReminderSent(loanId: string, deliveryId: string, sentAt: string): Promise<Loan | null> {
      const loan = state.loans.get(loanId);
      if (!loan) return null;
      const next: Loan = { ...loan, reminderSentAt: sentAt, lastReminderDeliveryId: deliveryId };
      state.loans.set(loanId, next);
      return next;
    },

    async claimDelivery(record: DeliveryRecord): Promise<ClaimResult> {
      const existing = state.deliveries.get(record.deliveryId);
      if (existing) return { created: false, existing };
      state.deliveries.set(record.deliveryId, record);
      return { created: true, existing: record };
    },

    async listDeliveries(limit: number): Promise<DeliveryRecord[]> {
      return [...state.deliveries.values()]
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
        .slice(0, Math.max(1, limit));
    },
  };
}

let cached: Store | null = null;

/** Process-local singleton used by the app when Convex is not configured. */
export function getMemoryStore(): Store {
  if (!cached) cached = createMemoryStore({ seed: true });
  return cached;
}
