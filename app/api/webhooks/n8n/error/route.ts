import { receiveSignedWriteback } from "@/lib/webhooks/receive";

export const dynamic = "force-dynamic";

// The error workflow posts here so a failed reminder is visible in the dashboard
// instead of disappearing into n8n's execution list.
export async function POST(request: Request): Promise<Response> {
  return receiveSignedWriteback(request, "error");
}
