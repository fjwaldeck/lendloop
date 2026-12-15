// Every setting is read at call time rather than at import time, so a build never
// depends on production secrets and the app degrades to its documented stand-ins.

export function clerkConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
}

export function clerkPublishableKey(): string {
  return process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
}

export function webhookSecret(): string {
  return process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
}

export function dispatchToken(): string {
  return process.env.LENDLOOP_DISPATCH_TOKEN ?? "";
}

export function n8nReminderUrl(): string {
  return process.env.N8N_REMINDER_WEBHOOK_URL ?? "";
}

export function convexUrl(): string {
  return process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
}
