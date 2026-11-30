"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CopyIcon,
  GlobeIcon,
  Loader2Icon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { confirmDialog } from "@/components/app-dialogs";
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PageLoader } from "@/components/bar-spinner";
import { GmailMailboxCard } from "@/components/dashboard/gmail-mailbox-card";
import { SendingSetupChooser } from "@/components/sending/sending-setup-chooser";
import { SharedAddressField } from "@/components/sending/shared-address-field";
import { useCanManageWorkspace } from "@/components/protected-shell/workspace-role";
import { errorMessage, fetchJson } from "@/lib/fetch-json";
import {
  sendingSetupSkipKey,
  shouldShowSendingChooser,
} from "@/lib/send/sending-setup";

/** Past this, a load is reported as failed instead of spinning on. */
const LOAD_TIMEOUT_MS = 20_000;

type DnsRecord = {
  type: string;
  /** Full name, e.g. "mail.example.com". */
  host: string;
  /** Relative to the zone, e.g. "mail": what most registrars want. */
  relativeHost: string;
  value: string;
  priority?: number;
  purpose: string;
  group: "dkim" | "mailFrom";
};

type ConnectedDomain = {
  domain: string;
  /** The zone the customer edits at their registrar; hosts are relative to it. */
  zone: string;
  /** Whether SES knows the identity; see GET /api/domains. */
  identity?: "found" | "missing" | "unavailable";
  dkimStatus: string;
  mailFromStatus: string;
  readyToSend: boolean;
  records: DnsRecord[];
};

type DomainsState = {
  sharedFromEmail: string;
  limit: number;
  domains: ConnectedDomain[];
};

/** Which form of the host the records table shows and copies. */
type HostFormat = "short" | "full";

function shownHost(record: DnsRecord, format: HostFormat) {
  return format === "full" ? record.host : record.relativeHost;
}

/** A host name that may wrap after its dots instead of mid-label. */
function breakAtDots(name: string) {
  return name.split(".").map((label, i) => (
    <Fragment key={i}>
      {i > 0 && (
        <>
          .<wbr />
        </>
      )}
      {label}
    </Fragment>
  ));
}

/** "news" for news.example.com in the example.com zone. */
function subdomainLabel(entry: ConnectedDomain) {
  return entry.domain.slice(0, -(entry.zone.length + 1));
}

function statusBadge(sesStatus: string | undefined) {
  if (sesStatus === "SUCCESS") return <Badge>Verified</Badge>;
  if (sesStatus === "FAILED" || sesStatus === "TEMPORARY_FAILURE")
    return <Badge variant="destructive">Failed</Badge>;
  return <Badge variant="outline">Pending</Badge>;
}

type SendingSetup = {
  organizationId: string;
  hasSender: boolean;
  canManage: boolean;
  suggestedAddress: string | null;
};

function readSkipped(organizationId: string): boolean {
  try {
    return window.localStorage.getItem(sendingSetupSkipKey(organizationId)) === "1";
  } catch {
    return false;
  }
}

/**
 * A workspace that hasn't picked a way to send meets the sending-setup
 * chooser here instead of the DNS form. Everyone else, and anyone who skips
 * or finishes it, gets the page below.
 */
export default function DomainsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const forced = searchParams.get("setup") === "1";
  const returningFromGmail = searchParams.get("gmail") !== null;

  // undefined while loading; null when the check failed (show the page).
  const [setup, setSetup] = useState<(SendingSetup & { skipped: boolean }) | null | undefined>(
    undefined,
  );
  // Closed for this visit: a choice was made, or Skip for now.
  const [closed, setClosed] = useState(false);
  const [focusDomain, setFocusDomain] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchJson<SendingSetup>("/api/sending/setup", {
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    })
      .then((data) => {
        if (!cancelled) setSetup({ ...data, skipped: readSkipped(data.organizationId) });
      })
      .catch(() => {
        if (!cancelled) setSetup(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function close() {
    setClosed(true);
    if (forced) router.replace("/dashboard/domains", { scroll: false });
  }

  if (setup === undefined) return <PageLoader className="h-full" />;

  const showChooser =
    setup !== null &&
    !closed &&
    shouldShowSendingChooser({
      hasSender: setup.hasSender,
      canManage: setup.canManage,
      skipped: setup.skipped,
      forced,
      returningFromGmail,
    });

  if (!showChooser) return <DomainsOverview focusDomainInput={focusDomain} />;

  return (
    <SendingSetupChooser
      suggestedAddress={setup.suggestedAddress}
      onChooseDomain={() => {
        setFocusDomain(true);
        close();
      }}
      onAddressSaved={close}
      onSkip={() => {
        try {
          window.localStorage.setItem(sendingSetupSkipKey(setup.organizationId), "1");
        } catch {
          // Storage unavailable: it just shows again next visit.
        }
        close();
      }}
    />
  );
}

function DomainsOverview({ focusDomainInput }: { focusDomainInput: boolean }) {
  const [state, setState] = useState<DomainsState | null>(null);
  const [domainInput, setDomainInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The first load failed, so there is no list to show: the Add domain card
  // shows this with a retry instead of a spinner.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // Short hosts by default: most registrars append the domain themselves, so
  // a pasted full name ends up doubled ("mail.example.com.example.com").
  const [hostFormat, setHostFormat] = useState<HostFormat>("short");
  // Connecting and disconnecting are owner/admin actions (the API answers 403
  // to members). Members still see status, records and re-check.
  const canManage = useCanManageWorkspace();

  // Read inside load() without making it depend on state.
  const hasList = useRef(false);

  const applyResponse = useCallback((data: DomainsState & { ok: boolean }) => {
    hasList.current = true;
    setState({
      sharedFromEmail: data.sharedFromEmail,
      limit: data.limit,
      domains: data.domains ?? [],
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await fetchJson<DomainsState & { ok: boolean }>("/api/domains", {
        signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
      });
      applyResponse(data);
      setLoadError(null);
    } catch (err) {
      const message = errorMessage(err, "Could not load your domains.");
      // With a list already on screen (a re-check), keep it and say what
      // failed; with nothing loaded yet, the card shows the error + retry.
      if (hasList.current) setError(message);
      else setLoadError(message);
    }
  }, [applyResponse]);

  useEffect(() => {
    void load();
  }, [load]);

  // Arrived from the chooser's "Connect your domain": put the cursor in the
  // domain field once the form has rendered.
  const domainFieldReady = state !== null;
  useEffect(() => {
    if (focusDomainInput && domainFieldReady) {
      document.getElementById("domain-name")?.focus();
    }
  }, [focusDomainInput, domainFieldReady]);

  async function retryLoad() {
    setLoadError(null);
    await load();
  }

  async function connect() {
    setBusy("connect");
    setError(null);
    try {
      const response = await fetch("/api/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: domainInput }),
      });
      const data = await response.json();
      if (data.ok) {
        applyResponse(data);
        setDomainInput("");
      } else {
        setError(data.error ?? "Could not connect the domain.");
      }
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(null);
    }
  }

  async function check(domain: string) {
    setBusy(`check-${domain}`);
    setError(null);
    await load();
    setBusy(null);
  }

  async function remove(domain: string) {
    const ok = await confirmDialog({
      title: `Disconnect ${domain}?`,
      description:
        "Campaigns can no longer send from it until it is reconnected.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;
    setBusy(`remove-${domain}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/domains?domain=${encodeURIComponent(domain)}`,
        { method: "DELETE" },
      );
      const data = await response.json();
      if (data.ok) applyResponse(data);
      else setError(data.error ?? "Could not disconnect the domain.");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(null);
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500);
    } catch {
      // Clipboard unavailable — nothing sensible to do.
    }
  }

  function copyAllRecords(entry: ConnectedDomain) {
    const intro = [
      `DNS records for ${entry.domain}, to add in the ${entry.zone} zone.`,
      "Most registrars (GoDaddy, Namecheap, Hostinger…) add the domain automatically,",
      "so enter only the Host. Cloudflare and Route 53 accept the Host or the Full name.",
    ].join("\n");
    const records = entry.records.map((r) =>
      [
        r.purpose,
        `Type:      ${r.type}`,
        `Host:      ${r.relativeHost}`,
        `Full name: ${r.host}`,
        `Value:     ${r.value}`,
        ...(r.priority !== undefined ? [`Priority:  ${r.priority}`] : []),
        "TTL:       Auto / default",
        "Proxy:     DNS only (grey cloud) — never Proxied",
      ].join("\n"),
    );
    void copyText(`all-${entry.domain}`, [intro, ...records].join("\n\n"));
  }

  const loading = state === null && !loadError;
  const domains = state?.domains ?? [];
  const atLimit = state !== null && domains.length >= state.limit;

  return (
    <div className="flex flex-col gap-6">
      {/* The module sidebar + breadcrumb already title this page. */}
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Something went wrong</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Add domain */}
          <Card>
            <CardHeader className="flex flex-row items-start gap-4">
              <span className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <GlobeIcon className="size-5" />
              </span>
              <div>
                <CardTitle>Add domain</CardTitle>
                <CardDescription>
                  {loadError && !state
                    ? "Connect a domain you own to send branded campaign email."
                    : !canManage
                    ? "Only workspace owners and admins can connect or disconnect domains. Ask one of them to add yours."
                    : atLimit
                      ? `You've connected ${state?.limit} domains — disconnect one to add another.`
                      : `Use a domain you own to send branded campaign email. You add a few DNS records at your provider; Amazon verifies them automatically.${state ? ` Up to ${state.limit} domains.` : ""}`}
                </CardDescription>
              </div>
            </CardHeader>
            {(loading || loadError || canManage) && (
              <CardContent>
                {loadError && !state ? (
                  <Alert variant="destructive">
                    <AlertTriangleIcon />
                    <AlertTitle>Couldn&apos;t load your domains</AlertTitle>
                    <AlertDescription>
                      <p>{loadError}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        onClick={() => void retryLoad()}
                      >
                        <RefreshCwIcon data-icon="inline-start" />
                        Try again
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : loading ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2Icon className="size-4 animate-spin" />
                    Loading domains…
                  </div>
                ) : (
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="domain-name">Domain name</FieldLabel>
                      <div className="flex gap-2">
                        <Input
                          id="domain-name"
                          value={domainInput}
                          onChange={(event) => setDomainInput(event.target.value)}
                          placeholder="example.com"
                          disabled={atLimit}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && domainInput.trim())
                              void connect();
                          }}
                        />
                        <Button
                          onClick={() => void connect()}
                          disabled={busy !== null || !domainInput.trim() || atLimit}
                        >
                          {busy === "connect" ? (
                            <Loader2Icon
                              data-icon="inline-start"
                              className="animate-spin"
                            />
                          ) : (
                            <PlusIcon data-icon="inline-start" />
                          )}
                          Connect
                        </Button>
                      </div>
                      <FieldDescription>
                        The bare domain (no https://). Campaigns can send from any
                        address on it once it verifies.
                      </FieldDescription>
                    </Field>
                  </FieldGroup>
                )}
              </CardContent>
            )}
          </Card>

          {/* Connected domains */}
          {domains.map((entry) => (
            <Card key={entry.domain}>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle>{entry.domain}</CardTitle>
                  <CardDescription>
                    {entry.identity === "missing"
                      ? "Not found in SES, so campaigns can't send from it."
                      : entry.identity === "unavailable"
                        ? "Couldn't check this domain with our email provider just now."
                        : entry.readyToSend
                          ? "Verified — campaigns can send from this domain."
                          : "Add the DNS records below at your domain provider, then check verification."}
                  </CardDescription>
                </div>
                {entry.identity === "missing" ? (
                  <Badge variant="destructive">Not found in SES</Badge>
                ) : entry.identity === "unavailable" ? (
                  <Badge variant="outline">Status unknown</Badge>
                ) : entry.readyToSend ? (
                  <Badge>Verified</Badge>
                ) : (
                  <Badge variant="outline">Pending</Badge>
                )}
              </CardHeader>

              {entry.identity === "missing" || entry.identity === "unavailable" ? (
              <CardContent>
                <Alert variant={entry.identity === "missing" ? "destructive" : "default"}>
                  <AlertTriangleIcon />
                  <AlertTitle>
                    {entry.identity === "missing"
                      ? "Not found in SES: re-add or remove"
                      : "Status unavailable"}
                  </AlertTitle>
                  <AlertDescription>
                    {entry.identity === "missing"
                      ? canManage
                        ? `Our email provider has no record of ${entry.domain}. Disconnect it, then add it again to get fresh DNS records.`
                        : `Our email provider has no record of ${entry.domain}. Ask a workspace owner or admin to disconnect it and add it again.`
                      : "Your other domains are unaffected. Use Check verification to try again."}
                  </AlertDescription>
                </Alert>
              </CardContent>
              ) : (
              <CardContent className="flex flex-col gap-6">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <div className="text-xs text-muted-foreground">DKIM</div>
                    <div className="mt-1">{statusBadge(entry.dkimStatus)}</div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <div className="text-xs text-muted-foreground">MAIL FROM</div>
                    <div className="mt-1">{statusBadge(entry.mailFromStatus)}</div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <div className="text-xs text-muted-foreground">
                      Ready to send
                    </div>
                    <div className="mt-1">
                      {entry.readyToSend ? (
                        <Badge>Yes</Badge>
                      ) : (
                        <Badge variant="outline">Not yet</Badge>
                      )}
                    </div>
                  </div>
                </div>

                {entry.readyToSend ? (
                  <Alert>
                    <CheckCircle2Icon />
                    <AlertTitle>Domain verified</AlertTitle>
                    <AlertDescription>
                      Pick any address on {entry.domain} when creating a
                      campaign.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <div>
                    <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex flex-col gap-1">
                        <h2 className="text-sm font-medium">DNS records</h2>
                        <p className="text-sm">
                          Most registrars (GoDaddy, Namecheap, Hostinger…) add
                          your domain automatically, so enter only the Host
                          shown. Cloudflare and Route 53 accept either.
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {entry.zone !== entry.domain &&
                            `Add them in the ${entry.zone} zone. Hosts are relative to ${entry.zone}, which is why they end in “.${subdomainLabel(entry)}”. `}
                          Nothing existing needs to change. Every value is a
                          hostname or text — never an IP address. Leave TTL on
                          Auto/default. On Cloudflare, set each record to “DNS
                          only” (grey cloud), not Proxied.
                        </p>
                      </div>
                      <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={hostFormat}
                        onValueChange={(value) => {
                          if (value) setHostFormat(value as HostFormat);
                        }}
                        aria-label="Host format"
                        className="shrink-0"
                      >
                        <ToggleGroupItem
                          value="short"
                          className="data-[state=off]:text-muted-foreground"
                        >
                          Host
                        </ToggleGroupItem>
                        <ToggleGroupItem
                          value="full"
                          className="data-[state=off]:text-muted-foreground"
                        >
                          Full name
                        </ToggleGroupItem>
                      </ToggleGroup>
                    </div>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Type</TableHead>
                            <TableHead>
                              {hostFormat === "full" ? "Full name" : "Host"}
                            </TableHead>
                            <TableHead>Value</TableHead>
                            <TableHead>Priority</TableHead>
                            <TableHead>TTL</TableHead>
                            <TableHead>Proxy</TableHead>
                            <TableHead className="text-right">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {entry.records.map((record) => {
                            const key = `${entry.domain}-${record.type}-${record.host}`;
                            const group =
                              record.group === "dkim"
                                ? entry.dkimStatus
                                : entry.mailFromStatus;
                            return (
                              <TableRow key={key}>
                                <TableCell>{record.type}</TableCell>
                                {/* Wraps instead of truncating: the end of a DKIM
                                    host ("._domainkey") is the part people check. */}
                                <TableCell className="min-w-[17rem] max-w-[18rem] whitespace-normal font-medium">
                                  <button
                                    type="button"
                                    className="inline-flex max-w-full items-center gap-1.5 text-left hover:text-primary"
                                    onClick={() =>
                                      void copyText(
                                        `${key}-host`,
                                        shownHost(record, hostFormat),
                                      )
                                    }
                                    title={
                                      hostFormat === "full"
                                        ? "Copy full name"
                                        : `Copy host (full name: ${record.host})`
                                    }
                                  >
                                    <span>
                                      {breakAtDots(shownHost(record, hostFormat))}
                                    </span>
                                    <CopyIcon className="size-3 shrink-0" />
                                  </button>
                                  {copied === `${key}-host` && (
                                    <span className="ml-1 text-xs text-primary">
                                      Copied
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className="max-w-[260px] truncate text-muted-foreground">
                                  <button
                                    type="button"
                                    className="inline-flex max-w-full items-center gap-1.5 truncate hover:text-primary"
                                    onClick={() =>
                                      void copyText(`${key}-value`, record.value)
                                    }
                                    title="Copy value"
                                  >
                                    <span className="truncate">{record.value}</span>
                                    <CopyIcon className="size-3 shrink-0" />
                                  </button>
                                  {copied === `${key}-value` && (
                                    <span className="ml-1 text-xs text-primary">
                                      Copied
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                  {record.priority ?? "—"}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-muted-foreground">
                                  Auto
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-muted-foreground">
                                  DNS only
                                </TableCell>
                                <TableCell className="text-right">
                                  {statusBadge(group)}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4">
                      <div className="flex items-center gap-3">
                        <span className="flex size-9 items-center justify-center rounded-lg bg-background text-muted-foreground">
                          <ShieldCheckIcon className="size-4" />
                        </span>
                        <div>
                          <div className="text-sm font-medium">
                            DNS can take a little while
                          </div>
                          <p className="text-sm text-muted-foreground">
                            Records usually verify within minutes, sometimes
                            hours. Amazon re-checks automatically — come back
                            and hit “Check verification”.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
              )}

              <CardFooter className="flex-wrap justify-between gap-3">
                <div className="flex gap-2">
                  {!entry.readyToSend && entry.records.length > 0 && (
                    <Button
                      variant="outline"
                      onClick={() => copyAllRecords(entry)}
                    >
                      <CopyIcon data-icon="inline-start" />
                      {copied === `all-${entry.domain}` ? "Copied!" : "Copy records"}
                    </Button>
                  )}
                  {canManage && (
                    <Button
                      variant="outline"
                      onClick={() => void remove(entry.domain)}
                      disabled={busy !== null}
                    >
                      <Trash2Icon data-icon="inline-start" />
                      Disconnect
                    </Button>
                  )}
                </div>
                <Button
                  onClick={() => void check(entry.domain)}
                  disabled={busy !== null}
                >
                  {busy === `check-${entry.domain}` ? (
                    <Loader2Icon
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  ) : (
                    <RefreshCwIcon data-icon="inline-start" />
                  )}
                  Check verification
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Sending addresses</CardTitle>
              <CardDescription>
                Where campaigns can send from right now.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                <div className="mb-1 text-xs text-muted-foreground">
                  Your LetterStack address
                </div>
                <SharedAddressField variant="compact" />
              </div>
              {domains
                .filter((entry) => entry.readyToSend)
                .map((entry) => (
                  <div
                    key={entry.domain}
                    className="rounded-xl border border-border bg-muted/30 p-4"
                  >
                    <div className="text-xs text-muted-foreground">
                      Your domain
                    </div>
                    <div className="mt-1 truncate text-sm font-medium">
                      anything@{entry.domain}
                    </div>
                  </div>
                ))}
            </CardContent>
          </Card>

          <GmailMailboxCard />
        </div>
      </div>
    </div>
  );
}
