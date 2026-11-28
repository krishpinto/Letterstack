"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckIcon, CopyIcon, Link2Icon, Loader2Icon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage, fetchJson } from "@/lib/fetch-json";

type Invite = {
  id: string;
  label: string | null;
  createdByName: string | null;
  expiresAt: string;
  status: "active" | "used" | "expired" | "revoked";
};

type CreatedLink = { url: string; expiresAt: string; label: string | null };

function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Make an invite link. Shared by the section and a client mailbox's "New link". */
export async function createGmailInvite(label: string | null): Promise<CreatedLink> {
  const data = await fetchJson<{ url: string; invite: { expiresAt: string; label: string | null } }>(
    "/api/senders/gmail/invites",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label }),
    },
  );
  return { url: data.url, expiresAt: data.invite.expiresAt, label: data.invite.label };
}

/** A freshly made link, shown once with a copy button: it can't be shown again. */
export function CreatedInviteLink({ link }: { link: CreatedLink }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The field is selectable; copying by hand still works.
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <div className="flex gap-2">
        <Input
          readOnly
          value={link.url}
          aria-label="Invite link"
          className="h-8 font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button size="sm" variant="outline" onClick={() => void copy()} className="shrink-0">
          {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Send this to {link.label || "your client"}. It works once, until {formatDay(link.expiresAt)}.
        Copy it now: for safety it isn&apos;t shown again.
      </p>
    </div>
  );
}

/**
 * Owners and admins: invite a client to connect their own Gmail. Only the
 * owner of a Gmail account can approve Google's consent screen, so the
 * client opens a link instead. Hidden for members, who can't make links.
 */
export function GmailInvitesSection({ onChanged }: { onChanged?: () => void }) {
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [allowed, setAllowed] = useState(true);
  const [label, setLabel] = useState("");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/senders/gmail/invites");
      if (response.status === 403) {
        setAllowed(false);
        return;
      }
      const data = await response.json();
      if (data.ok) setInvites(data.invites);
    } catch {
      // Keep the last list; creating a link still works.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!allowed) return null;

  async function create() {
    setCreating(true);
    setError(null);
    try {
      setCreated(await createGmailInvite(label.trim() || null));
      setLabel("");
      await load();
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err, "Could not make a link."));
    } finally {
      setCreating(false);
    }
  }

  async function cancel(invite: Invite) {
    try {
      await fetchJson(`/api/senders/gmail/invites/${invite.id}`, { method: "DELETE" });
    } catch (err) {
      setError(errorMessage(err, "Could not cancel that link."));
    }
    await load();
  }

  const waiting = (invites ?? []).filter((invite) => invite.status === "active");

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div>
        <p className="text-sm font-medium">Send from a client&apos;s Gmail</p>
        <p className="text-xs text-muted-foreground">
          Only the owner of a Gmail account can approve it. Make a link, send
          it to them, and their account appears here once they approve. You
          send through it; they can remove access any time.
        </p>
      </div>

      {created && <CreatedInviteLink link={created} />}

      {open ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Who it's for, like Priya at Northfield"
            aria-label="Who the link is for"
            maxLength={80}
            className="h-8"
          />
          <Button size="sm" onClick={() => void create()} disabled={creating} className="shrink-0">
            {creating ? (
              <Loader2Icon data-icon="inline-start" className="animate-spin" />
            ) : (
              <Link2Icon data-icon="inline-start" />
            )}
            Make link
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="self-start" onClick={() => setOpen(true)}>
          <Link2Icon data-icon="inline-start" />
          Invite a client to connect Gmail
        </Button>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}

      {waiting.length > 0 && (
        <ul className="flex flex-col gap-2">
          {waiting.map((invite) => (
            <li
              key={invite.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border px-3 py-2 text-xs"
            >
              <span className="min-w-0 truncate text-muted-foreground">
                Waiting for{" "}
                <span className="font-medium text-foreground">{invite.label || "a client"}</span>
                {" · "}expires {formatDay(invite.expiresAt)}
              </span>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => void cancel(invite)}
                aria-label={`Cancel the link for ${invite.label || "a client"}`}
              >
                <XIcon data-icon="inline-start" />
                Cancel
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
