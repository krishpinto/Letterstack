// Where the invite flow ends: the client's Gmail is connected, or it
// isn't and this says why. Public, like the page the link opens.

import type { Metadata } from "next";
import { ConnectGmailShell } from "../connect-gmail-shell";

export const metadata: Metadata = {
  title: "Connect your Gmail · LetterStack",
  robots: { index: false, follow: false },
};

export default async function ConnectGmailDonePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; message?: string }>;
}) {
  const { status, message } = await searchParams;

  if (status === "connected") {
    return (
      <ConnectGmailShell
        title="Your Gmail is connected"
        description="You're all set. We sent a short confirmation to your inbox. You can close this tab; there's nothing else to do."
      />
    );
  }

  return (
    <ConnectGmailShell
      title="Gmail wasn't connected"
      // The message is ours, set by the callback; React escapes it.
      description={
        message?.slice(0, 300) ||
        "Something went wrong. Open the link you were sent and try again."
      }
    />
  );
}
