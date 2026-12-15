import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

// Documents are returned with `id` added, which is the shape lib/data/types.ts
// expects. `_id` and `_creationTime` stay for Convex's own use.

export const list = query({
  args: {},
  handler: async (ctx) => {
    const docs = await ctx.db.query("tools").collect();
    return docs.map((doc) => ({ ...doc, id: doc._id }));
  },
});

export const get = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("tools", args.id);
    if (!id) return null;
    const doc = await ctx.db.get(id);
    return doc ? { ...doc, id: doc._id } : null;
  },
});

export const create = mutation({
  args: {
    ownerId: v.string(),
    ownerName: v.string(),
    title: v.string(),
    description: v.string(),
    category: v.string(),
    neighbourhood: v.string(),
  },
  handler: async (ctx, args) => {
    const createdAt = new Date().toISOString();
    const inserted = await ctx.db.insert("tools", {
      ownerId: args.ownerId,
      ownerName: args.ownerName,
      title: args.title,
      description: args.description,
      category: args.category,
      neighbourhood: args.neighbourhood,
      available: true,
      createdAt,
    });
    const doc = await ctx.db.get(inserted);
    if (!doc) throw new Error("tool insert failed");
    return { ...doc, id: doc._id };
  },
});
