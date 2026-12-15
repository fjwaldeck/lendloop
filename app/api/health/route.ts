import { NextResponse } from "next/server";
import { authMode } from "@/lib/auth";
import { storeMode } from "@/lib/data";
import { clerkConfigured, dispatchToken, n8nReminderUrl, webhookSecret } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    time: new Date().toISOString(),
    store: storeMode(),
    auth: authMode(),
    clerkConfigured: clerkConfigured(),
    webhookSecretConfigured: webhookSecret().length > 0,
    dispatchTokenConfigured: dispatchToken().length > 0,
    n8nConfigured: n8nReminderUrl().length > 0,
  });
}
