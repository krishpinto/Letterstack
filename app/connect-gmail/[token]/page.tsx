// The page a client opens from a "Connect your Gmail" invite link. Public:
// the client has no LetterStack account. It says who is asking and what
// LetterStack will be allowed to do, then hands over to Google's consent
// screen. See lib/send/gmail-invite.ts.

import type { Metadata } from "next";
import { CheckIcon, MailIcon, XIcon } from "lucide-react";
import { getMailboxInviteByToken } from "@/db/mailbox-invites";
import { Button } from "@/components/ui/button";
import { inviteStatus, inviteStatusMessage, parseInviteToken } from "@/lib/send/gmail-invite";
import { ConnectGmailShell } from "../connect-gmail-shell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connect your Gmail · LetterStack",
  // A private, one-time link: keep it out of search results.
  robots: { index: false, follow: false },
};

/** Read per request: this page is dynamic, so "now" is the request time. */
function statusNow(invite: Parameters<typeof inviteStatus>[0]) {
  return inviteStatus(invite, Date.now());
}

function formatDate(date: Date) {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export default async function ConnectGmailPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token: raw } = await params;
  const token = parseInviteToken(raw);
  const row = token ? await getMailboxInviteByToken(token) : null;

  if (!row || !token) {
    return (
      <ConnectGmailShell
        title="Link not valid"
        description="This link isn't valid. Check you copied all of it, or ask the person who sent it for a new one."
      />
    );
  }

  const status = statusNow(row.invite);
  if (status !== "active") {
    return (
      <ConnectGmailShell
        title={status === "used" ? "Already connected" : "This link can't be used"}
        description={inviteStatusMessage(status)}
      />
    );
  }

  const asker = row.createdByName?.trim() || "A member";
  return (
    <ConnectGmailShell
      title={`Connect your Gmail to ${row.organizationName}`}
      description={`${asker} at ${row.organizationName} asked you to connect your Gmail account, so they can send their email campaigns from your address.`}
    >
      <ul className="flex flex-col gap-2 text-sm">
        <li className="flex gap-2">
          <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span>LetterStack gets permission to send email as you, and nothing else.</span>
        </li>
        <li className="flex gap-2">
          <XIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>It can&apos;t read, search, change or delete anything in your mailbox.</span>
        </li>
        <li className="flex gap-2">
          <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span>
            You can remove access at any time from your Google Account, under
            Security, Third-party connections.
          </span>
        </li>
      </ul>

      <Button asChild className="w-full">
        {/* A plain link, not a fetch: the browser has to follow Google's redirect. */}
        <a href={`/api/senders/gmail/invite/${token}/start`}>
          <MailIcon data-icon="inline-start" />
          Continue with Google
        </a>
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        Google will ask you to choose the account and confirm. This link works
        once and expires on {formatDate(row.invite.expiresAt)}.
      </p>
    </ConnectGmailShell>
  );
}
