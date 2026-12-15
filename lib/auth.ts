import { clerkConfigured } from "./env";

export interface Viewer {
  id: string;
  name: string;
}

/** The local stand-in: one fixed neighbour, used when Clerk is not configured. */
export const DEMO_VIEWER: Viewer = { id: "demo-ada", name: "Ada" };

export function authMode(): "clerk" | "demo" {
  return clerkConfigured() ? "clerk" : "demo";
}

/**
 * Identity comes from Clerk when both keys are set, and from the demo viewer
 * otherwise. Ownership checks in the server actions compare against `id`, so the
 * rules are the same either way.
 */
export async function getViewer(): Promise<Viewer | null> {
  if (!clerkConfigured()) return DEMO_VIEWER;

  const { auth, currentUser } = await import("@clerk/nextjs/server");
  const session = await auth();
  if (!session.userId) return null;

  const user = await currentUser();
  const name =
    user?.firstName ?? user?.username ?? user?.primaryEmailAddress?.emailAddress ?? "Neighbour";

  return { id: session.userId, name };
}
