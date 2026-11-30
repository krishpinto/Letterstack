"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2Icon, Loader2Icon, ShieldAlertIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { errorMessage, fetchJson } from "@/lib/fetch-json";

/**
 * The workspace's own address on the shared sending domain
 * (kripsy@letterstack.site). Used in three places: Settings → Sending, where
 * it sits with the other sender defaults, the "Shared address" block on the
 * domains page, and the sending-setup chooser. It loads and saves its own
 * state through /api/sending/shared-address, so no page has to know its shape.
 */

type SharedAddressState = {
  domain: string;
  localPart: string | null;
  address: string;
  ownAddress: string | null;
  suggestion: string | null;
  nextChangeAt: string | null;
  paused: boolean;
  replyTo: string | null;
  canManage: boolean;
};

type Availability =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "ok" }
  | { kind: "bad"; message: string };

function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

export function SharedAddressField({
  variant = "settings",
  onChange,
}: {
  /**
   * "settings": always shows the editor. "compact": a summary that opens it.
   * "setup": just the editor, for the sending-setup chooser.
   */
  variant?: "settings" | "compact" | "setup";
  /** Called with the new address after a successful claim. */
  onChange?: (address: string) => void;
}) {
  const [state, setState] = useState<SharedAddressState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(variant !== "compact");
  const [availability, setAvailability] = useState<Availability>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const apply = useCallback((data: SharedAddressState) => {
    setState(data);
    setValue(data.localPart ?? data.suggestion ?? "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchJson<SharedAddressState>("/api/sending/shared-address")
      .then((data) => {
        if (!cancelled) apply(data);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error, "Could not load your address."));
      });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const unchanged = value === (state?.localPart ?? "");
  const locked = Boolean(state?.localPart && state.nextChangeAt);

  // Ask the server whether the typed name could be claimed, a moment after
  // typing stops. The server is the only judge of "taken"; the rules are
  // checked there too, so the client never needs its own copy of them.
  useEffect(() => {
    if (!state?.canManage || !editing || !value || unchanged) {
      setAvailability({ kind: "idle" });
      return;
    }
    setAvailability({ kind: "checking" });
    const timer = setTimeout(() => {
      fetchJson<{ available: boolean; error: string | null }>(
        `/api/sending/shared-address?check=${encodeURIComponent(value)}`,
      )
        .then((data) =>
          setAvailability(
            data.available ? { kind: "ok" } : { kind: "bad", message: data.error ?? "Not available." },
          ),
        )
        .catch(() => setAvailability({ kind: "idle" }));
    }, 350);
    return () => clearTimeout(timer);
  }, [value, unchanged, editing, state?.canManage]);

  async function save() {
    setSaving(true);
    setSaveError(null);
    setSavedNote(null);
    try {
      const data = await fetchJson<
        SharedAddressState & { moved?: { campaigns: number; automations: number } }
      >("/api/sending/shared-address", { method: "PUT", json: { localPart: value } });
      apply(data);
      const moved = (data.moved?.campaigns ?? 0) + (data.moved?.automations ?? 0);
      setSavedNote(
        moved > 0
          ? `Saved. ${moved} draft${moved === 1 ? "" : "s"} and automation step${moved === 1 ? "" : "s"} now send from it too.`
          : "Saved.",
      );
      if (variant === "compact") setEditing(false);
      onChange?.(data.address);
    } catch (error) {
      setSaveError(errorMessage(error, "Could not save your address."));
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return <p className="text-xs text-destructive">{loadError}</p>;
  }
  if (!state) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2Icon className="size-3.5 animate-spin" />
        Loading your address…
      </div>
    );
  }

  const summary = (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="min-w-0 truncate font-mono text-sm font-medium">{state.address}</span>
      {state.ownAddress ? (
        <Badge variant="secondary">Yours</Badge>
      ) : (
        <Badge variant="outline">Shared by all workspaces</Badge>
      )}
    </div>
  );

  const editor = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <InputGroup className="h-9 sm:max-w-sm">
          <InputGroupInput
            aria-label="Your address"
            value={value}
            onChange={(event) =>
              setValue(event.target.value.toLowerCase().replace(/[^a-z0-9.-]/g, ""))
            }
            placeholder="yourname"
            maxLength={30}
            disabled={!state.canManage || locked || saving}
            aria-invalid={availability.kind === "bad"}
            className="font-mono"
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText className="font-mono">@{state.domain}</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        {state.canManage && (
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => void save()}
              disabled={
                saving || locked || !value || unchanged || availability.kind === "bad"
              }
            >
              {saving && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
              {state.localPart ? "Change address" : "Use this address"}
            </Button>
            {variant === "compact" && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setValue(state.localPart ?? state.suggestion ?? "");
                  setSaveError(null);
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        )}
      </div>

      <div aria-live="polite" className="min-h-4 text-xs">
        {saveError ? (
          <span className="text-destructive">{saveError}</span>
        ) : availability.kind === "checking" ? (
          <span className="text-muted-foreground">Checking…</span>
        ) : availability.kind === "bad" ? (
          <span className="text-destructive">{availability.message}</span>
        ) : availability.kind === "ok" ? (
          <span className="inline-flex items-center gap-1 text-foreground">
            <CheckCircle2Icon className="size-3.5" />
            {value}@{state.domain} is available.
          </span>
        ) : savedNote ? (
          <span className="text-foreground">{savedNote}</span>
        ) : locked ? (
          <span className="text-muted-foreground">
            You can change it again on {formatDay(state.nextChangeAt!)}.
          </span>
        ) : (
          <span className="text-muted-foreground">
            3 to 30 characters: lowercase letters, numbers, dots and hyphens.
            {state.localPart ? " After a change, you wait 7 days before the next one." : ""}
          </span>
        )}
      </div>

      {!state.canManage && (
        <p className="text-xs text-muted-foreground">
          Only owners and admins can choose the workspace&apos;s address.
        </p>
      )}
    </div>
  );

  const replies = (
    <p className="text-xs text-muted-foreground">
      Nobody reads mail at {state.domain}, so replies go to{" "}
      {state.replyTo ? (
        <span className="font-medium text-foreground">{state.replyTo}</span>
      ) : (
        "your Reply-To address"
      )}
      . Change that with Default reply-to below.
    </p>
  );

  const paused = state.paused && (
    <Alert variant="destructive">
      <ShieldAlertIcon />
      <AlertDescription className="text-xs">
        Sending from {state.domain} is paused for this workspace after a campaign drew too many
        spam complaints. Send from your own domain or a connected Gmail account, or contact us
        to review it.
      </AlertDescription>
    </Alert>
  );

  if (variant === "setup") {
    return (
      <div className="flex flex-col gap-2">
        {paused}
        {editor}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className="flex flex-col gap-2">
        {summary}
        {paused}
        {editing ? (
          editor
        ) : (
          <>
            {!state.ownAddress && (
              <p className="text-xs text-muted-foreground">
                No domain? Send as{" "}
                <span className="font-mono text-foreground">
                  {(state.suggestion ?? "yourname")}@{state.domain}
                </span>{" "}
                instead of the address every workspace shares.
              </p>
            )}
            {state.canManage && (
              <div>
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                  {state.ownAddress ? "Change" : "Choose your address"}
                </Button>
              </div>
            )}
          </>
        )}
        {savedNote && !editing && <p className="text-xs text-foreground">{savedNote}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {summary}
      {paused}
      {editor}
      {replies}
    </div>
  );
}
