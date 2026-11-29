"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  BarChart2Icon,
  CalendarClockIcon,
  CalendarIcon,
  CircleAlertIcon,
  Edit3Icon,
  FlaskConicalIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  SendIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UploadIcon,
  UserPlusIcon,
} from "lucide-react";

import { confirmDialog } from "@/components/app-dialogs";
import { ErrorState, useAsyncData } from "@/components/data-state";
import { toast } from "@/components/toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Card, CardContent } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/coss-dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  STORAGE_KEY,
  allBlocks,
  upgradeDocument,
  type StoredEmailDocument,
} from "@/lib/email/document";
import { PREBUILT_TEMPLATES, blankDocument, findPrebuiltTemplate } from "@/lib/email/templates";
import {
  GMAIL_CLIP_BYTES,
  GMAIL_CLIP_MESSAGE,
  formatKb,
  estimateSentBytes,
  gmailClipRisk,
} from "@/lib/email/size";
import { ApiError, errorMessage, fetchJson } from "@/lib/fetch-json";
import { describeGmailSchedule, estimateGmailSchedule } from "@/lib/send/gmail-schedule";
import { cn } from "@/lib/utils";
import { ImportWizard } from "../../contacts/import-wizard";
import {
  ConfirmSendDialog,
  formatWithTimeZone,
  type SendIntent,
} from "./confirm-send-dialog";
import { SendTestDialog, testSentKey } from "./send-test-dialog";
import { ChecklistRow, StaticRow } from "./checklist-row";
import { STALL_THRESHOLD_MS, trackStall, type StallTracker } from "./stall";

// ─── Types ────────────────────────────────────────────────────────────────────

export type CampaignData = {
  id: string;
  organizationId?: string;
  name: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  replyTo?: string | null;
  senderType?: string;
  status: string;
  scheduledAt?: string | null;
  /** Set by the send pipeline when status is "failed". */
  failureReason?: string | null;
  /** Why a sending Gmail campaign is paused. See db/schema.ts campaigns. */
  holdReason?: "reconnect" | "quota" | "daily_cap" | null;
  holdUntil?: string | null;
  /** The connected Gmail account, for a Gmail campaign. */
  mailbox?: { email: string; status: string; dailyLimit?: number | null } | null;
  htmlSnapshot: string;
  document: StoredEmailDocument | null;
};

const RECIPIENT_PAGE_SIZE = 50;

/** A connected Gmail account, as /api/senders/gmail/mailboxes returns it. */
type SenderMailbox = {
  id: string;
  email: string;
  status: string;
  /** The cap in force today: the plan's or Gmail's, whichever is lower. */
  dailyLimit?: number;
  sentToday?: number;
};

/** How a send of `recipients` through this mailbox will go out, in one sentence. */
function gmailScheduleText(
  mailbox: SenderMailbox | undefined,
  recipients: number,
  scheduled: boolean,
): string | null {
  if (!mailbox?.dailyLimit) return null;
  const remainingToday = scheduled
    ? mailbox.dailyLimit
    : Math.max(0, mailbox.dailyLimit - (mailbox.sentToday ?? 0));
  return describeGmailSchedule(
    estimateGmailSchedule({ recipients, dailyLimit: mailbox.dailyLimit, remainingToday }),
    { scheduled },
  );
}

// datetime-local inputs want local wall-clock time, not the UTC ISO string.
function toLocalInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Every 30 minutes, labelled in 12-hour time ("9:30 AM").
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const hours = Math.floor(i / 2);
  const minutes = i % 2 === 0 ? 0 : 30;
  const value = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  const label = new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(
    undefined,
    { hour: "numeric", minute: "2-digit" },
  );
  return { value, label };
});

function formatScheduleTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

type SectionKey = "to" | "from" | "subject" | "sendtime";
type ChecklistKey = SectionKey | "content";
const checklistOrder: ChecklistKey[] = [
  "to",
  "from",
  "subject",
  "sendtime",
  "content",
];

type CampaignRecipient = {
  id: string;
  email: string;
  name: string | null;
  status: string;
  sentAt: string | null;
  error: string | null;
};

type ProgressState = {
  total: number;
  sent: number;
  failed: number;
  pending: number;
  /** Claimed by a worker but not finished yet, if the server reports it. */
  sending?: number;
};

// ─── Main Component ───────────────────────────────────────────────────────────

export function CampaignDetail({
  campaign: initial,
  onRefresh,
}: {
  campaign: CampaignData;
  onRefresh: () => void;
}) {
  const router = useRouter();
  const isDraft = initial.status === "draft";
  const isScheduled = initial.status === "scheduled";
  // Scheduled campaigns stay editable: the snapshot is read at fire time.
  const isEditable = isDraft || isScheduled;
  const initialRef = useRef(initial);

  // The audience can only change while the campaign is a draft; the
  // recipients routes refuse edits once it is scheduled.
  const canEditAudience = isDraft;

  const [campaign, setCampaign] = useState<CampaignData>(initial);
  const [open, setOpen] = useState<SectionKey | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A synchronous guard: two clicks in the same frame both see sending ===
  // false, so state alone can't stop a double dispatch.
  const actionLockRef = useRef(false);

  // Send confirmation + test send
  const [confirmIntent, setConfirmIntent] = useState<SendIntent | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [testSent, setTestSent] = useState(false);
  useEffect(() => {
    try {
      setTestSent(localStorage.getItem(testSentKey(initial.id)) === "1");
    } catch {
      // Storage unavailable: the checklist just won't remember the test.
    }
  }, [initial.id]);

  // Small screens show either the checklist or the preview.
  const [mobileView, setMobileView] = useState<"checklist" | "preview">(
    "checklist",
  );

  // Send-time state
  const [sendMode, setSendMode] = useState<"now" | "schedule">(
    initial.status === "scheduled" ? "schedule" : "now",
  );
  const [scheduleAt, setScheduleAt] = useState(() =>
    initial.scheduledAt ? toLocalInputValue(new Date(initial.scheduledAt)) : "",
  );
  const [scheduling, setScheduling] = useState(false);
  const [cancelingSchedule, setCancelingSchedule] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);

  // scheduleAt ("YYYY-MM-DDTHH:mm", local) split into its two picker halves.
  const scheduleDate = scheduleAt
    ? new Date(`${scheduleAt.slice(0, 10)}T00:00`)
    : undefined;
  const scheduleTime = scheduleAt ? scheduleAt.slice(11, 16) : "";

  function setSchedulePart(day: Date | undefined, time: string) {
    if (!day) {
      setScheduleAt("");
      return;
    }
    const pad = (n: number) => String(n).padStart(2, "0");
    const datePart = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    setScheduleAt(`${datePart}T${time || "09:00"}`);
  }

  // Editable field state
  const [fromName, setFromName] = useState(initial.fromName);
  const [subject, setSubject] = useState(initial.subject);
  const [previewText, setPreviewText] = useState(
    initial.document?.settings.previewText ?? "",
  );
  const [savingSection, setSavingSection] = useState<SectionKey | null>(null);
  const [sharedFromEmail, setSharedFromEmail] = useState("");
  const [sharedFromIsOwn, setSharedFromIsOwn] = useState(false);
  const [senderDomains, setSenderDomains] = useState<
    { domain: string; readyToSend: boolean }[]
  >([]);
  const [mailboxes, setMailboxes] = useState<SenderMailbox[]>([]);
  // "shared", one of the connected domain names, or `mailbox:<id>`.
  const [senderSource, setSenderSource] = useState("shared");
  const [customLocal, setCustomLocal] = useState("");
  const [replyTo, setReplyTo] = useState(initial.replyTo ?? "");
  const [reusing, setReusing] = useState(false);

  // Audience state
  const [audienceEmail, setAudienceEmail] = useState("");
  const [audienceName, setAudienceName] = useState("");
  const [audienceError, setAudienceError] = useState<string | null>(null);
  const [audienceSaving, setAudienceSaving] = useState(false);
  const [audienceImporting, setAudienceImporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // Folder-first audience picking: the org's folders + who's in them, so the
  // "To" step leads with "add everyone in this folder" instead of one-at-a-time.
  const [folders, setFolders] = useState<{ id: string; name: string }[]>([]);
  const [folderCounts, setFolderCounts] = useState<Record<string, number>>({});
  const [orgAudienceCount, setOrgAudienceCount] = useState(0);
  const [foldersError, setFoldersError] = useState<string | null>(null);
  const [selectedFolders, setSelectedFolders] = useState<Set<string>>(new Set());
  // "Everyone in your audience" ticked: the one Add button adds everyone and
  // the folder boxes are disabled.
  const [everyoneSelected, setEveryoneSelected] = useState(false);
  const [addOneOpen, setAddOneOpen] = useState(false);

  // "On this campaign" list: search + paging over the full recipient list.
  const [recipientQuery, setRecipientQuery] = useState("");
  const [recipientPage, setRecipientPage] = useState(1);
  const [removingAll, setRemovingAll] = useState(false);

  const [sendersError, setSendersError] = useState<string | null>(null);

  // Send progress (non-draft only)
  const [progress, setProgress] = useState<ProgressState | null>(null);

  // Switch-template dialog (draft only)
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchTemplateId, setSwitchTemplateId] = useState("blank");
  const [switching, setSwitching] = useState(false);
  const [savedTemplates, setSavedTemplates] = useState<
    { id: string; name: string }[]
  >([]);

  useEffect(() => {
    if (!switchOpen) return;
    fetchJson<{ templates?: { id: string; name: string }[] }>("/api/templates")
      .then((data) => {
        setSavedTemplates(
          (data.templates ?? []).map((t) => ({ id: t.id, name: t.name })),
        );
      })
      .catch((err) => {
        toast.error("Couldn't load your saved templates", {
          description: errorMessage(err),
        });
      });
  }, [switchOpen]);

  // Sync if parent re-fetches and passes a new campaign prop
  useEffect(() => {
    // A send/schedule that succeeded keeps its button disabled until the
    // refreshed campaign arrives here, so it can't be clicked twice.
    setSending(false);
    actionLockRef.current = false;
    setCampaign(initial);
    setFromName(initial.fromName);
    setSubject(initial.subject);
    setReplyTo(initial.replyTo ?? "");
    setPreviewText(initial.document?.settings.previewText ?? "");
    setSendMode(initial.status === "scheduled" ? "schedule" : "now");
    setScheduleAt(
      initial.scheduledAt ? toLocalInputValue(new Date(initial.scheduledAt)) : "",
    );
  }, [initial]);

  // Load recipients. A failed load is an error with a retry, never an
  // empty list, which would read as "this campaign has no audience".
  const audience = useAsyncData(
    () =>
      fetchJson<{ recipients: CampaignRecipient[] }>(
        `/api/campaigns/${initial.id}/recipients`,
      ).then((data) => data.recipients),
    [initial.id],
  );
  const recipients = useMemo(() => audience.data ?? [], [audience.data]);
  const recipientCount = audience.data ? audience.data.length : null;
  const audienceLoadError =
    audience.status === "error" && !audience.data ? audience.error : null;
  const loadAudience = audience.reload;

  const filteredRecipients = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter((r) =>
      `${r.name ?? ""} ${r.email}`.toLowerCase().includes(q),
    );
  }, [recipients, recipientQuery]);
  const recipientPageCount = Math.max(
    1,
    Math.ceil(filteredRecipients.length / RECIPIENT_PAGE_SIZE),
  );
  const safeRecipientPage = Math.min(recipientPage, recipientPageCount);
  const recipientPageStart = (safeRecipientPage - 1) * RECIPIENT_PAGE_SIZE;
  const recipientPageItems = filteredRecipients.slice(
    recipientPageStart,
    recipientPageStart + RECIPIENT_PAGE_SIZE,
  );

  // Load the sender addresses this org can use (shared + verified custom
  // domains + this user's own connected Gmail accounts), and reflect the
  // campaign's current From address in the picker.
  useEffect(() => {
    Promise.allSettled([
      fetchJson<{
        domains?: { domain: string; readyToSend: boolean }[];
      }>("/api/domains"),
      fetchJson<{ mailboxes?: SenderMailbox[] }>(
        "/api/senders/gmail/mailboxes",
      ),
      // Separate from /api/domains, which fails as a whole when one SES
      // lookup does; the shared address needs no SES lookup.
      fetchJson<{ address?: string; ownAddress?: string | null }>(
        "/api/sending/shared-address",
      ),
    ])
      .then(([domainsResult, mailboxesResult, sharedResult]) => {
        const current = initialRef.current.fromEmail;
        const at = current.lastIndexOf("@");

        let list: { domain: string; readyToSend: boolean }[] = [];
        if (domainsResult.status === "fulfilled") {
          list = domainsResult.value.domains ?? [];
          setSenderDomains(list);
        }

        if (sharedResult.status === "fulfilled") {
          setSharedFromEmail(sharedResult.value.address ?? "");
          setSharedFromIsOwn(Boolean(sharedResult.value.ownAddress));
        }

        let mailboxList: SenderMailbox[] = [];
        if (mailboxesResult.status === "fulfilled") {
          mailboxList = (mailboxesResult.value.mailboxes ?? []).filter(
            (m) => m.status === "active",
          );
          setMailboxes(mailboxList);
        }

        const failed = [domainsResult, mailboxesResult, sharedResult].find(
          (result) => result.status === "rejected",
        );
        setSendersError(
          failed && failed.status === "rejected"
            ? `Some sending addresses couldn't be loaded: ${errorMessage(failed.reason)}`
            : null,
        );

        const mailboxMatch = mailboxList.find(
          (m) => m.email.toLowerCase() === current.toLowerCase(),
        );
        const domainMatch = list.find(
          (entry) => entry.domain === (at > 0 ? current.slice(at + 1) : ""),
        );
        if (mailboxMatch) {
          setSenderSource(`mailbox:${mailboxMatch.id}`);
        } else if (domainMatch) {
          setSenderSource(domainMatch.domain);
          setCustomLocal(current.slice(0, at));
        } else {
          setSenderSource("shared");
        }
      })
      .catch(() => {});
  }, []);

  // Poll send progress once the campaign is actually sending. Also tracks how
  // long sent+failed has gone unchanged: a batch whose QStash retries all
  // failed leaves its recipients "pending" forever with no further updates,
  // and that staleness is the only client-side signal that a send has
  // actually stalled rather than just being slow. See ./stall.ts for why the
  // threshold is minutes, not seconds.
  const [stalled, setStalled] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const stallRef = useRef<StallTracker>(null);
  // Bumped after a resume so polling restarts even if it had stopped.
  const [pollKey, setPollKey] = useState(0);

  useEffect(() => {
    if (isEditable) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;

    async function poll() {
      try {
        const data = await fetchJson<{
          campaign: Partial<CampaignData>;
          progress: ProgressState;
        }>(`/api/campaigns/${initial.id}/progress`);
        if (!alive) return;
        failures = 0;
        setPollError(null);
        setCampaign((c) => ({ ...c, ...data.campaign }));
        setProgress(data.progress);

        const remaining = data.progress.pending + (data.progress.sending ?? 0);
        const next = trackStall(
          stallRef.current,
          { sent: data.progress.sent, failed: data.progress.failed, pending: remaining },
          Date.now(),
        );
        stallRef.current = next.tracker;
        setStalled(next.stalled);

        // A failed campaign won't move again; anything else with recipients
        // still outstanding keeps being watched.
        if (remaining > 0 && data.campaign.status !== "failed") {
          timer = setTimeout(poll, 3000);
        }
      } catch (err) {
        if (!alive) return;
        // Keep trying with backoff. A dropped request must not freeze the
        // progress bar at whatever it last showed.
        failures += 1;
        setPollError(errorMessage(err));
        timer = setTimeout(poll, Math.min(30_000, 3000 * 2 ** failures));
      }
    }

    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [initial.id, isEditable, pollKey]);

  // ─── Derived state ──────────────────────────────────────────────────────────

  const hasDoc = Boolean(campaign.document);
  // About what Gmail receives once click tracking has rewritten the links.
  const htmlBytes = useMemo(
    () => estimateSentBytes(campaign.htmlSnapshot),
    [campaign.htmlSnapshot],
  );
  const clipRisk = gmailClipRisk(htmlBytes);
  const hasContent = campaign.htmlSnapshot.trim().length > 0;
  const hasUnsubscribe = campaign.htmlSnapshot.includes("{{unsubscribe_url}}");

  // The five required checklist items, in display order. The test email is
  // recommended only: it has its own card and never counts here.
  const ready: Record<ChecklistKey, boolean> = {
    to: (recipientCount ?? 0) > 0,
    from: Boolean(campaign.fromName.trim() && campaign.fromEmail.trim()),
    subject: Boolean(campaign.subject.trim()),
    sendtime: sendMode === "now" || Boolean(scheduleAt),
    // Content is only done when there is an email and it can be unsubscribed from.
    content: hasContent && hasUnsubscribe,
  };
  // Send time is checked separately: the schedule button also needs a date.
  const canSend = ready.to && ready.from && ready.subject && ready.content;
  const doneCount = checklistOrder.filter((key) => ready[key]).length;
  const totalItems = checklistOrder.length;
  const viaGmail =
    campaign.senderType === "mailbox" ||
    senderSource.startsWith("mailbox:");
  const selectedMailbox = mailboxes.find((m) => senderSource === `mailbox:${m.id}`);

  // Progress derived values
  const progressTotal = progress?.total ?? 0;
  const progressSent = progress?.sent ?? 0;
  const progressFailed = progress?.failed ?? 0;
  const progressDone = progressSent + progressFailed;
  const progressRemaining = (progress?.pending ?? 0) + (progress?.sending ?? 0);
  const progressPct =
    progressTotal > 0 ? Math.round((progressDone / progressTotal) * 100) : 0;
  const isFailed = campaign.status === "failed";
  const isFinished =
    !isEditable && !isFailed && progressTotal > 0 && progressRemaining === 0;

  // ─── Handlers ───────────────────────────────────────────────────────────────

  async function saveSection(
    key: SectionKey,
    mutate: (doc: StoredEmailDocument) => void,
    extra: Record<string, unknown> = {},
  ) {
    if (!campaign.document) return;
    setSavingSection(key);
    setError(null);
    try {
      // Start from the stored design, not the copy this page loaded. The
      // editor (often open in another tab) saves the whole document, so
      // patching the page's copy would put back an older design and lose
      // those edits. Only the fields this section owns are changed.
      const latest = await fetchJson<{ campaign: CampaignData }>(
        `/api/campaigns/${campaign.id}`,
      );
      const base = latest.campaign.document ?? campaign.document;
      const nextDoc: StoredEmailDocument = JSON.parse(JSON.stringify(base));
      mutate(nextDoc);
      const data = await fetchJson<{ campaign: CampaignData }>(
        `/api/campaigns/${campaign.id}`,
        { method: "PATCH", json: { document: nextDoc, ...extra } },
      );
      setCampaign(data.campaign);
      setOpen(null);
    } catch (saveError) {
      setError(errorMessage(saveError, "Could not save."));
    } finally {
      setSavingSection(null);
    }
  }

  async function saveFrom() {
    if (!campaign.document) return;
    const selectedMailbox = mailboxes.find(
      (m) => senderSource === `mailbox:${m.id}`,
    );
    const fromEmail = selectedMailbox
      ? selectedMailbox.email
      : senderSource !== "shared"
        ? `${customLocal.trim() || "hello"}@${senderSource}`
        : sharedFromEmail;
    // senderType/mailboxId aren't sent: the PATCH route derives them itself
    // from fromEmail (matching it against verified domains and this user's
    // mailboxes), same as it always has for shared vs. domain. Keeps the
    // server, not the client, as the source of truth for what a From
    // address actually resolves to.
    await saveSection(
      "from",
      (doc) => {
        doc.fromName = fromName.trim();
        doc.fromEmail = fromEmail;
      },
      { fromEmail, replyTo: replyTo.trim() || null },
    );
  }

  async function switchTemplate() {
    setSwitching(true);
    setError(null);
    try {
      // Build the replacement design from the chosen starting point.
      let doc: StoredEmailDocument | null = null;
      const prebuilt = findPrebuiltTemplate(switchTemplateId);
      if (prebuilt) {
        doc = prebuilt.build();
      } else if (switchTemplateId === "blank") {
        doc = blankDocument();
      } else {
        const data = await fetchJson<{ template?: { document?: StoredEmailDocument } }>(
          `/api/templates/${switchTemplateId}`,
        );
        if (data.template?.document) {
          doc = JSON.parse(JSON.stringify(data.template.document));
        }
      }
      if (!doc) {
        setError("That template has no design to use.");
        return;
      }

      // The design changes; the campaign's identity fields stay.
      doc.name = campaign.name;
      if (campaign.subject) doc.subject = campaign.subject;
      if (campaign.fromName) doc.fromName = campaign.fromName;
      doc.fromEmail = campaign.fromEmail;

      const data = await fetchJson<{ campaign: CampaignData }>(
        `/api/campaigns/${campaign.id}`,
        { method: "PATCH", json: { document: doc } },
      );
      setCampaign(data.campaign);
      setSwitchOpen(false);
      toast.success("Template switched");
    } catch (err) {
      setError(errorMessage(err, "Could not switch the template."));
    } finally {
      setSwitching(false);
    }
  }

  async function reuseCampaign() {
    setReusing(true);
    setError(null);
    try {
      const data = await fetchJson<{ id: string }>(
        `/api/campaigns/${campaign.id}/reuse`,
        { method: "POST" },
      );
      router.push(`/dashboard/campaigns/${data.id}`);
    } catch (err) {
      const message = errorMessage(err, "Could not reuse this campaign.");
      setError(message);
      toast.error(message);
      setReusing(false);
    }
  }

  async function addAudienceRecipient() {
    if (!audienceEmail.trim()) return;
    setAudienceSaving(true);
    setAudienceError(null);
    try {
      await fetchJson(`/api/campaigns/${campaign.id}/recipients`, {
        method: "POST",
        json: { email: audienceEmail, name: audienceName || undefined },
      });
      setAudienceEmail("");
      setAudienceName("");
      await loadAudience();
    } catch (err) {
      setAudienceError(errorMessage(err, "Could not add that recipient."));
    } finally {
      setAudienceSaving(false);
    }
  }

  // Load the org's folders (with member counts) and total audience size, so the
  // "To" step can offer "add everyone in this folder".
  const loadFolders = useCallback(async () => {
    setFoldersError(null);
    try {
      const [catResult, audResult] = await Promise.all([
        fetchJson<{
          categories: { id: string; name: string }[];
          mappings: { categoryId: string }[];
        }>("/api/audience/categories"),
        fetchJson<{ recipients: unknown[] }>("/api/audience"),
      ]);
      setFolders(catResult.categories.map((c) => ({ id: c.id, name: c.name })));
      const counts: Record<string, number> = {};
      catResult.mappings.forEach((m) => {
        counts[m.categoryId] = (counts[m.categoryId] ?? 0) + 1;
      });
      setFolderCounts(counts);
      setOrgAudienceCount(audResult.recipients.length);
    } catch (err) {
      // The one-off add path below still works without folders.
      setFoldersError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (canEditAudience) void loadFolders();
  }, [canEditAudience, loadFolders]);

  // Shared handling for a from-audience request (folders or "everyone").
  async function addFromAudience(
    body: { categoryIds: string[] } | undefined,
    clearFolders = false,
  ) {
    setAudienceImporting(true);
    setAudienceError(null);
    try {
      const data = await fetchJson<{ summary?: { selected: number; imported: number } }>(
        `/api/campaigns/${campaign.id}/recipients/from-audience`,
        body ? { method: "POST", json: body } : { method: "POST" },
      );
      if (data.summary && data.summary.imported === 0) {
        setAudienceError(
          data.summary.selected === 0
            ? "No matching contacts to add."
            : "Everyone here is already on this campaign.",
        );
      } else if (data.summary) {
        toast.success(
          `Added ${data.summary.imported.toLocaleString()} recipient${data.summary.imported === 1 ? "" : "s"}`,
        );
      }
      if (clearFolders) {
        setSelectedFolders(new Set());
        setEveryoneSelected(false);
      }
      await loadAudience();
    } catch (err) {
      setAudienceError(errorMessage(err, "Could not add those contacts."));
    } finally {
      setAudienceImporting(false);
    }
  }

  function addEveryone() {
    return addFromAudience(undefined, true);
  }

  function addSelectedFolders() {
    if (selectedFolders.size === 0) return;
    return addFromAudience({ categoryIds: Array.from(selectedFolders) }, true);
  }

  function toggleSelectedFolder(id: string) {
    setSelectedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function removeAudienceRecipient(id: string) {
    setAudienceError(null);
    try {
      await fetchJson(
        `/api/campaigns/${campaign.id}/recipients?recipientId=${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      audience.setData((list) => list.filter((r) => r.id !== id));
    } catch (err) {
      setAudienceError(errorMessage(err, "Could not remove that recipient."));
    }
  }

  async function removeAllRecipients() {
    const total = recipientCount ?? 0;
    if (total === 0) return;
    const ok = await confirmDialog({
      title: `Remove all ${total.toLocaleString()} recipient${total === 1 ? "" : "s"} from this campaign?`,
      description:
        "They stay in your audience and folders. This only empties this campaign's recipient list, and you can add them back from a folder.",
      confirmLabel: "Remove all",
      destructive: true,
    });
    if (!ok) return;
    setRemovingAll(true);
    setAudienceError(null);
    try {
      const data = await fetchJson<{ removed?: number }>(
        `/api/campaigns/${campaign.id}/recipients?all=1`,
        { method: "DELETE" },
      );
      const removed = data.removed ?? total;
      toast.success(
        `Removed ${removed.toLocaleString()} recipient${removed === 1 ? "" : "s"}`,
      );
      setRecipientQuery("");
      setRecipientPage(1);
      await loadAudience();
    } catch (err) {
      setAudienceError(errorMessage(err, "Could not remove the recipients."));
    } finally {
      setRemovingAll(false);
    }
  }

  function editDesign() {
    if (campaign.document) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(campaign.document));
        localStorage.setItem("letterstack-editing-campaign", campaign.id);
      } catch {
        // ignore unavailable storage
      }
    }
    router.push(`/editor/${campaign.id}`);
  }

  function rememberTestSent() {
    setTestSent(true);
    try {
      localStorage.setItem(testSentKey(campaign.id), "1");
    } catch {
      // Storage unavailable: the checklist just won't remember it.
    }
  }

  // Send now / resume. Runs only from the confirm dialog.
  async function send(intent: "send" | "resume") {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setSending(true);
    setError(null);
    try {
      await fetchJson(`/api/campaigns/${campaign.id}/send`, { method: "POST" });
      setConfirmIntent(null);
      toast.success(intent === "resume" ? "Send resumed" : "Your campaign is sending");
      stallRef.current = null;
      setStalled(false);
      setPollKey((key) => key + 1);
      // `sending` stays true until the refreshed campaign arrives (see the
      // effect syncing `initial`), so the button can't fire a second time.
      onRefresh();
    } catch (err) {
      setConfirmIntent(null);
      // 409: the campaign is already sending, or a resume was requested in
      // the last minute. Nothing went wrong; the send is in progress, so
      // say so and follow its progress instead of showing an error.
      if (err instanceof ApiError && err.status === 409) {
        toast.info(
          intent === "resume" ? "Already resuming" : "Already sending",
          { description: err.message },
        );
        stallRef.current = null;
        setStalled(false);
        setPollKey((key) => key + 1);
        onRefresh();
        return;
      }
      const message = errorMessage(err, "Could not send this campaign.");
      setError(message);
      toast.error(message);
      setSending(false);
      actionLockRef.current = false;
    }
  }

  async function scheduleCampaign() {
    if (!scheduleAt) {
      setError("Pick a date and time first.");
      return;
    }
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setScheduling(true);
    setError(null);
    try {
      await fetchJson(`/api/campaigns/${campaign.id}/schedule`, {
        method: "POST",
        json: { scheduledAt: new Date(scheduleAt).toISOString() },
      });
      setConfirmIntent(null);
      setOpen(null);
      toast.success(isScheduled ? "Schedule updated" : "Campaign scheduled");
      onRefresh();
    } catch (err) {
      const message = errorMessage(err, "Could not schedule this campaign.");
      setError(message);
      toast.error(message);
      setConfirmIntent(null);
    } finally {
      setScheduling(false);
      actionLockRef.current = false;
    }
  }

  async function cancelSchedule() {
    const ok = await confirmDialog({
      title: "Cancel the scheduled send?",
      description: "The campaign goes back to being a draft. Nothing is sent.",
      confirmLabel: "Cancel schedule",
      cancelLabel: "Keep schedule",
    });
    if (!ok) return;
    setCancelingSchedule(true);
    setError(null);
    try {
      await fetchJson(`/api/campaigns/${campaign.id}/schedule`, {
        method: "DELETE",
      });
      toast.success("Schedule cancelled. The campaign is a draft again.");
      onRefresh();
    } catch (err) {
      const message = errorMessage(err, "Could not cancel the schedule.");
      setError(message);
      toast.error(message);
    } finally {
      setCancelingSchedule(false);
    }
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  const toggleRow = (key: SectionKey) => (next: boolean) =>
    setOpen(next ? key : null);

  const recipientSummary = audienceLoadError
    ? "Couldn't load recipients"
    : recipientCount === null
      ? "Loading recipients…"
      : ready.to
        ? `${recipientCount.toLocaleString()} recipient${recipientCount === 1 ? "" : "s"}`
        : "Who are you sending this email to?";

  const fromSummary = ready.from ? (
    <>
      {campaign.fromName}
      <span className="text-muted-foreground"> · </span>
      {campaign.fromEmail}
    </>
  ) : (
    "Who is this email from?"
  );

  const subjectSummary = ready.subject ? (
    <>
      {campaign.subject}
      {previewText && (
        <span className="text-muted-foreground"> · {previewText}</span>
      )}
    </>
  ) : (
    "What's the subject line for this email?"
  );

  const sendTimeSummary =
    isScheduled && campaign.scheduledAt
      ? `Scheduled for ${formatScheduleTime(campaign.scheduledAt)}`
      : sendMode === "schedule"
        ? scheduleAt
          ? `Schedule for ${formatScheduleTime(new Date(scheduleAt).toISOString())}`
          : "When should this email go out?"
        : "Send now";

  const blockCount = campaign.document
    ? allBlocks(upgradeDocument(campaign.document)).length
    : 0;
  const contentSummary = !hasContent
    ? "What does this email say? Design it in the editor."
    : !hasUnsubscribe
      ? "No unsubscribe link. Add one in the editor to send."
      : blockCount > 0
        ? `Designed in the editor · ${blockCount} block${blockCount === 1 ? "" : "s"}`
        : "Designed in the editor";

  // The checklist names every missing item at once, not just the first.
  const missing: string[] = [];
  if (!ready.to && recipientCount !== null && !audienceLoadError)
    missing.push("recipients");
  if (!ready.from) missing.push("a sender");
  if (!ready.subject) missing.push("a subject");
  if (!ready.sendtime) missing.push("a send time");
  if (!hasContent) missing.push("email content");
  else if (!hasUnsubscribe) missing.push("an unsubscribe link");
  const readyLine = audienceLoadError
    ? "Recipients couldn't be loaded. Try again in the To step."
    : missing.length > 0
      ? `Add ${joinWithAnd(missing)} to ${sendMode === "schedule" ? "schedule" : "send"}`
      : isScheduled
        ? "Scheduled and ready"
        : sendMode === "schedule"
          ? "Ready to schedule"
          : "Ready to send";

  const addLabel = everyoneSelected
    ? "Add everyone"
    : selectedFolders.size > 0
      ? `Add ${selectedFolders.size} folder${selectedFolders.size === 1 ? "" : "s"}`
      : folders.length > 0
        ? "Add folders"
        : "Add everyone";
  const addDisabled =
    audienceImporting ||
    (everyoneSelected ? orgAudienceCount === 0 : selectedFolders.size === 0);

  return (
    <div className="flex flex-col gap-5">
      {/* ── Header: sticks to the top of the scroll area so Send stays in
             reach. The negative margins cancel the shell's page padding, and
             the negative top does too: sticky offsets start inside it. ── */}
      <header className="sticky -top-4 z-20 -mx-4 -mt-4 border-b border-border bg-background md:-top-6 md:-mx-6 md:-mt-6">
        <div className="bg-muted/30">
          <div className="flex flex-col gap-3 bg-muted/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Button variant="outline" size="icon-sm" asChild>
                <Link href="/dashboard/campaigns" aria-label="Back to campaigns">
                  <ArrowLeftIcon />
                </Link>
              </Button>
              <h1 className="truncate text-base font-semibold">
                {campaign.name}
              </h1>
              <CampaignStatusBadge
                status={campaign.status}
                isFinished={isFinished}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isEditable && (
                <>
                  <Button variant="outline" asChild>
                    <Link href={`/dashboard/campaigns/analytics/${campaign.id}`}>
                      <BarChart2Icon data-icon="inline-start" />
                      View analytics
                    </Link>
                  </Button>
                  <Button onClick={reuseCampaign} disabled={reusing}>
                    {reusing ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <RotateCcwIcon data-icon="inline-start" />
                    )}
                    {reusing ? "Creating draft…" : "Reuse campaign"}
                  </Button>
                </>
              )}
              {isScheduled && (
                <>
                  <Button
                    variant="outline"
                    onClick={cancelSchedule}
                    disabled={cancelingSchedule || sending}
                  >
                    {cancelingSchedule && <Spinner data-icon="inline-start" />}
                    Cancel schedule
                  </Button>
                  <Button
                    onClick={() => setConfirmIntent("send")}
                    disabled={sending || !canSend}
                  >
                    {sending ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <SendIcon data-icon="inline-start" />
                    )}
                    {sending ? "Sending…" : "Send now"}
                  </Button>
                </>
              )}
              {isDraft && (
                <>
                  <Button variant="outline" asChild>
                    <Link href="/dashboard/campaigns">Finish later</Link>
                  </Button>
                  {sendMode === "schedule" ? (
                    <Button
                      onClick={() => setConfirmIntent("schedule")}
                      disabled={scheduling || !canSend || !scheduleAt}
                    >
                      {scheduling ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <CalendarClockIcon data-icon="inline-start" />
                      )}
                      {scheduling ? "Scheduling…" : "Schedule"}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => setConfirmIntent("send")}
                      disabled={sending || !canSend}
                    >
                      {sending ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <SendIcon data-icon="inline-start" />
                      )}
                      {sending ? "Sending…" : "Send"}
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ── Alerts ── */}
      {error && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {isFailed && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>This send failed</AlertTitle>
          <AlertDescription>
            {campaign.failureReason?.trim() ||
              "No reason was recorded."}{" "}
            Recipients already sent to stay sent. Use Reuse campaign to
            start a fresh draft from this one.
          </AlertDescription>
        </Alert>
      )}
      {clipRisk !== "ok" && (
        <Alert>
          <TriangleAlertIcon data-icon="inline-start" />
          <AlertTitle>{GMAIL_CLIP_MESSAGE}</AlertTitle>
          <AlertDescription>
            {clipRisk === "over"
              ? `With link tracking this email is about ${formatKb(htmlBytes)}, at or over Gmail's clipping limit of about ${formatKb(GMAIL_CLIP_BYTES)}.`
              : `With link tracking this email is about ${formatKb(htmlBytes)}, close to Gmail's clipping limit of about ${formatKb(GMAIL_CLIP_BYTES)}.`}{" "}
            Content near the end, including the unsubscribe link, may be hidden.
          </AlertDescription>
        </Alert>
      )}

      {/* ── Scheduled banner ── */}
      {isScheduled && campaign.scheduledAt && (
        <Alert>
          <CalendarClockIcon data-icon="inline-start" />
          <AlertDescription>
            This campaign is scheduled to send on{" "}
            <span className="font-medium text-foreground">
              {formatWithTimeZone(campaign.scheduledAt)}
            </span>
            . You can still edit the content, change the time, or cancel
            until then.
          </AlertDescription>
        </Alert>
      )}

      {/* ── Gmail paused the send ── */}
      {campaign.status === "sending" && campaign.holdReason === "reconnect" && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Paused: reconnect Gmail</AlertTitle>
          <AlertDescription>
            <p>
              {campaign.mailbox?.status === "active"
                ? `${campaign.mailbox.email} is connected again. Press Resume to send to the ${progressRemaining.toLocaleString()} recipients still waiting.`
                : `${campaign.mailbox?.email ?? "The Gmail account"} lost access, so sending stopped. ${progressRemaining.toLocaleString()} recipients are waiting. Reconnect the account, then press Resume.`}{" "}
              Nobody who already got this email is sent it again.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {campaign.mailbox?.status !== "active" && (
                <Button size="sm" variant="outline" asChild>
                  <a href="/api/senders/gmail/connect">Reconnect Gmail</a>
                </Button>
              )}
              <Button
                size="sm"
                variant={campaign.mailbox?.status === "active" ? "default" : "outline"}
                onClick={() => setConfirmIntent("resume")}
                disabled={sending || campaign.mailbox?.status !== "active"}
              >
                {sending && <Spinner data-icon="inline-start" />}
                {sending ? "Resuming…" : "Resume send"}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
      {campaign.status === "sending" && campaign.holdReason === "quota" && (
        <Alert>
          <CalendarClockIcon data-icon="inline-start" />
          <AlertTitle>Paused by Gmail&apos;s sending limit</AlertTitle>
          <AlertDescription>
            {campaign.mailbox?.email ?? "This Gmail account"}{" "}
            reached Gmail&apos;s own limit for now.{" "}
            {campaign.holdUntil
              ? <>Sending carries on by itself at <span className="font-medium text-foreground">{formatWithTimeZone(campaign.holdUntil)}</span>. </>
              : "Sending carries on by itself once Gmail allows it. "}
            You don&apos;t need to do anything.
          </AlertDescription>
        </Alert>
      )}

      {campaign.status === "sending" && campaign.holdReason === "daily_cap" && (
        <Alert>
          <CalendarClockIcon data-icon="inline-start" />
          <AlertTitle>Today&apos;s Gmail allowance is used up</AlertTitle>
          <AlertDescription>
            {campaign.mailbox?.email ?? "This Gmail account"} sends up to{" "}
            {campaign.mailbox?.dailyLimit?.toLocaleString() ?? "its daily limit"} emails a day,
            so this campaign goes out over more than one day.{" "}
            {progressRemaining.toLocaleString()} recipients are waiting
            {campaign.holdUntil ? (
              <>
                {" "}and the next ones go out at{" "}
                <span className="font-medium text-foreground">
                  {formatWithTimeZone(campaign.holdUntil)}
                </span>
                .
              </>
            ) : (
              "."
            )}{" "}
            You don&apos;t need to do anything.
          </AlertDescription>
        </Alert>
      )}

      {/* ── Send progress bar: live sends only. Finished campaigns show
             their numbers in analytics, not a stuck 100% bar ── */}
      {!isEditable && !isFailed && progress && !isFinished && (
        <Card size="sm">
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">
                {campaign.holdReason
                  ? `Paused at ${progressDone.toLocaleString()}/${progressTotal.toLocaleString()}`
                  : stalled
                  ? `No progress at ${progressDone.toLocaleString()}/${progressTotal.toLocaleString()}`
                  : `Sending… ${progressDone.toLocaleString()}/${progressTotal.toLocaleString()}`}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {progressPct}%
              </span>
            </div>
            <Progress value={progressPct} />
            {pollError && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <RefreshCwIcon className="size-3.5" aria-hidden />
                Can&apos;t get the latest progress ({pollError}). Retrying…
              </p>
            )}
            {stalled && !campaign.holdReason && (
              <div className="flex flex-col gap-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:text-amber-300">
                <span>
                  Nothing has been sent for over{" "}
                  {Math.round(STALL_THRESHOLD_MS / 60_000)} minutes and{" "}
                  {progressRemaining.toLocaleString()} recipient
                  {progressRemaining === 1 ? " is" : "s are"} still waiting.
                  Resume re-queues only those. Anyone already sent to is
                  never sent again.
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmIntent("resume")}
                  disabled={sending}
                  className="shrink-0 self-start border-amber-500/40 sm:self-auto"
                >
                  {sending && <Spinner data-icon="inline-start" />}
                  {sending ? "Resuming…" : "Resume send"}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Small screens: checklist or preview ── */}
      <div
        className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/40 p-1 lg:hidden"
        role="tablist"
        aria-label="Campaign view"
      >
        {(
          [
            ["checklist", isEditable ? "Checklist" : "Details"],
            ["preview", "Email preview"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mobileView === key}
            onClick={() => setMobileView(key)}
            className={cn(
              "cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              mobileView === key
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ── Main grid ── */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        {/* ── LEFT: checklist ── */}
        <div
          className={cn(
            "min-w-0 flex-col gap-4 lg:flex",
            mobileView === "checklist" ? "flex" : "hidden",
          )}
        >
          {isEditable ? (
            <section
              aria-label="Send checklist"
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              {/* Progress: required items only. The test email never counts. */}
              <div className="px-4 pt-5 pb-5 sm:px-6">
                <div className="flex flex-col gap-1 text-[13px] sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <span className="font-medium text-foreground">
                    {doneCount} of {totalItems} done
                  </span>
                  <span className="text-muted-foreground sm:text-right">
                    {readyLine}
                  </span>
                </div>
                <div
                  className="mt-3 flex gap-1.5"
                  role="progressbar"
                  aria-label="Checklist progress"
                  aria-valuemin={0}
                  aria-valuemax={totalItems}
                  aria-valuenow={doneCount}
                >
                  {checklistOrder.map((key) => (
                    <span
                      key={key}
                      className={cn(
                        "h-1 flex-1 rounded-full transition-colors",
                        ready[key] ? "bg-emerald-500" : "bg-foreground/10",
                      )}
                    />
                  ))}
                </div>
              </div>

              <div className="divide-y divide-border border-t border-border">
                {/* To */}
                <ChecklistRow
                  title="To"
                  summary={recipientSummary}
                  done={ready.to}
                  tone={audienceLoadError ? "warning" : undefined}
                  open={open === "to"}
                  onOpenChange={toggleRow("to")}
                >
                  <div className="flex flex-col gap-4">
                    {!canEditAudience && (
                      <Alert>
                        <CalendarClockIcon />
                        <AlertDescription>
                          Recipients are locked while the campaign is
                          scheduled. Cancel the schedule to add or remove
                          people.
                        </AlertDescription>
                      </Alert>
                    )}

                    {canEditAudience &&
                      (foldersError ? (
                        <div className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                          <span className="text-destructive">
                            Couldn&apos;t load your folders: {foldersError}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0 self-start sm:self-auto"
                            onClick={() => void loadFolders()}
                          >
                            <RefreshCwIcon data-icon="inline-start" />
                            Try again
                          </Button>
                        </div>
                      ) : (
                        <div className="overflow-hidden rounded-lg border border-border bg-background">
                          <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-muted/30">
                            <Checkbox
                              checked={everyoneSelected}
                              onCheckedChange={(v) =>
                                setEveryoneSelected(v === true)
                              }
                              disabled={orgAudienceCount === 0}
                            />
                            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                              Everyone in your audience
                            </span>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {orgAudienceCount.toLocaleString()}
                            </span>
                          </label>
                          {folders.length > 0 ? (
                            <div className="max-h-64 divide-y divide-border overflow-y-auto border-t border-border">
                              {folders.map((folder) => (
                                <label
                                  key={folder.id}
                                  className={cn(
                                    "flex items-center gap-3 px-3 py-2.5",
                                    everyoneSelected
                                      ? "cursor-not-allowed opacity-50"
                                      : "cursor-pointer hover:bg-muted/30",
                                  )}
                                >
                                  <Checkbox
                                    checked={
                                      everyoneSelected ||
                                      selectedFolders.has(folder.id)
                                    }
                                    disabled={everyoneSelected}
                                    onCheckedChange={() =>
                                      toggleSelectedFolder(folder.id)
                                    }
                                  />
                                  <span className="min-w-0 flex-1 truncate text-[13px]">
                                    {folder.name}
                                  </span>
                                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                    {(folderCounts[folder.id] ?? 0).toLocaleString()}
                                  </span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <p className="border-t border-border px-3 py-2.5 text-xs text-muted-foreground">
                              To send to part of your audience, group your
                              contacts into folders on the{" "}
                              <Link
                                href="/dashboard/contacts"
                                className="text-foreground underline underline-offset-2"
                              >
                                Audience page
                              </Link>
                              .
                            </p>
                          )}
                        </div>
                      ))}

                    {canEditAudience && (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-expanded={addOneOpen}
                            onClick={() => setAddOneOpen((v) => !v)}
                          >
                            <UserPlusIcon data-icon="inline-start" />
                            Add one person
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setImportOpen(true)}
                          >
                            <UploadIcon data-icon="inline-start" />
                            Import a file
                          </Button>
                        </span>
                        {!foldersError && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={
                              everyoneSelected ? addEveryone : addSelectedFolders
                            }
                            disabled={addDisabled}
                          >
                            {audienceImporting ? (
                              <Spinner data-icon="inline-start" />
                            ) : (
                              <PlusIcon data-icon="inline-start" />
                            )}
                            {addLabel}
                          </Button>
                        )}
                      </div>
                    )}

                    {canEditAudience && addOneOpen && (
                      <div className="flex flex-col gap-2">
                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_auto]">
                          <Input
                            value={audienceEmail}
                            onChange={(e) => setAudienceEmail(e.target.value)}
                            placeholder="email@example.com"
                            aria-label="Recipient email"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && audienceEmail.trim())
                                addAudienceRecipient();
                            }}
                          />
                          <Input
                            value={audienceName}
                            onChange={(e) => setAudienceName(e.target.value)}
                            placeholder="Name (optional)"
                            aria-label="Recipient name"
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && audienceEmail.trim())
                                addAudienceRecipient();
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={addAudienceRecipient}
                            disabled={audienceSaving || !audienceEmail.trim()}
                          >
                            {audienceSaving ? (
                              <Spinner data-icon="inline-start" />
                            ) : (
                              <PlusIcon data-icon="inline-start" />
                            )}
                            Add
                          </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Added to this campaign only. They aren&apos;t saved
                          to your audience.
                        </p>
                      </div>
                    )}

                    {audienceError && <FieldError>{audienceError}</FieldError>}

                    <div className="flex flex-col gap-1 border-t border-border pt-4 text-xs text-muted-foreground sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <span>
                        Suppressed contacts and your do-not-mail list are
                        always skipped.
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {recipientCount === null
                          ? "…"
                          : `${recipientCount.toLocaleString()} on this campaign`}
                      </span>
                    </div>

                    {audienceLoadError ? (
                      <div className="rounded-lg border border-border">
                        <ErrorState
                          className="py-6"
                          title="Couldn't load this campaign's recipients"
                          message={audienceLoadError}
                          onRetry={() => void loadAudience()}
                        />
                      </div>
                    ) : (
                      recipients.length > 0 && (
                        <RecipientList
                          recipients={recipients}
                          filteredCount={filteredRecipients.length}
                          pageItems={recipientPageItems}
                          pageStart={recipientPageStart}
                          page={safeRecipientPage}
                          pageCount={recipientPageCount}
                          query={recipientQuery}
                          onQueryChange={(q) => {
                            setRecipientQuery(q);
                            setRecipientPage(1);
                          }}
                          onPageChange={setRecipientPage}
                          canEdit={canEditAudience}
                          removingAll={removingAll}
                          onRemove={removeAudienceRecipient}
                          onRemoveAll={removeAllRecipients}
                        />
                      )
                    )}
                  </div>
                </ChecklistRow>

                {/* From */}
                <ChecklistRow
                  title="From"
                  summary={fromSummary}
                  done={ready.from}
                  open={open === "from"}
                  onOpenChange={toggleRow("from")}
                >
                  <FieldGroup className="gap-4">
                    <Field>
                      <FieldLabel htmlFor="from-name">From name</FieldLabel>
                      <Input
                        id="from-name"
                        value={fromName}
                        onChange={(e) => setFromName(e.target.value)}
                        placeholder="LetterStack"
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Sending address</FieldLabel>
                      <div className="flex flex-col gap-2">
                        {sharedFromEmail && (
                          <label
                            className={cn(
                              "flex cursor-pointer items-center gap-3 rounded-lg border bg-background p-3",
                              senderSource === "shared"
                                ? "border-primary"
                                : "border-border",
                            )}
                          >
                            <input
                              type="radio"
                              name="sender-address"
                              checked={senderSource === "shared"}
                              onChange={() => setSenderSource("shared")}
                              className="accent-current"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">
                                {sharedFromEmail}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {sharedFromIsOwn
                                  ? "Your LetterStack address. Works right away."
                                  : "Shared LetterStack address. Works right away."}
                              </span>
                            </span>
                          </label>
                        )}
                        {senderDomains.map((entry) => (
                          <label
                            key={entry.domain}
                            className={cn(
                              "flex items-start gap-3 rounded-lg border bg-background p-3",
                              entry.readyToSend
                                ? "cursor-pointer"
                                : "opacity-70",
                              senderSource === entry.domain
                                ? "border-primary"
                                : "border-border",
                            )}
                          >
                            <input
                              type="radio"
                              name="sender-address"
                              checked={senderSource === entry.domain}
                              disabled={!entry.readyToSend}
                              onChange={() => setSenderSource(entry.domain)}
                              className="mt-1 accent-current"
                            />
                            <span className="min-w-0 flex-1">
                              {senderSource === entry.domain ? (
                                <span className="flex items-center gap-1">
                                  <Input
                                    value={customLocal}
                                    onChange={(e) =>
                                      setCustomLocal(
                                        e.target.value
                                          .toLowerCase()
                                          .replace(/[^a-z0-9._+-]/g, ""),
                                      )
                                    }
                                    placeholder="hello"
                                    className="h-8 min-w-0 flex-1"
                                    aria-label="Sender address name"
                                  />
                                  <span className="shrink-0 text-sm text-muted-foreground">
                                    @{entry.domain}
                                  </span>
                                </span>
                              ) : (
                                <span className="block truncate text-sm font-medium">
                                  @{entry.domain}
                                </span>
                              )}
                              <span className="mt-1 block text-xs text-muted-foreground">
                                Your connected domain. Any address name works,
                                like hello or updates.
                              </span>
                            </span>
                            {!entry.readyToSend && (
                              <Badge variant="outline">Pending verification</Badge>
                            )}
                          </label>
                        ))}
                        {mailboxes.map((mailbox) => {
                          const source = `mailbox:${mailbox.id}`;
                          return (
                            <label
                              key={mailbox.id}
                              className={cn(
                                "flex cursor-pointer items-center gap-3 rounded-lg border bg-background p-3",
                                senderSource === source
                                  ? "border-primary"
                                  : "border-border",
                              )}
                            >
                              <input
                                type="radio"
                                name="sender-address"
                                checked={senderSource === source}
                                onChange={() => setSenderSource(source)}
                                className="accent-current"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">
                                  {mailbox.email}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  Your Gmail account. Sends as a real Gmail
                                  message, no domain needed.
                                  {mailbox.dailyLimit
                                    ? ` Up to ${mailbox.dailyLimit.toLocaleString()} a day.`
                                    : ""}
                                </span>
                                {senderSource === source && recipientCount ? (
                                  <span className="mt-1 block text-xs font-medium text-foreground">
                                    {gmailScheduleText(mailbox, recipientCount, false)}
                                  </span>
                                ) : null}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      {sendersError && <FieldError>{sendersError}</FieldError>}
                      <FieldDescription>
                        Connect your own domain, or a personal Gmail account,
                        on the{" "}
                        <Link
                          href="/dashboard/domains"
                          className="underline underline-offset-2"
                        >
                          Domains page
                        </Link>
                        .
                      </FieldDescription>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="reply-to">
                        Reply-To{" "}
                        <span className="font-normal text-muted-foreground">
                          (optional)
                        </span>
                      </FieldLabel>
                      <Input
                        id="reply-to"
                        type="email"
                        value={replyTo}
                        onChange={(e) => setReplyTo(e.target.value)}
                        placeholder="you@example.com"
                      />
                      <FieldDescription>
                        {senderSource === "shared"
                          ? "Nobody reads mail at the LetterStack address, so left empty, replies go to your workspace's default Reply-To or the owner's email."
                          : "Where replies land, if different from the sending address above."}
                      </FieldDescription>
                    </Field>
                    <SaveCancel
                      saving={savingSection === "from"}
                      disabled={!hasDoc}
                      onSave={saveFrom}
                      onCancel={() => setOpen(null)}
                    />
                  </FieldGroup>
                </ChecklistRow>

                {/* Subject */}
                <ChecklistRow
                  title="Subject"
                  summary={subjectSummary}
                  done={ready.subject}
                  open={open === "subject"}
                  onOpenChange={toggleRow("subject")}
                >
                  <FieldGroup className="gap-4">
                    <Field>
                      <FieldLabel htmlFor="subject-line">Subject line</FieldLabel>
                      <Input
                        id="subject-line"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Your monthly update"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="preview-text">Preview text</FieldLabel>
                      <Input
                        id="preview-text"
                        value={previewText}
                        onChange={(e) => setPreviewText(e.target.value)}
                        placeholder="The short line shown after the subject"
                      />
                    </Field>
                    <SaveCancel
                      saving={savingSection === "subject"}
                      disabled={!hasDoc}
                      onSave={() =>
                        saveSection("subject", (doc) => {
                          doc.subject = subject.trim();
                          doc.settings.previewText = previewText.trim();
                        })
                      }
                      onCancel={() => setOpen(null)}
                    />
                  </FieldGroup>
                </ChecklistRow>

                {/* Send time */}
                <ChecklistRow
                  title="Send time"
                  summary={sendTimeSummary}
                  done={ready.sendtime}
                  open={open === "sendtime"}
                  onOpenChange={toggleRow("sendtime")}
                >
                  <FieldGroup className="gap-3">
                    <label
                      className={cn(
                        "flex items-center gap-3 rounded-lg border bg-background p-3",
                        isScheduled
                          ? "cursor-not-allowed opacity-60"
                          : "cursor-pointer",
                        sendMode === "now" ? "border-primary" : "border-border",
                      )}
                    >
                      <input
                        type="radio"
                        name="sendtime-mode"
                        checked={sendMode === "now"}
                        onChange={() => setSendMode("now")}
                        disabled={isScheduled}
                        className="accent-current"
                      />
                      <span className="text-sm font-medium">Send now</span>
                    </label>
                    <label
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-lg border bg-background p-3",
                        sendMode === "schedule"
                          ? "border-primary"
                          : "border-border",
                      )}
                    >
                      <input
                        type="radio"
                        name="sendtime-mode"
                        checked={sendMode === "schedule"}
                        onChange={() => setSendMode("schedule")}
                        className="accent-current"
                      />
                      <span className="text-sm font-medium">
                        Schedule for later
                      </span>
                    </label>
                    {sendMode === "schedule" && (
                      <Field>
                        <FieldLabel>Date and time</FieldLabel>
                        <div className="flex gap-2">
                          <Popover open={dateOpen} onOpenChange={setDateOpen}>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                className="flex-1 justify-start font-normal"
                              >
                                <CalendarIcon data-icon="inline-start" />
                                {scheduleDate
                                  ? scheduleDate.toLocaleDateString(undefined, {
                                      weekday: "short",
                                      day: "numeric",
                                      month: "short",
                                    })
                                  : "Pick a date"}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <Calendar
                                mode="single"
                                selected={scheduleDate}
                                disabled={{ before: new Date() }}
                                onSelect={(day) => {
                                  setSchedulePart(day, scheduleTime);
                                  setDateOpen(false);
                                }}
                              />
                            </PopoverContent>
                          </Popover>
                          <Select
                            value={scheduleTime}
                            onValueChange={(t) =>
                              setSchedulePart(scheduleDate, t)
                            }
                          >
                            <SelectTrigger className="w-32">
                              <SelectValue placeholder="Time" />
                            </SelectTrigger>
                            <SelectContent className="max-h-64">
                              {TIME_OPTIONS.map((option) => (
                                <SelectItem
                                  key={option.value}
                                  value={option.value}
                                >
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <FieldDescription>
                          Uses your time zone ({localTimeZone()}). Must be at
                          least a few minutes from now.
                        </FieldDescription>
                        {isScheduled && (
                          <Button
                            size="sm"
                            className="self-start"
                            onClick={scheduleCampaign}
                            disabled={scheduling || !scheduleAt}
                          >
                            {scheduling && <Spinner data-icon="inline-start" />}
                            {scheduling ? "Updating…" : "Update schedule"}
                          </Button>
                        )}
                      </Field>
                    )}
                  </FieldGroup>
                </ChecklistRow>

                {/* Content: opens the editor, not a panel */}
                <StaticRow
                  title="Content"
                  summary={contentSummary}
                  done={ready.content}
                  tone={hasContent && !hasUnsubscribe ? "warning" : undefined}
                  actions={
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSwitchOpen(true)}
                      >
                        Switch template
                      </Button>
                      <Button variant="outline" size="sm" onClick={editDesign}>
                        <Edit3Icon data-icon="inline-start" />
                        Edit design
                      </Button>
                    </>
                  }
                />
              </div>
            </section>
          ) : (
            // ── Sending, sent, failed: read-only details ──
            <section
              aria-labelledby="campaign-details-title"
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <h2
                id="campaign-details-title"
                className="border-b border-border px-4 py-4 text-sm font-semibold sm:px-6"
              >
                Campaign details
              </h2>
              <div className="divide-y divide-border">
                <StaticRow
                  title="To"
                  summary={
                    audienceLoadError
                      ? "Couldn't load recipients"
                      : recipientCount === null
                        ? "Loading recipients…"
                        : `${recipientCount.toLocaleString()} recipient${recipientCount === 1 ? "" : "s"}`
                  }
                  done={ready.to}
                  tone={audienceLoadError ? "warning" : undefined}
                />
                <StaticRow title="From" summary={fromSummary} done={ready.from} />
                <StaticRow
                  title="Subject"
                  summary={subjectSummary}
                  done={ready.subject}
                />
                <StaticRow
                  title="Send time"
                  summary={
                    campaign.scheduledAt
                      ? `Scheduled for ${formatScheduleTime(campaign.scheduledAt)}`
                      : "Sent right away"
                  }
                  done
                />
                <StaticRow
                  title="Content"
                  summary={contentSummary}
                  done={ready.content}
                  tone={hasContent && !hasUnsubscribe ? "warning" : undefined}
                />
              </div>
            </section>
          )}

          {/* Test email: recommended, never required, never counted */}
          {isEditable && (
            <section className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">Send a test email</h2>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  {testSent
                    ? "Test sent. Check it in your inbox before you send."
                    : "Check links, images and layout in your own inbox first."}
                </p>
              </div>
              <Button
                variant="outline"
                className="self-start sm:self-auto"
                onClick={() => setTestOpen(true)}
                disabled={!campaign.htmlSnapshot}
              >
                <FlaskConicalIcon data-icon="inline-start" />
                {testSent ? "Send another" : "Send test"}
              </Button>
            </section>
          )}
        </div>

        {/* ── RIGHT: email preview. The white canvas is deliberate in both
               themes: it is what the email looks like in a mail client.
               Sticky top = header (57px) + grid gap (20px) - page padding
               (24px), so it pins level with the checklist's top edge. ── */}
        <div
          className={cn(
            "min-w-0 lg:sticky lg:top-[53px] lg:block",
            mobileView === "preview" ? "block" : "hidden",
          )}
        >
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {campaign.htmlSnapshot ? (
              <iframe
                title="Email preview"
                srcDoc={campaign.htmlSnapshot}
                sandbox="allow-same-origin"
                className="block h-[70dvh] min-h-[420px] w-full bg-white lg:h-[calc(100dvh-13rem)] lg:min-h-[480px]"
              />
            ) : (
              <div className="flex h-[50dvh] min-h-[320px] items-center justify-center bg-muted/30 px-6 text-center text-sm text-muted-foreground lg:h-[calc(100dvh-13rem)] lg:min-h-[480px]">
                No email content yet. Design your email in the editor.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Switch template dialog */}
      <Dialog open={switchOpen} onOpenChange={setSwitchOpen}>
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Switch template</DialogTitle>
            <DialogDescription>
              Replaces this campaign&apos;s design with the chosen template.
              Your recipients, subject, and sender are kept. This cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
          <Select value={switchTemplateId} onValueChange={setSwitchTemplateId}>
            <SelectTrigger className="w-full" aria-label="Template">
              <SelectValue placeholder="Choose a template" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="blank">Blank (start from scratch)</SelectItem>
              <SelectGroup>
                <SelectLabel>LetterStack templates</SelectLabel>
                {PREBUILT_TEMPLATES.map((template) => (
                  <SelectItem key={template.id} value={template.id}>
                    {template.title}
                  </SelectItem>
                ))}
              </SelectGroup>
              {savedTemplates.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Your templates</SelectLabel>
                  {savedTemplates.map((template) => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
          </DialogPanel>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSwitchOpen(false)}
              disabled={switching}
            >
              Cancel
            </Button>
            <Button onClick={switchTemplate} disabled={switching}>
              {switching && <Spinner data-icon="inline-start" />}
              {switching ? "Switching…" : "Switch template"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Test send */}
      <SendTestDialog
        open={testOpen}
        onOpenChange={setTestOpen}
        campaignId={campaign.id}
        subject={campaign.subject}
        onSent={rememberTestSent}
      />

      {/* Confirm before anything goes to the list */}
      <ConfirmSendDialog
        open={confirmIntent !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmIntent(null);
        }}
        intent={confirmIntent ?? "send"}
        recipientCount={
          confirmIntent === "resume" ? progressTotal : (recipientCount ?? 0)
        }
        pendingCount={progressRemaining}
        fromName={campaign.fromName}
        fromEmail={campaign.fromEmail}
        subject={campaign.subject}
        scheduledAt={
          scheduleAt ? new Date(scheduleAt).toISOString() : campaign.scheduledAt
        }
        organizationId={campaign.organizationId}
        viaGmail={viaGmail}
        gmailSchedule={gmailScheduleText(
          selectedMailbox,
          confirmIntent === "resume" ? progressRemaining : (recipientCount ?? 0),
          confirmIntent === "schedule",
        )}
        testSent={testSent}
        onSendTest={() => {
          setConfirmIntent(null);
          setTestOpen(true);
        }}
        onConfirm={() => {
          if (confirmIntent === "schedule") void scheduleCampaign();
          else void send(confirmIntent === "resume" ? "resume" : "send");
        }}
        confirming={sending || scheduling}
      />

      {/* Import wizard */}
      {importOpen && (
        <ImportWizard
          endpoint={`/api/campaigns/${campaign.id}/recipients/import`}
          onClose={() => setImportOpen(false)}
          onDone={() => {
            setImportOpen(false);
            void loadAudience();
          }}
        />
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
  } catch {
    return "local time";
  }
}

/** "a", "a and b", "a, b and c" */
function joinWithAnd(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function RecipientList({
  recipients,
  filteredCount,
  pageItems,
  pageStart,
  page,
  pageCount,
  query,
  onQueryChange,
  onPageChange,
  canEdit,
  removingAll,
  onRemove,
  onRemoveAll,
}: {
  recipients: CampaignRecipient[];
  filteredCount: number;
  pageItems: CampaignRecipient[];
  pageStart: number;
  page: number;
  pageCount: number;
  query: string;
  onQueryChange: (query: string) => void;
  onPageChange: (page: number) => void;
  canEdit: boolean;
  removingAll: boolean;
  onRemove: (id: string) => void;
  onRemoveAll: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {(recipients.length > RECIPIENT_PAGE_SIZE || canEdit) && (
        <div className="flex items-center gap-2">
          {recipients.length > RECIPIENT_PAGE_SIZE && (
            <div className="relative min-w-0 flex-1">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Search recipients…"
                aria-label="Search recipients"
                className="pl-8"
              />
            </div>
          )}
          {canEdit && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto text-destructive hover:text-destructive"
              onClick={onRemoveAll}
              disabled={removingAll}
            >
              {removingAll ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Trash2Icon data-icon="inline-start" />
              )}
              Remove all
            </Button>
          )}
        </div>
      )}
      <div className="overflow-hidden rounded-lg border border-border bg-background">
        {pageItems.length > 0 ? (
          <div className="max-h-80 divide-y divide-border overflow-y-auto">
            {pageItems.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {r.name || r.email.split("@")[0]}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {r.email}
                  </span>
                </span>
                {canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemove(r.id)}
                    aria-label={`Remove ${r.email}`}
                    title="Remove recipient"
                  >
                    <Trash2Icon />
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="px-3 py-6 text-center text-sm text-muted-foreground">
            No recipients match that search.
          </div>
        )}
      </div>
      {filteredCount > RECIPIENT_PAGE_SIZE && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {(pageStart + 1).toLocaleString()} to{" "}
            {(pageStart + pageItems.length).toLocaleString()} of{" "}
            {filteredCount.toLocaleString()}
          </span>
          <span className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPageChange(Math.max(1, page - 1))}
              disabled={page <= 1}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPageChange(Math.min(pageCount, page + 1))}
              disabled={page >= pageCount}
            >
              Next
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}

function SaveCancel({
  saving,
  disabled,
  onSave,
  onCancel,
}: {
  saving: boolean;
  disabled?: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button onClick={onSave} disabled={saving || disabled}>
        {saving && <Spinner data-icon="inline-start" />}
        {saving ? "Saving…" : "Save"}
      </Button>
      <Button variant="outline" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

const KNOWN_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
};

function CampaignStatusBadge({
  status,
  isFinished,
}: {
  status: string;
  isFinished: boolean;
}) {
  if (status === "draft") {
    return <Badge variant="secondary">Draft</Badge>;
  }
  if (status === "scheduled") {
    return (
      <Badge variant="outline">
        <CalendarClockIcon className="size-3" />
        Scheduled
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge variant="destructive">
        <CircleAlertIcon className="size-3" />
        Failed
      </Badge>
    );
  }
  if (status === "sending" || status === "sent") {
    if (!isFinished) {
      return (
        <Badge variant="outline">
          <span className="size-1.5 animate-pulse rounded-full bg-current" />
          Sending
        </Badge>
      );
    }
    return (
      <Badge>
        <span className="size-1.5 rounded-full bg-current" />
        Sent
      </Badge>
    );
  }
  // A status this page doesn't know yet: show it rather than guess.
  const label =
    KNOWN_STATUS_LABELS[status] ??
    status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ");
  return <Badge variant="outline">{label}</Badge>;
}
