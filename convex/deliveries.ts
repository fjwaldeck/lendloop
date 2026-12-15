import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

const recordValidator = v.object({
  deliveryId: v.string(),
  kind: v.string(),
  loanId: v.union(v.string(), v.null()),
  status: v.string(),
  channel: v.string(),
  sentAt: v.string(),
  receivedAt: v.string(),
  fingerprint: v.string(),
});

/**
 * Insert-if-absent. Convex mutations are serialisable, so two concurrent
 * deliveries with the same id cannot both be created: one gets `created: true`
 * and the other receives the stored record. That is the whole idempotency
 * guarantee, held in the database rather than in application memory.
 */
export const claim = mutation({
  args: { record: recordValidator },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("deliveries")
      .withIndex("by_delivery_id", (q) => q.eq("deliveryId", args.record.deliveryId))
      .first();

    if (existing) {
      return { created: false, existing };
    }

    await ctx.db.insert("deliveries", args.record);
    return { created: true, existing: args.record };
  },
});

export const recent = query({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const limit = Math.min(Math.max(Math.floor(args.limit), 1), 50);
    const docs = await ctx.db.query("deliveries").order("desc").take(limit);
    return docs.map((doc) => ({ ...doc, id: doc._id }));
  },
});
