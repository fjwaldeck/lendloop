import type { ClaimResult, Loan, LoanStatus, NewLoanInput, NewToolInput, Store, Tool } from "./types";
import type { DeliveryRecord } from "../reminders/writeback";

type Args = Record<string, unknown>;

/**
 * Talks to Convex over its documented HTTP API instead of the typed client, so a
 * fresh clone builds and typechecks before `npx convex dev` has generated
 * `convex/_generated`. Function names match `convex/*.ts`.
 */
function createCaller(baseUrl: string) {
  const root = baseUrl.replace(/\/+$/, "");

  return async function call<T>(kind: "query" | "mutation", path: string, args: Args): Promise<T> {
    const response = await fetch(`${root}/api/${kind}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path, args, format: "json" }),
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`convex ${kind} ${path} failed with HTTP ${response.status}`);
    }

    const body = (await response.json()) as { status?: string; value?: unknown; errorMessage?: string };
    if (body.status !== "success") {
      throw new Error(body.errorMessage ?? `convex ${kind} ${path} returned an error`);
    }

    return body.value as T;
  };
}

export function createConvexStore(baseUrl: string): Store {
  const call = createCaller(baseUrl);

  return {
    listTools: (): Promise<Tool[]> => call<Tool[]>("query", "tools:list", {}),
    getTool: (id: string): Promise<Tool | null> => call<Tool | null>("query", "tools:get", { id }),
    createTool: (input: NewToolInput): Promise<Tool> =>
      call<Tool>("mutation", "tools:create", {
        ownerId: input.ownerId,
        ownerName: input.ownerName,
        title: input.title,
        description: input.description,
        category: input.category,
        neighbourhood: input.neighbourhood,
      }),

    listLoans: (): Promise<Loan[]> => call<Loan[]>("query", "loans:list", {}),
    getLoan: (id: string): Promise<Loan | null> => call<Loan | null>("query", "loans:get", { id }),
    createLoan: (input: NewLoanInput): Promise<Loan> =>
      call<Loan>("mutation", "loans:create", {
        toolId: input.toolId,
        borrowerId: input.borrowerId,
        borrowerName: input.borrowerName,
        dueAt: input.dueAt,
      }),
    setLoanStatus: (id: string, status: LoanStatus): Promise<Loan | null> =>
      call<Loan | null>("mutation", "loans:setStatus", { id, status }),
    markLoanReminderSent: (loanId: string, deliveryId: string, sentAt: string): Promise<Loan | null> =>
      call<Loan | null>("mutation", "loans:markReminderSent", { loanId, deliveryId, sentAt }),

    claimDelivery: (record: DeliveryRecord): Promise<ClaimResult> =>
      call<ClaimResult>("mutation", "deliveries:claim", { record }),
    listDeliveries: (limit: number): Promise<DeliveryRecord[]> =>
      call<DeliveryRecord[]>("query", "deliveries:recent", { limit }),
  };
}
