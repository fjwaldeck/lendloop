import Link from "next/link";
import { SignIn } from "@clerk/nextjs";
import { clerkConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  if (!clerkConfigured()) {
    return (
      <main className="shell signin">
        <h1>Local demo mode</h1>
        <p>
          Clerk keys are not set, so LendLoop runs with a fixed demo viewer instead of real sign-in.
          Add <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and <code>CLERK_SECRET_KEY</code> to your
          environment to switch over, then restart.
        </p>
        <Link className="link" href="/">
          Back to the board
        </Link>
      </main>
    );
  }

  return (
    <main className="shell signin">
      <SignIn />
    </main>
  );
}
