"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  Loader2Icon,
  MailIcon,
  Trash2Icon,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { confirmDialog } from "@/components/app-dialogs";
import {
  CreatedInviteLink,
  createGmailInvite,
  GmailInvitesSection,
} from "@/components/dashboard/gmail-invites-section";
import { errorMessage, fetchJson } from "@/lib/fetch-json";
import { GMAIL_BETA_NOTE, GMAIL_SENDING_BETA } from "@/lib/send/gmail-beta";

type Mailbox = {
  id: string;
  email: string;
  displayName: string | null;
  status: "active" | "error" | "revoked";
  lastError: string | null;
  /** The cap in force: the plan's or Gmail's, whichever is lower. */
  dailyLimit: number;
  limitSetBy?: "plan" | "provider";
  sentToday: number;
  /** When the 24-hour window ends. Null when nothing was sent in it. */
  resetsAt?: string | null;
  /** "invite": a client connected it through a link you made. */
  connectedVia?: "member" | "invite";
};

function formatResetTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Self-fetching, same pattern as the admin panels elsewhere in the app —
 * independent load/refresh cycle rather than folded into the domains
 * page's own /api/domains fetch, since this is a genuinely separate
 * resource (a per-user Gmail connection, not an org-wide domain).
 */
export function GmailMailboxCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mailboxes, setMailboxes] = useState<Mailbox[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // A reconnect link just made for a client's mailbox, shown under it once.
  const [reconnectLink, setReconnectLink] = useState<{
    mailboxId: string;
    link: Awaited<ReturnType<typeof createGmailInvite>>;
  } | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  // Set when the list couldn't be read; replaces the spinner with a retry.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [callbackNotice, setCallbackNotice] = useState<
    { status: "connected" | "error"; message?: string } | null
  >(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchJson<{ mailboxes: Mailbox[] }>(
        "/api/senders/gmail/mailboxes",
        { signal: AbortSignal.timeout(20_000) },
      );
      setMailboxes(data.mailboxes);
      setLoadError(null);
    } catch (err) {
      // Keep the last snapshot if there is one; either way, say it failed.
      setLoadError(errorMessage(err, "Could not load your Gmail account."));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Read the connect-flow's redirect result once, then strip it from the
  // URL so a refresh doesn't re-show a stale notice.
  useEffect(() => {
    const gmail = searchParams.get("gmail");
    if (gmail === "connected" || gmail === "error") {
      setCallbackNotice({
        status: gmail,
        message: searchParams.get("gmail_error") ?? undefined,
      });
      router.replace("/dashboard/domains", { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function connect() {
    window.location.href = "/api/senders/gmail/connect";
  }

  // A client's mailbox can only be reconnected by the client: make them a
  // new link rather than starting Google's flow as yourself.
  async function newClientLink(mailbox: Mailbox) {
    setBusy(mailbox.id);
    setLinkError(null);
    try {
      setReconnectLink({ mailboxId: mailbox.id, link: await createGmailInvite(mailbox.email) });
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Could not make a link.");
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(mailbox: Mailbox) {
    const ok = await confirmDialog({
      title: `Disconnect ${mailbox.email}?`,
      description: "Campaigns can no longer send through it until it's reconnected.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;

    setBusy(mailbox.id);
    try {
      await fetch(`/api/senders/gmail/mailboxes/${mailbox.id}`, { method: "DELETE" });
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start gap-4">
        <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <MailIcon className="size-5" />
        </span>
        <div>
          <CardTitle className="flex items-center gap-2">
            Gmail account
            {GMAIL_SENDING_BETA && <Badge variant="outline">Beta</Badge>}
          </CardTitle>
          <CardDescription>
            No domain to verify? Connect your own Gmail account and send from
            it instead — same editor, same campaigns, sent as a real Gmail
            message.
            {GMAIL_SENDING_BETA ? ` ${GMAIL_BETA_NOTE}` : ""}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {callbackNotice?.status === "connected" && (
          <Alert>
            <CheckCircle2Icon />
            <AlertTitle>Gmail connected</AlertTitle>
            <AlertDescription>
              You can pick it as a sender the next time you send a campaign.
            </AlertDescription>
          </Alert>
        )}
        {callbackNotice?.status === "error" && (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>Couldn&apos;t connect Gmail</AlertTitle>
            <AlertDescription>
              {callbackNotice.message || "Something went wrong. Try again."}
            </AlertDescription>
          </Alert>
        )}

        {loadError && (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>Couldn&apos;t load your Gmail account</AlertTitle>
            <AlertDescription>
              <p>{loadError}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => {
                  setLoadError(null);
                  void load();
                }}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {mailboxes === null ? (
          loadError ? null : (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" />
              Loading…
            </div>
          )
        ) : mailboxes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Not connected yet. Only you can send through a Gmail account you
            connect — it isn&apos;t shared with teammates, the way a
            verified domain is.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {mailboxes.map((mailbox) => (
              <div
                key={mailbox.id}
                className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium">
                    {mailbox.email}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {mailbox.connectedVia === "invite" && (
                      <Badge variant="outline">Client</Badge>
                    )}
                    {mailbox.status === "active" && <Badge>Connected</Badge>}
                  {mailbox.status === "error" && (
                    <Badge variant="destructive">Needs reconnect</Badge>
                  )}
                  {mailbox.status === "revoked" && (
                    <Badge variant="outline">Disconnected</Badge>
                  )}
                  </span>
                </div>

                {mailbox.status === "active" && (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Sent in the last 24 hours</span>
                      <span className="tabular-nums">
                        {mailbox.sentToday.toLocaleString()} / {mailbox.dailyLimit.toLocaleString()}
                      </span>
                    </div>
                    <Progress
                      value={Math.min(
                        100,
                        (mailbox.sentToday / Math.max(1, mailbox.dailyLimit)) * 100,
                      )}
                      className="h-1.5"
                    />
                    <p className="text-xs text-muted-foreground">
                      {mailbox.limitSetBy === "plan"
                        ? `The Free plan sends ${mailbox.dailyLimit.toLocaleString()} a day through Gmail. Paid plans go up to Gmail's own limit.`
                        : `${mailbox.dailyLimit.toLocaleString()} a day keeps you just under Gmail's own limit, so your own mail still goes out.`}
                      {mailbox.resetsAt && ` Full allowance again ${formatResetTime(mailbox.resetsAt)}.`}
                    </p>
                  </div>
                )}

                {mailbox.status === "error" && (
                  <p className="text-xs text-muted-foreground">
                    {mailbox.lastError ||
                      "Gmail access needs to be reconnected before this can send again."}
                  </p>
                )}

                <div className="flex gap-2">
                  {mailbox.status !== "active" &&
                    (mailbox.connectedVia === "invite" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() => void newClientLink(mailbox)}
                      >
                        Make a reconnect link
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={connect}>
                        Reconnect
                      </Button>
                    ))}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => void disconnect(mailbox)}
                  >
                    {busy === mailbox.id ? (
                      <Loader2Icon data-icon="inline-start" className="animate-spin" />
                    ) : (
                      <Trash2Icon data-icon="inline-start" />
                    )}
                    Disconnect
                  </Button>
                </div>
                {reconnectLink?.mailboxId === mailbox.id && (
                  <CreatedInviteLink link={reconnectLink.link} />
                )}
              </div>
            ))}
            {linkError && <p className="text-xs text-destructive">{linkError}</p>}
          </div>
        )}
        <GmailInvitesSection onChanged={() => void load()} />
      </CardContent>
      <CardFooter>
        <Button variant="outline" className="w-full" onClick={connect}>
          <MailIcon data-icon="inline-start" />
          {mailboxes && mailboxes.length > 0 ? "Connect another Gmail account" : "Connect Gmail"}
        </Button>
      </CardFooter>
    </Card>
  );
}
