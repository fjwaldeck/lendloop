import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Mirrors lib/data/types.ts. Timestamps are ISO strings so the app and n8n can
// pass them around without a serialisation difference.
export default defineSchema({
  tools: defineTable({
    ownerId: v.string(),
    ownerName: v.string(),
    title: v.string(),
    description: v.string(),
    category: v.string(),
    neighbourhood: v.string(),
    available: v.boolean(),
    createdAt: v.string(),
  }).index("by_owner", ["ownerId"]),

  loans: defineTable({
    toolId: v.string(),
    toolTitle: v.string(),
    borrowerId: v.string(),
    borrowerName: v.string(),
    lenderId: v.string(),
    lenderName: v.string(),
    dueAt: v.string(),
    status: v.string(),
    createdAt: v.string(),
    reminderSentAt: v.union(v.string(), v.null()),
    lastReminderDeliveryId: v.union(v.string(), v.null()),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_tool", ["toolId"])
    .index("by_status", ["status"]),

  deliveries: defineTable({
    deliveryId: v.string(),
    kind: v.string(),
    loanId: v.union(v.string(), v.null()),
    status: v.string(),
    channel: v.string(),
    sentAt: v.string(),
    receivedAt: v.string(),
    fingerprint: v.string(),
  }).index("by_delivery_id", ["deliveryId"]),
});
