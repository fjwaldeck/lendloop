import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkConfigured, clerkPublishableKey } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: "LendLoop",
  description: "A neighbourhood tool-lending board with signed n8n lending reminders.",
};

// Clerk is only mounted when both keys are present. Without them the app runs
// with the documented local viewer, and every page still renders.
export default function RootLayout({ children }: { children: ReactNode }) {
  const document = (
    <html lang="en">
      <body>{children}</body>
    </html>
  );

  if (!clerkConfigured()) return document;
  return <ClerkProvider publishableKey={clerkPublishableKey()}>{document}</ClerkProvider>;
}
