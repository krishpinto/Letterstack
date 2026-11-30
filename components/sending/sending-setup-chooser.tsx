"use client";

// "How will you send your newsletters?" One plain question, then one next
// step, for a workspace that hasn't picked a way to send yet. Every choice
// hands off to a flow that already exists:
//   - own domain       → the Domains page's Add domain form
//   - LetterStack addr → SharedAddressField, embedded here
//   - Gmail            → /api/senders/gmail/connect (Google's consent screen)
// The Domains page decides when to show it (lib/send/sending-setup.ts).

import { useState } from "react";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  GlobeIcon,
  InboxIcon,
  MailIcon,
  ZapIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SharedAddressField } from "@/components/sending/shared-address-field";
import { GMAIL_BETA_NOTE, GMAIL_SENDING_BETA } from "@/lib/send/gmail-beta";
import { cn } from "@/lib/utils";

type Answer = "yes" | "no";

function OptionIcon({
  icon: Icon,
  tone = "muted",
}: {
  icon: typeof GlobeIcon;
  tone?: "primary" | "muted";
}) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl",
        tone === "primary" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

export function SendingSetupChooser({
  suggestedAddress,
  onChooseDomain,
  onAddressSaved,
  onSkip,
}: {
  /** yourclub@letterstack.site, from the workspace name. Null if none fits. */
  suggestedAddress: string | null;
  onChooseDomain: () => void;
  onAddressSaved: () => void;
  onSkip: () => void;
}) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [addressOpen, setAddressOpen] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 py-6 sm:py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <OptionIcon icon={InboxIcon} tone="primary" />
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          How will you send your newsletters?
        </h1>
        <p className="text-sm text-muted-foreground text-pretty">
          One question, and we point you to the best setup for getting into
          inboxes.
        </p>
      </div>

      <div
        role="radiogroup"
        aria-labelledby="sending-setup-question"
        className="rounded-2xl border border-border bg-card p-1.5"
      >
        <div id="sending-setup-question" className="px-3 pt-2 pb-2.5 text-sm font-medium">
          Do you have your own website domain?{" "}
          <span className="font-normal text-muted-foreground">Like yourclub.org</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(["yes", "no"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={answer === value}
              onClick={() => setAnswer(value)}
              className={cn(
                "rounded-xl border px-4 py-3 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                answer === value
                  ? "border-primary bg-primary/5 font-medium"
                  : "border-border hover:bg-muted/40",
              )}
            >
              {value === "yes" ? "Yes, we have one" : "No, not yet"}
            </button>
          ))}
        </div>
      </div>

      {answer === "yes" && (
        <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center gap-2 font-medium">
            <GlobeIcon className="size-4 text-primary" />
            Send from your own domain
            <Badge>Recommended</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Your email comes from you (news@yourclub.org) and lands in the inbox
            more often. You copy a few settings into your domain provider, and we
            check them for you.
          </p>
          <Button className="w-full" onClick={onChooseDomain}>
            Connect your domain
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
        </div>
      )}

      {answer === "no" && (
        <div className="flex flex-col gap-2">
          <div className="rounded-2xl border border-border bg-card">
            <button
              type="button"
              aria-expanded={addressOpen}
              onClick={() => setAddressOpen((open) => !open)}
              className="flex w-full items-center gap-3 rounded-2xl p-4 text-left outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <OptionIcon icon={ZapIcon} tone="primary" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                  <span className="min-w-0">
                    {suggestedAddress ? (
                      <>
                        Use {suggestedAddress.split("@")[0]}
                        {/* On a phone, wrap the long address at the @. */}
                        <wbr />@{suggestedAddress.split("@")[1]}
                      </>
                    ) : (
                      "Use a LetterStack address"
                    )}
                  </span>
                  <Badge variant="secondary">Ready now</Badge>
                </span>
                <span className="block text-sm text-muted-foreground">
                  Start sending straight away. Nothing to set up.
                </span>
              </span>
              <ChevronDownIcon
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform",
                  addressOpen && "rotate-180",
                )}
              />
            </button>
            {addressOpen && (
              <div className="border-t border-border px-4 pt-3 pb-2">
                <p className="mb-2 text-xs text-muted-foreground">
                  Pick the name before the @. You can change it later.
                </p>
                <SharedAddressField variant="setup" onChange={onAddressSaved} />
              </div>
            )}
          </div>

          <a
            href="/api/senders/gmail/connect"
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <OptionIcon icon={MailIcon} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                Send from your Gmail
                {GMAIL_SENDING_BETA && <Badge variant="outline">Beta</Badge>}
              </span>
              <span className="block text-sm text-muted-foreground">
                Up to about 500 a day (2,000 on Google Workspace).
                {GMAIL_SENDING_BETA ? ` ${GMAIL_BETA_NOTE}` : ""}
              </span>
            </span>
            <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </a>
        </div>
      )}

      <button
        type="button"
        onClick={onSkip}
        className="mx-auto text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        Skip for now and see all sending options
      </button>
    </div>
  );
}
