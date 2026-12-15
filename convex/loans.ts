import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const docs = await ctx.db.query("loans").collect();
    return docs.map((doc) => ({ ...doc, id: doc._id })).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  },
});

export const get = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("loans", args.id);
    if (!id) return null;
    const doc = await ctx.db.get(id);
    return doc ? { ...doc, id: doc._id } : null;
  },
});

export const create = mutation({
  args: {
    toolId: v.string(),
    borrowerId: v.string(),
    borrowerName: v.string(),
    dueAt: v.string(),
  },
  handler: async (ctx, args) => {
    const toolId = ctx.db.normalizeId("tools", args.toolId);
    const tool = toolId ? await ctx.db.get(toolId) : null;
    if (!tool) throw new Error("tool not found");

    const inserted = await ctx.db.insert("loans", {
      toolId: args.toolId,
      toolTitle: tool.title,
      borrowerId: args.borrowerId,
      borrowerName: args.borrowerName,
      lenderId: tool.ownerId,
      lenderName: tool.ownerName,
      dueAt: args.dueAt,
      status: "requested",
      createdAt: new Date().toISOString(),
      reminderSentAt: null,
      lastReminderDeliveryId: null,
    });

    const doc = await ctx.db.get(inserted);
    if (!doc) throw new Error("loan insert failed");
    return { ...doc, id: doc._id };
  },
});

export const setStatus = mutation({
  args: {
    id: v.string(),
    status: v.union(v.literal("requested"), v.literal("lent"), v.literal("returned"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("loans", args.id);
    if (!id) return null;
    const loan = await ctx.db.get(id);
    if (!loan) return null;
    await ctx.db.patch(id, { status: args.status });
    const doc = await ctx.db.get(id);
    return doc ? { ...doc, id: doc._id } : null;
  },
});

export const markReminderSent = mutation({
  args: {
    loanId: v.string(),
    deliveryId: v.string(),
    sentAt: v.string(),
  },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("loans", args.loanId);
    if (!id) return null;
    const loan = await ctx.db.get(id);
    if (!loan) return null;

    // A second reminder for the same delivery is a no-op, not a second write.
    if (loan.lastReminderDeliveryId === args.deliveryId) {
      return { ...loan, id: loan._id };
    }

    await ctx.db.patch(id, {
      reminderSentAt: args.sentAt,
      lastReminderDeliveryId: args.deliveryId,
    });
    const doc = await ctx.db.get(id);
    return doc ? { ...doc, id: doc._id } : null;
  },
});
