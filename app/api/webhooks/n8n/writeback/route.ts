import { receiveSignedWriteback } from "@/lib/webhooks/receive";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return receiveSignedWriteback(request, "reminder");
}
