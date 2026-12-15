import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Header format: `x-lendloop-signature: t=<unix-seconds>,v1=<hex hmac-sha256>`
 *
 * The MAC covers `<t>.<raw body>` and is always computed over the exact bytes
 * that travel on the wire, so neither re-serialising nor re-ordering keys can
 * change the result on one side only.
 */
export const SIGNATURE_HEADER = "x-lendloop-signature";
export const SIGNATURE_VERSION = "v1";
export const DEFAULT_TOLERANCE_SECONDS = 300;

export type SignatureFailure =
  | "missing_header"
  | "malformed_header"
  | "stale_timestamp"
  | "timestamp_in_future"
  | "bad_signature";

export type SignatureResult = { ok: true; timestamp: number } | { ok: false; reason: SignatureFailure };

export function signBody(secret: string, rawBody: string, timestampSeconds: number): string {
  const mac = createHmac("sha256", secret).update(`${timestampSeconds}.${rawBody}`).digest("hex");
  return `t=${timestampSeconds},${SIGNATURE_VERSION}=${mac}`;
}

export function constantTimeEquals(left: string, right: string): boolean {
  if (left.length === 0 || right.length === 0) return false;
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface VerifySignatureInput {
  secret: string;
  rawBody: string;
  header: string | null | undefined;
  nowSeconds?: number;
  toleranceSeconds?: number;
}

export function verifySignature(input: VerifySignatureInput): SignatureResult {
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;

  if (!input.header) return { ok: false, reason: "missing_header" };

  let timestamp: number | null = null;
  let provided: string | null = null;

  for (const part of input.header.split(",")) {
    const separator = part.indexOf("=");
    if (separator <= 0) return { ok: false, reason: "malformed_header" };
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === "t") {
      const parsed = Number(value);
      if (!Number.isInteger(parsed)) return { ok: false, reason: "malformed_header" };
      timestamp = parsed;
    } else if (key === SIGNATURE_VERSION) {
      provided = value;
    }
  }

  if (timestamp === null || provided === null) return { ok: false, reason: "malformed_header" };
  if (!/^[0-9a-f]{64}$/.test(provided)) return { ok: false, reason: "bad_signature" };
  if (timestamp < now - tolerance) return { ok: false, reason: "stale_timestamp" };
  if (timestamp > now + tolerance) return { ok: false, reason: "timestamp_in_future" };

  const expected = createHmac("sha256", input.secret).update(`${timestamp}.${input.rawBody}`).digest();
  const actual = Buffer.from(provided, "hex");
  if (actual.length !== expected.length) return { ok: false, reason: "bad_signature" };
  if (!timingSafeEqual(actual, expected)) return { ok: false, reason: "bad_signature" };

  return { ok: true, timestamp };
}
