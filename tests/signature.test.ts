import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_TOLERANCE_SECONDS,
  SIGNATURE_HEADER,
  constantTimeEquals,
  signBody,
  verifySignature,
} from "../lib/webhooks/signature";

const SECRET = "unit-test-secret";
const BODY = JSON.stringify({ kind: "reminder", deliveryId: "rem_loan-1_2026-12-17" });
const NOW = 1_800_000_000;

test("the header name is the one both sides use", () => {
  assert.equal(SIGNATURE_HEADER, "x-lendloop-signature");
  assert.equal(DEFAULT_TOLERANCE_SECONDS, 300);
});

test("accepts a signature made for the same body and timestamp", () => {
  const header = signBody(SECRET, BODY, NOW);
  const result = verifySignature({ secret: SECRET, rawBody: BODY, header, nowSeconds: NOW });
  if (!result.ok) assert.fail(`expected a valid signature, got ${result.reason}`);
  assert.equal(result.timestamp, NOW);
});

test("rejects a tampered body", () => {
  const header = signBody(SECRET, BODY, NOW);
  const tampered = BODY.replace("loan-1", "loan-2");
  const result = verifySignature({ secret: SECRET, rawBody: tampered, header, nowSeconds: NOW });
  if (result.ok) assert.fail("expected a rejected signature");
  assert.equal(result.reason, "bad_signature");
});

test("rejects a signature made with a different secret", () => {
  const header = signBody("some-other-secret", BODY, NOW);
  const result = verifySignature({ secret: SECRET, rawBody: BODY, header, nowSeconds: NOW });
  if (result.ok) assert.fail("expected a rejected signature");
  assert.equal(result.reason, "bad_signature");
});

test("rejects a replayed request whose timestamp aged out", () => {
  const header = signBody(SECRET, BODY, NOW - DEFAULT_TOLERANCE_SECONDS - 1);
  const result = verifySignature({ secret: SECRET, rawBody: BODY, header, nowSeconds: NOW });
  if (result.ok) assert.fail("expected a stale timestamp to be rejected");
  assert.equal(result.reason, "stale_timestamp");
});

test("rejects a timestamp too far in the future", () => {
  const header = signBody(SECRET, BODY, NOW + DEFAULT_TOLERANCE_SECONDS + 1);
  const result = verifySignature({ secret: SECRET, rawBody: BODY, header, nowSeconds: NOW });
  if (result.ok) assert.fail("expected a future timestamp to be rejected");
  assert.equal(result.reason, "timestamp_in_future");
});

test("accepts the edge of the tolerance window", () => {
  const header = signBody(SECRET, BODY, NOW - DEFAULT_TOLERANCE_SECONDS);
  const result = verifySignature({ secret: SECRET, rawBody: BODY, header, nowSeconds: NOW });
  if (!result.ok) assert.fail(`expected the boundary to pass, got ${result.reason}`);
});

test("rejects missing and malformed headers without throwing", () => {
  const headers: (string | null)[] = [
    null,
    "",
    "nonsense",
    "t=notanumber,v1=deadbeef",
    `t=${NOW}`,
    `t=${NOW},v1=nothex`,
    `v1=${"a".repeat(64)}`,
  ];

  for (const header of headers) {
    const result = verifySignature({ secret: SECRET, rawBody: BODY, header, nowSeconds: NOW });
    assert.equal(result.ok, false, `header ${String(header)} should not verify`);
  }
});

test("the comparison is length-safe and treats empty strings as a mismatch", () => {
  assert.equal(constantTimeEquals("abc", "abc"), true);
  assert.equal(constantTimeEquals("abc", "abd"), false);
  assert.equal(constantTimeEquals("abc", "abcd"), false);
  assert.equal(constantTimeEquals("", ""), false);
  assert.equal(constantTimeEquals("", "abc"), false);
});
