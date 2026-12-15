"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { getStore } from "@/lib/data";
import { TOOL_CATEGORIES } from "@/lib/data/types";
import type { LoanStatus, ToolCategory } from "@/lib/data/types";

const DAY_MS = 86_400_000;

async function requireViewer() {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  return viewer;
}

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function refresh(): void {
  revalidatePath("/");
  revalidatePath("/dashboard");
}

export async function requestToolAction(formData: FormData): Promise<void> {
  const viewer = await requireViewer();
  const toolId = readString(formData, "toolId");
  const requestedDays = Number.parseInt(readString(formData, "days"), 10);
  const days = Number.isFinite(requestedDays) && requestedDays >= 1 && requestedDays <= 30 ? requestedDays : 7;

  const store = getStore();
  const tool = await store.getTool(toolId);
  if (!tool || !tool.available || tool.ownerId === viewer.id) return;

  await store.createLoan({
    toolId: tool.id,
    borrowerId: viewer.id,
    borrowerName: viewer.name,
    dueAt: new Date(Date.now() + days * DAY_MS).toISOString(),
  });
  refresh();
}

export async function createToolAction(formData: FormData): Promise<void> {
  const viewer = await requireViewer();
  const title = readString(formData, "title").slice(0, 80);
  const description = readString(formData, "description").slice(0, 400);
  const neighbourhood = readString(formData, "neighbourhood").slice(0, 80);
  const rawCategory = readString(formData, "category");
  if (title.length < 2) return;

  const category: ToolCategory = (TOOL_CATEGORIES as readonly string[]).includes(rawCategory)
    ? (rawCategory as ToolCategory)
    : "other";

  await getStore().createTool({
    ownerId: viewer.id,
    ownerName: viewer.name,
    title,
    description: description || "No notes yet.",
    category,
    neighbourhood: neighbourhood || "The neighbourhood",
  });
  refresh();
}

export async function approveLoanAction(formData: FormData): Promise<void> {
  const viewer = await requireViewer();
  const loanId = readString(formData, "loanId");
  const store = getStore();
  const loan = await store.getLoan(loanId);

  // Only the lender may accept, and only a request that is still pending.
  if (!loan || loan.lenderId !== viewer.id || loan.status !== "requested") return;

  await store.setLoanStatus(loan.id, "lent");
  refresh();
}

export async function declineLoanAction(formData: FormData): Promise<void> {
  const viewer = await requireViewer();
  const loanId = readString(formData, "loanId");
  const store = getStore();
  const loan = await store.getLoan(loanId);
  if (!loan || loan.lenderId !== viewer.id || loan.status !== "requested") return;

  await store.setLoanStatus(loan.id, "declined");
  refresh();
}

export async function returnLoanAction(formData: FormData): Promise<void> {
  const viewer = await requireViewer();
  const loanId = readString(formData, "loanId");
  const store = getStore();
  const loan = await store.getLoan(loanId);
  if (!loan || loan.status !== "lent") return;

  // Either side can close a loan once the tool is back.
  const isParty = loan.lenderId === viewer.id || loan.borrowerId === viewer.id;
  if (!isParty) return;

  const next: LoanStatus = "returned";
  await store.setLoanStatus(loan.id, next);
  refresh();
}
