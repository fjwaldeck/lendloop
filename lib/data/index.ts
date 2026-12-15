import { convexUrl } from "../env";
import { createConvexStore } from "./convex-http";
import { getMemoryStore } from "./memory";
import type { Store } from "./types";

let cached: Store | null = null;

export function getStore(): Store {
  if (cached) return cached;
  const url = convexUrl();
  cached = url ? createConvexStore(url) : getMemoryStore();
  return cached;
}

export function storeMode(): "convex" | "memory" {
  return convexUrl() ? "convex" : "memory";
}

export type { Store } from "./types";
