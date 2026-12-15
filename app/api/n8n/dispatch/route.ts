import { NextResponse } from "next/server";
import { getStore } from "@/lib/data";
import { dispatchToken, n8nReminderUrl, webhookSecret } from "@/lib/env";
import { buildDueReminders } from "@/lib/reminders/dispatch";
import { SIGNATURE_HEADER, constantTimeEquals, signBody } from "@/lib/webhooks/signature";

export const dynamic = "force-dynamic";

interface DispatchResult {
  deliveryId: string;
  loanId: string;
  accepted: boolean;
  status: number | null;
  error?: string;
}

/**
 * Called by a scheduler. Finds the loans that need a reminder and posts one signed
 * job per loan to n8n. It does not record anything itself: the write-back is the
 * only writer, so a failed hand-off cannot leave a loan marked as reminded.
 */
export async function POST(request: Request): Promise<Response> {
  const expected = dispatchToken();
  if (!expected) {
    return NextResponse.json({ error: "LENDLOOP_DISPATCH_TOKEN is not configured" }, { status: 503 });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.toLowerCase().startsWith("bearer ")
    ? authorization.slice(7).trim()
    : "";
  if (!constantTimeEquals(provided, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = n8nReminderUrl();
  const secret = webhookSecret();
  if (!url || !secret) {
    return NextResponse.json(
      { error: "N8N_REMINDER_WEBHOOK_URL and LENDLOOP_WEBHOOK_SECRET must both be set" },
      { status: 503 },
    );
  }

  const store = getStore();
  const loans = await store.listLoans();
  const now = new Date();
  const jobs = buildDueReminders(loans, now.toISOString());
  const results: DispatchResult[] = [];

  for (const job of jobs) {
    const rawBody = JSON.stringify(job);
    const timestampSeconds = Math.floor(now.getTime() / 1000);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [SIGNATURE_HEADER]: signBody(secret, rawBody, timestampSeconds),
        },
        body: rawBody,
        cache: "no-store",
      });

      results.push({
        deliveryId: job.deliveryId,
        loanId: job.loanId,
        accepted: response.ok,
        status: response.status,
      });
    } catch (error) {
      results.push({
        deliveryId: job.deliveryId,
        loanId: job.loanId,
        accepted: false,
        status: null,
        error: error instanceof Error ? error.message : "network error",
      });
    }
  }

  return NextResponse.json({
    generatedAt: now.toISOString(),
    attempted: jobs.length,
    accepted: results.filter((result) => result.accepted).length,
    results,
  });
}
