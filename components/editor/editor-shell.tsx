"use client"

import * as React from "react"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useSensor,
  useSensors,
  type Active,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Over,
} from "@dnd-kit/core"
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Cancel01Icon,
  Copy01Icon,
  DoorOpenIcon,
  LayoutTwoColumnIcon,
  PaintBrush01Icon,
} from "@hugeicons/core-free-icons"
import { useRouter } from "next/navigation"

import { alertDialog, confirmDialog } from "@/components/app-dialogs"
import { BlockInspector } from "@/components/editor/block-inspector"
import { CanvasBlockPreview } from "@/components/editor/canvas-block-preview"
import {
  sectionIdOfContainer,
  CanvasProvider,
  type CanvasContextValue,
  type InsertTarget,
} from "@/components/editor/canvas-context"
import {
  EditorToolbarProvider,
  useEditorToolbar,
} from "@/components/editor/editor-toolbar-context"
import {
  BASE_BLOCKS,
  BLOCK_LABELS,
  CONTENT_BLOCKS,
} from "@/components/editor/editor-types"
import { FormattingToolbar } from "@/components/editor/formatting-toolbar"
import { SectionList, type SectionActions } from "@/components/editor/section-canvas"
import { SectionInspector } from "@/components/editor/section-inspector"
import { AddSectionPicker } from "@/components/editor/add-section-picker"
import { toast } from "@/components/toast"
import { errorMessage, fetchJson } from "@/lib/fetch-json"
import { StylesPanel } from "@/components/editor/styles-panel"
import { useWebFonts } from "@/components/editor/font-select"
import { EmailSizeNotice, useCompiledSize } from "@/components/editor/email-size-notice"
import {
  GMAIL_CLIP_MESSAGE,
  estimateSentBytes,
  formatKb,
  gmailClipRisk,
  htmlBytes,
} from "@/lib/email/size"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/coss-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import {
  MoreHorizontalIcon,
  Redo2Icon,
  Undo2Icon,
  ChevronLeftIcon,
  PencilIcon,
  CodeIcon,
  EyeIcon,
  CheckIcon,
  AlertTriangleIcon,
  MonitorIcon,
  SmartphoneIcon,
  SearchIcon
} from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import {
  allBlocks,
  createBlock,
  customiseLegacySection,
  duplicateBlock,
  duplicateSection,
  findBlock,
  initialEmailDocument,
  insertBlockAtIndex,
  insertSection,
  isEmailDocument,
  locateBlockInDocument,
  moveBlockToSection,
  moveSection,
  normalizeDocument,
  reorderBlocks,
  removeBlock,
  removeSection,
  sectionOfBlock,
  updateSection,
  touchDocument,
  updateBlock,
  type EmailBlock,
  type EmailDocument,
  type EmailSection,
  type StoredEmailDocument,
} from "@/lib/email/document"
import { compileEmailDocument } from "@/lib/email/compiler"
import {
  createSaveQueue,
  type SaveQueueState,
} from "@/lib/editor/save-queue"
import { cn } from "@/lib/utils"

type EditorView = "editor" | "html" | "preview"

type PreviewViewport = "desktop" | "mobile"

// One identity for the canvas's unused column callbacks, so they never make
// memoized blocks re-render.
const noop = () => {}

// Clipboard write with an execCommand fallback for non-secure contexts.
async function copyToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const textarea = globalThis.document.createElement("textarea")
  textarea.value = text
  textarea.setAttribute("readonly", "")
  textarea.style.position = "fixed"
  textarea.style.opacity = "0"
  globalThis.document.body.appendChild(textarea)
  textarea.select()
  globalThis.document.execCommand("copy")
  textarea.remove()
}

// A short-lived confirmation in the header. Saving, failed and conflict
// states are not flashes: they come from the save queue and stay up for as
// long as they are true.
type DockFlash = "saved" | "copied" | null

const AUTOSAVE_DELAY_MS = 1500

function sameSaveState(a: SaveQueueState, b: SaveQueueState) {
  return (
    a.status === b.status &&
    a.dirty === b.dirty &&
    a.error?.kind === b.error?.kind &&
    a.error?.message === b.error?.message
  )
}

type ActiveDrag =
  | { kind: "palette"; blockType: EmailBlock["type"] }
  | { kind: "block"; block: EmailBlock; width: number }

type DragData = {
  kind?: "palette" | "block" | "cell"
  blockType?: EmailBlock["type"]
  columnId?: string
  containerId?: string
}

export function EditorShell({
  initialDocument,
  onSave,
  onSaveOnUnload,
  savedLabel = "Saved",
  onExit,
  onSaveAsTemplate,
  mode = "campaign",
  readOnly = false,
  banner,
}: {
  /** Either version; the editor normalizes it to v2 once, on mount. */
  initialDocument?: StoredEmailDocument
  /**
   * Persists the document. Must reject when the save did not land (throw a
   * SaveError from lib/editor/save-queue to say why); the editor only treats
   * a resolved promise as saved.
   */
  onSave?: (doc: EmailDocument) => Promise<void>
  /**
   * Last-resort write when the page is hidden or the editor unmounts with
   * unsaved edits. It cannot be awaited, so it must use something that
   * outlives the page, such as fetch with `keepalive`.
   */
  onSaveOnUnload?: (doc: EmailDocument) => void
  /**
   * Header text after a successful save. Says where the document went when
   * that is not the server, so a browser-only draft isn't taken for a saved
   * template.
   */
  savedLabel?: string
  onExit?: () => void
  onSaveAsTemplate?: (doc: EmailDocument, name: string) => Promise<void>
  mode?: "campaign" | "template-creator" | "template-editor"
  /**
   * Show the document without allowing edits: opens on the preview, hides
   * the canvas, Save and undo, and ignores every change. Used for campaigns
   * that were sent, whose design is the record of what went out.
   */
  readOnly?: boolean
  /** Shown under the header, e.g. why the document is read-only. */
  banner?: React.ReactNode
} = {}) {
  const router = useRouter()
  const [startDocument] = React.useState<EmailDocument>(() =>
    initialDocument ? normalizeDocument(initialDocument) : initialEmailDocument
  )
  const [document, setDocument] = React.useState<EmailDocument>(startDocument)
  const [selectedBlockId, setSelectedBlockId] = React.useState<string>("")
  const [selectedSectionId, setSelectedSectionId] = React.useState<string>("")
  const [rightPanel, setRightPanel] = React.useState<
    "block" | "section" | "theme" | "settings" | null
  >(null)
  const [activeDrag, setActiveDrag] = React.useState<ActiveDrag | null>(null)
  const [insertTarget, setInsertTarget] = React.useState<InsertTarget | null>(null)
  const [dockFlash, setDockFlash] = React.useState<DockFlash>(null)
  const [view, setView] = React.useState<EditorView>(readOnly ? "preview" : "editor")
  const [previewViewport, setPreviewViewport] = React.useState<PreviewViewport>("desktop")
  const [sidebarOpen, setSidebarOpen] = React.useState(true)
  const saveStatusTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const [saveTemplateDialogOpen, setSaveTemplateDialogOpen] = React.useState(false)
  const [templateName, setTemplateName] = React.useState("")
  const [savingTemplate, setSavingTemplate] = React.useState(false)
  const [pasteOpen, setPasteOpen] = React.useState(false)
  const [pasteJsonText, setPasteJsonText] = React.useState("")

  const selectedBlock = findBlock(allBlocks(document), selectedBlockId)
  const selectedLocation = locateBlockInDocument(document, selectedBlockId)
  const selectedIndex = selectedLocation?.index ?? -1
  const selectedSection =
    rightPanel === "section"
      ? document.sections.find((section) => section.id === selectedSectionId)
      : undefined
  const inspectorOpen =
    rightPanel === "theme" ||
    rightPanel === "settings" ||
    Boolean(selectedBlock) ||
    Boolean(selectedSection)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // ── Undo/redo history ────────────────────────────────────────────────────
  // Every edit lands through updateDocument, which snapshots the previous
  // document. Rapid bursts (typing) within 500ms collapse into one undo step.
  // documentRef mirrors the latest document synchronously so multiple edits in
  // one tick (and undo/redo themselves) never read a stale value.
  const HISTORY_LIMIT = 100
  const documentRef = React.useRef(document)
  const historyRef = React.useRef<{
    past: EmailDocument[]
    future: EmailDocument[]
    lastPushAt: number
  }>({ past: [], future: [], lastPushAt: 0 })
  const [historyTick, setHistoryTick] = React.useState(0)

  React.useEffect(() => {
    documentRef.current = document
  }, [document])

  // ── Saving ────────────────────────────────────────────────────────────────
  // All saving goes through one queue (lib/editor/save-queue.ts): edits are
  // written shortly after typing stops, at most one save runs at a time, the
  // newest document is always the one that ends up stored, and only a save
  // that really succeeded clears the unsaved state. Before this, the autosave
  // timer gave up whenever a save was already in flight and was never
  // rescheduled, and a manual Save could start a second PATCH racing the
  // first.
  const onSaveRef = React.useRef(onSave)
  const onSaveOnUnloadRef = React.useRef(onSaveOnUnload)
  const onExitRef = React.useRef(onExit)
  React.useEffect(() => {
    onSaveRef.current = onSave
    onSaveOnUnloadRef.current = onSaveOnUnload
    onExitRef.current = onExit
  }, [onSave, onSaveOnUnload, onExit])

  const [saveState, setSaveState] = React.useState<SaveQueueState>({
    status: "idle",
    dirty: false,
    error: null,
  })
  const flash = React.useCallback((value: Exclude<DockFlash, null>) => {
    setDockFlash(value)
    if (saveStatusTimeoutRef.current) clearTimeout(saveStatusTimeoutRef.current)
    saveStatusTimeoutRef.current = setTimeout(() => {
      setDockFlash(null)
      saveStatusTimeoutRef.current = null
    }, 1400)
  }, [])

  const [saveQueue] = React.useState(() => {
    let lastStatus: SaveQueueState["status"] = "idle"
    return createSaveQueue<EmailDocument>(startDocument, {
      delayMs: AUTOSAVE_DELAY_MS,
      // The page's onSave is the only store. This used to write every
      // document, campaigns included, into one global localStorage key that
      // /editor opened on its next visit — so "New template" showed the last
      // campaign edited in this browser, whoever it belonged to. Pages that
      // want a browser copy keep one themselves (lib/editor/local-draft.ts).
      save: async (doc) => {
        await onSaveRef.current?.(doc)
      },
      onChange: (state) => {
        // The queue reports on every edit; only re-render when what the
        // header shows actually changed.
        setSaveState((current) => (sameSaveState(current, state) ? current : state))
        // Only a save that just finished earns the flash, not edits being
        // discarded on "Leave anyway".
        if (state.status === "saved" && lastStatus === "saving") flash("saved")
        lastStatus = state.status
      },
    })
  })

  // Read through refs so the edit callbacks below stay stable. Without a save
  // handler there is nowhere to write to, so edits are not tracked as unsaved
  // (and the leave-page guard never arms).
  const readOnlyRef = React.useRef(readOnly)
  const persistsRef = React.useRef(Boolean(onSave) && !readOnly)
  React.useEffect(() => {
    readOnlyRef.current = readOnly
    persistsRef.current = Boolean(onSave) && !readOnly
  }, [onSave, readOnly])
  const trackEdit = React.useCallback(
    (next: EmailDocument) => {
      if (persistsRef.current) saveQueue.update(next)
    },
    [saveQueue]
  )

  const updateDocument = React.useCallback(
    (updater: (current: EmailDocument) => EmailDocument) => {
      if (readOnlyRef.current) return
      const current = documentRef.current
      const next = updater(current)
      if (next === current) return

      const history = historyRef.current
      const now = Date.now()
      if (now - history.lastPushAt > 500) {
        history.past = [...history.past.slice(-(HISTORY_LIMIT - 1)), current]
      }
      history.lastPushAt = now
      history.future = []

      documentRef.current = next
      setDocument(next)
      setHistoryTick((tick) => tick + 1)
      trackEdit(next)
    },
    [trackEdit]
  )

  const undo = React.useCallback(() => {
    if (readOnlyRef.current) return
    const history = historyRef.current
    const previous = history.past[history.past.length - 1]
    if (!previous) return
    history.past = history.past.slice(0, -1)
    history.future = [...history.future, documentRef.current]
    history.lastPushAt = 0
    documentRef.current = previous
    setDocument(previous)
    setHistoryTick((tick) => tick + 1)
    trackEdit(previous)
  }, [trackEdit])

  const redo = React.useCallback(() => {
    if (readOnlyRef.current) return
    const history = historyRef.current
    const next = history.future[history.future.length - 1]
    if (!next) return
    history.future = history.future.slice(0, -1)
    history.past = [...history.past, documentRef.current]
    history.lastPushAt = 0
    documentRef.current = next
    setDocument(next)
    setHistoryTick((tick) => tick + 1)
    trackEdit(next)
  }, [trackEdit])

  void historyTick // state exists to refresh canUndo/canRedo below
  const canUndo = historyRef.current.past.length > 0
  const canRedo = historyRef.current.future.length > 0

  // Ctrl/Cmd+Z to undo, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y to redo. Text fields
  // and the rich-text editor keep their own native undo, so skip those.
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === "z" && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [undo, redo])

  React.useEffect(() => {
    return () => {
      if (saveStatusTimeoutRef.current) {
        clearTimeout(saveStatusTimeoutRef.current)
      }
    }
  }, [])

  const saveNow = React.useCallback(() => {
    void saveQueue.flush()
  }, [saveQueue])

  // When the editor goes away with edits still unsaved — the tab is closed or
  // navigated away from, or the component unmounts through some route other
  // than the back chevron (browser Back, a link) — make one last attempt that
  // does not depend on this page staying alive. A pending autosave timer is
  // cancelled rather than left to fire into an unmounted editor.
  React.useEffect(() => {
    const saveOnUnload = () => {
      // A conflict or a locked document: writing would overwrite someone
      // else's save or be refused, so don't.
      if (saveQueue.getState().status === "blocked") return
      const pending = saveQueue.pendingDocument()
      if (pending) onSaveOnUnloadRef.current?.(pending)
    }
    // A hidden tab may be frozen or discarded without another event, so save
    // normally while the page is still alive to hear the answer.
    const onVisibilityChange = () => {
      if (globalThis.document.visibilityState === "hidden" && saveQueue.isDirty()) {
        void saveQueue.flush()
      }
    }
    window.addEventListener("pagehide", saveOnUnload)
    globalThis.document.addEventListener("visibilitychange", onVisibilityChange)
    return () => {
      window.removeEventListener("pagehide", saveOnUnload)
      globalThis.document.removeEventListener("visibilitychange", onVisibilityChange)
      saveQueue.cancelScheduled()
      saveOnUnload()
    }
  }, [saveQueue])

  // Last line of defence: if edits are still unwritten — because autosave has
  // not fired yet, a save is in flight, or the last save failed — make the
  // browser ask before the tab goes.
  React.useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!saveQueue.isDirty()) return
      event.preventDefault()
      // Legacy browsers need returnValue set; modern ones ignore the string
      // and show their own wording.
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [saveQueue])

  const copyTemplateJson = React.useCallback(async () => {
    await copyToClipboard(JSON.stringify(documentRef.current, null, 2))
    flash("copied")
  }, [flash])

  // What the HTML and Preview views show — the exact compiler output that a
  // send would use, recompiled whenever the document changes.
  const compiled = React.useMemo(
    () => (view === "editor" ? null : compileEmailDocument(document)),
    [view, document]
  )

  const copyCompiledHtml = React.useCallback(async () => {
    await copyToClipboard(compileEmailDocument(documentRef.current).html)
    flash("copied")
  }, [flash])

  const handlePasteJson = React.useCallback(() => {
    try {
      const parsed = JSON.parse(pasteJsonText)
      if (isEmailDocument(parsed)) {
        // Normalized like every other way a document comes in: either
        // version, with defaults for fields it lacks. Through updateDocument
        // so a bad paste is one Ctrl+Z away from undone.
        updateDocument(() => normalizeDocument(parsed))
        setPasteOpen(false)
        setPasteJsonText("")
      } else {
        void alertDialog({
          title: "Invalid template JSON",
          description: "The pasted JSON is not a valid email template structure.",
        })
      }
    } catch {
      void alertDialog({
        title: "Invalid JSON",
        description: "The pasted text could not be parsed as JSON.",
      })
    }
  }, [pasteJsonText, updateDocument])

  const handleSaveAsTemplateSubmit = React.useCallback(async () => {
    if (!templateName.trim()) return
    setSavingTemplate(true)
    try {
      if (onSaveAsTemplate) {
        await onSaveAsTemplate(document, templateName)
      }
      setSaveTemplateDialogOpen(false)
    } catch (err) {
      console.error(err)
    } finally {
      setSavingTemplate(false)
    }
  }, [templateName, document, onSaveAsTemplate])

  const renameDocument = React.useCallback(
    (name: string) =>
      updateDocument((current) => touchDocument({ ...current, name })),
    [updateDocument]
  )

  // In-app navigation does not fire beforeunload, and the back chevron used to
  // leave at once, dropping whatever the 1.5s autosave had not written yet.
  // Leaving now saves first and waits for it (the header shows "Saving…");
  // only if that fails does it ask whether to leave anyway.
  const leavingRef = React.useRef(false)
  const leaveEditor = React.useCallback(async () => {
    if (leavingRef.current) return
    leavingRef.current = true
    try {
      const saved = await saveQueue.flush()
      if (!saved) {
        const message =
          saveQueue.getState().error?.message ?? "Your latest changes could not be saved."
        const leave = await confirmDialog({
          title: "Leave without saving?",
          description: `${message} If you leave now, your latest changes will be lost.`,
          confirmLabel: "Leave anyway",
          cancelLabel: "Stay",
          destructive: true,
        })
        if (!leave) return
        // The user chose to drop these edits; the unmount flush must not
        // send them anyway.
        saveQueue.discard()
      }
      if (onExitRef.current) {
        onExitRef.current()
      } else {
        router.push("/")
      }
    } finally {
      leavingRef.current = false
    }
  }, [saveQueue, router])

  // Canvas callbacks are stable for the editor's lifetime (they read the
  // selection through a ref), so memoized blocks on the canvas do not
  // re-render just because the document changed somewhere else.
  const selectedBlockIdRef = React.useRef(selectedBlockId)
  const selectedSectionIdRef = React.useRef(selectedSectionId)
  React.useEffect(() => {
    selectedBlockIdRef.current = selectedBlockId
    selectedSectionIdRef.current = selectedSectionId
  }, [selectedBlockId, selectedSectionId])

  /** The section new blocks go into: the selected one, the selected block's, or the last. */
  const targetSection = React.useCallback((current: EmailDocument) => {
    const byId = current.sections.find((s) => s.id === selectedSectionIdRef.current)
    const ofBlock = sectionOfBlock(current, selectedBlockIdRef.current)
    return byId ?? ofBlock ?? current.sections[current.sections.length - 1]
  }, [])

  const addBlock = React.useCallback(
    (type: EmailBlock["type"]) => {
      const block = createBlock(type)
      updateDocument((current) => {
        const section = targetSection(current)
        return insertBlockAtIndex(current, section.id, section.blocks.length, block)
      })
      setSelectedBlockId(block.id)
      setSelectedSectionId("")
      setRightPanel("block")
    },
    [targetSection, updateDocument]
  )

  const columnBlocks = React.useCallback(
    (containerId: string): EmailBlock[] => {
      const sectionId = sectionIdOfContainer(containerId)
      if (sectionId) return document.sections.find((s) => s.id === sectionId)?.blocks ?? []
      for (const block of allBlocks(document)) {
        if (block.type === "columns") {
          const column = block.columns.find((item) => item.id === containerId)
          if (column) return column.blocks
        }
      }
      return []
    },
    [document]
  )

  // A block under the pointer beats the section around it; of several
  // sections (the pointer can only be in one), the one hit.
  const collisionDetection = React.useCallback<CollisionDetection>((args) => {
    const pointerHits = pointerWithin(args)
    const hits = pointerHits.length ? pointerHits : rectIntersection(args)
    const specific = hits.find((hit) => sectionIdOfContainer(String(hit.id)) === null)
    return specific ? [specific] : hits.slice(0, 1)
  }, [])

  const resolveTarget = React.useCallback(
    (active: Active, over: Over): InsertTarget | null => {
      const overData = (over.data.current ?? {}) as DragData
      const sectionId = sectionIdOfContainer(String(over.id))

      if (sectionId) {
        const section = document.sections.find((s) => s.id === sectionId)
        return section ? { containerId: String(over.id), index: section.blocks.length } : null
      }
      if (overData.kind === "block" && overData.containerId) {
        const list = columnBlocks(overData.containerId)
        const index = list.findIndex((block) => block.id === over.id)
        if (index < 0) return null
        const activeRect = active.rect.current.translated
        const activeCenterY = activeRect ? activeRect.top + activeRect.height / 2 : 0
        const overCenterY = over.rect.top + over.rect.height / 2
        const before = activeCenterY < overCenterY
        return {
          containerId: overData.containerId,
          index: before ? index : index + 1,
        }
      }
      return null
    },
    [columnBlocks, document]
  )

  const moveBlockTo = React.useCallback(
    (blockId: string, target: InsertTarget) => {
      const sectionId = sectionIdOfContainer(target.containerId)
      // Blocks move between sections; column cells hold preset content.
      if (!sectionId) return
      // One undo step: the whole move is a single document change.
      updateDocument((current) => moveBlockToSection(current, blockId, sectionId, target.index))
    },
    [updateDocument]
  )

  const handleDragStart = React.useCallback(
    (event: DragStartEvent) => {
      const data = (event.active.data.current ?? {}) as DragData
      if (data.kind === "palette" && data.blockType) {
        setActiveDrag({ kind: "palette", blockType: data.blockType })
        return
      }
      const block = findBlock(allBlocks(document), String(event.active.id))
      if (block) {
        setActiveDrag({
          kind: "block",
          block,
          width: event.active.rect.current.initial?.width ?? document.settings.maxWidth,
        })
      }
    },
    [document]
  )

  const handleDragOver = React.useCallback(
    (event: DragOverEvent) => {
      const { active, over } = event
      setInsertTarget(over ? resolveTarget(active, over) : null)
    },
    [resolveTarget]
  )

  const handleDragEnd = React.useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event
      const data = (active.data.current ?? {}) as DragData
      const target = over ? resolveTarget(active, over) : null
      const sectionId = target ? sectionIdOfContainer(target.containerId) : null

      if (data.kind === "palette" && data.blockType && target && sectionId) {
        const block = createBlock(data.blockType)
        updateDocument((current) => insertBlockAtIndex(current, sectionId, target.index, block))
        setSelectedBlockId(block.id)
        setSelectedSectionId("")
        setRightPanel("block")
      } else if (data.kind === "block" && target) {
        moveBlockTo(String(active.id), target)
      }

      setActiveDrag(null)
      setInsertTarget(null)
    },
    [moveBlockTo, resolveTarget, updateDocument]
  )

  const handleDragCancel = React.useCallback(() => {
    setActiveDrag(null)
    setInsertTarget(null)
  }, [])

  const handleSelectBlock = React.useCallback((id: string) => {
    setSelectedBlockId(id)
    setSelectedSectionId("")
    setRightPanel("block")
  }, [])
  const handleUpdateBlock = React.useCallback(
    (id: string, updater: (block: EmailBlock) => EmailBlock) =>
      updateDocument((current) => updateBlock(current, id, updater)),
    [updateDocument]
  )
  const handleDuplicateBlock = React.useCallback(
    (id: string) => updateDocument((current) => duplicateBlock(current, id)),
    [updateDocument]
  )
  const handleRemoveSection = React.useCallback(
    (id: string) => {
      updateDocument((current) => removeSection(current, id))
      if (selectedSectionIdRef.current === id) {
        setSelectedSectionId("")
        setRightPanel(null)
      }
    },
    [updateDocument]
  )
  const handleRemoveBlock = React.useCallback(
    async (id: string) => {
      const current = documentRef.current
      const owner = sectionOfBlock(current, id)
      // A section is never empty: deleting its last block offers to delete
      // the section instead.
      if (owner && owner.blocks.length === 1) {
        if (current.sections.length <= 1) return
        const ok = await confirmDialog({
          title: "Delete this section?",
          description: `"${owner.name}" has no other blocks, so deleting this block deletes the section. You can undo it.`,
          confirmLabel: "Delete section",
          cancelLabel: "Keep",
          destructive: true,
        })
        if (!ok) return
        handleRemoveSection(owner.id)
      } else {
        updateDocument((doc) => removeBlock(doc, id))
      }
      if (selectedBlockIdRef.current === id) {
        setSelectedBlockId("")
        setRightPanel(null)
      }
    },
    [handleRemoveSection, updateDocument]
  )
  const handleReorderTop = React.useCallback(
    (from: number, to: number) =>
      updateDocument((current) => reorderBlocks(current, targetSection(current).id, from, to)),
    [targetSection, updateDocument]
  )

  const handleSelectSection = React.useCallback((id: string) => {
    setSelectedSectionId(id)
    setSelectedBlockId("")
    setRightPanel("section")
  }, [])
  // Where the "Add section" picker will insert, or null while it is closed.
  const [pickerIndex, setPickerIndex] = React.useState<number | null>(null)
  const handleAddSection = React.useCallback((index: number) => setPickerIndex(index), [])
  const handlePickSection = React.useCallback(
    (section: EmailSection) => {
      const index = pickerIndex ?? documentRef.current.sections.length
      updateDocument((current) => insertSection(current, index, section))
      setPickerIndex(null)
      handleSelectSection(section.id)
    },
    [handleSelectSection, pickerIndex, updateDocument]
  )
  const handleMoveSection = React.useCallback(
    (id: string, direction: -1 | 1) =>
      updateDocument((current) => {
        const from = current.sections.findIndex((s) => s.id === id)
        return from < 0 ? current : moveSection(current, from, from + direction)
      }),
    [updateDocument]
  )
  const handleDuplicateSection = React.useCallback(
    (id: string) => updateDocument((current) => duplicateSection(current, id)),
    [updateDocument]
  )

  // A copy goes to the workspace's saved sections; the server sanitizes it.
  const saveSectionForReuse = React.useCallback(async (section: EmailSection) => {
    try {
      await fetchJson("/api/sections", {
        method: "POST",
        json: { name: section.name.trim() || "Saved section", section },
      })
      toast.success(`Saved "${section.name}" for reuse`)
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the section."))
    }
  }, [])

  const sectionActions = React.useMemo<SectionActions>(
    () => ({
      selectedSectionId,
      onSelectSection: handleSelectSection,
      onAddSection: handleAddSection,
      onMoveSection: handleMoveSection,
      onDuplicateSection: handleDuplicateSection,
      onRemoveSection: handleRemoveSection,
    }),
    [
      selectedSectionId,
      handleSelectSection,
      handleAddSection,
      handleMoveSection,
      handleDuplicateSection,
      handleRemoveSection,
    ]
  )

  const canvasValue = React.useMemo<CanvasContextValue>(
    () => ({
      document,
      selectedBlockId,
      insertTarget,
      onSelect: handleSelectBlock,
      onUpdateBlock: handleUpdateBlock,
      onDuplicate: handleDuplicateBlock,
      onRemove: handleRemoveBlock,
      onReorderTop: handleReorderTop,
      onReorderColumn: noop,
      onAddToColumn: noop,
    }),
    [
      document,
      insertTarget,
      selectedBlockId,
      handleSelectBlock,
      handleUpdateBlock,
      handleDuplicateBlock,
      handleRemoveBlock,
      handleReorderTop,
    ]
  )

  return (
    <EditorToolbarProvider>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-background">
        <EditorHeader
          documentName={document.name}
          onRename={renameDocument}
          onExit={() => void leaveEditor()}
          onSave={saveNow}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          saveState={saveState}
          flash={dockFlash}
          savedLabel={savedLabel}
          onRetry={saveNow}
          onReload={() => window.location.reload()}
          readOnly={readOnly}
          mode={mode}
          onSaveAndExit={() => void leaveEditor()}
          onSaveAsTemplate={() => {
            setTemplateName(document.name || "")
            setSaveTemplateDialogOpen(true)
          }}
          onCopyJson={() => void copyTemplateJson()}
          onPasteJson={() => setPasteOpen(true)}
          view={view}
          onViewChange={setView}
          viewport={previewViewport}
          onViewportChange={(viewport) => {
            setPreviewViewport(viewport)
            // The device toggle only means anything in the rendered preview,
            // so picking one from another view jumps there.
            setView("preview")
          }}
        />
        {banner}

        <div className="flex-1 min-h-0 flex relative">
          <DndContext
            id="editor-dnd"
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <SidebarProvider
              style={
                {
                  "--sidebar-width": "19rem",
                } as React.CSSProperties
              }
              className="min-h-0 h-full w-full !bg-background border-none"
              // Fold the block library away in HTML/preview — those views are
              // about the output, not editing. The inset keeps a small left
              // margin so its rounded edge never touches the screen.
              open={view === "editor" && sidebarOpen}
              onOpenChange={setSidebarOpen}
            >
              <EditorLeftSidebar
                onAddBlock={addBlock}
                onOpenTheme={() => {
                  setSelectedBlockId("")
                  setRightPanel("theme")
                }}
                onOpenSettings={() => {
                  setSelectedBlockId("")
                  setRightPanel("settings")
                }}
              />
              <SidebarInset className="min-h-0 overflow-hidden flex flex-col bg-background">
                <div className="relative flex min-h-0 flex-1 overflow-hidden">
              {view === "preview" && compiled ? (
                <EmailPreviewPane
                  html={compiled.html}
                  viewport={previewViewport}
                />
              ) : view === "html" && compiled ? (
                <EmailHtmlPane
                  html={compiled.html}
                  onCopy={() => void copyCompiledHtml()}
                />
              ) : (
              <CanvasProvider value={canvasValue}>
                <EmailCanvas
                  document={document}
                  sectionActions={sectionActions}
                  inspectorOpen={inspectorOpen}
                  onCloseInspector={() => {
                    setSelectedBlockId("")
                    setSelectedSectionId("")
                    setRightPanel(null)
                  }}
                />
              </CanvasProvider>
              )}

              {view === "editor" && inspectorOpen && (
                <aside className="absolute right-4 top-4 bottom-4 z-20 flex w-[328px] flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
                  {rightPanel === "theme" ? (
                    <StylesPanel
                      document={document}
                      onUpdateDocument={updateDocument}
                    />
                  ) : rightPanel === "settings" ? (
                    <CampaignSettingsPanel
                      document={document}
                      onUpdateDocument={updateDocument}
                    />
                  ) : selectedSection ? (
                    <SectionInspector
                      key={selectedSection.id}
                      section={selectedSection}
                      document={document}
                      canDelete={document.sections.length > 1}
                      onUpdate={(updater) =>
                        updateDocument((current) => updateSection(current, selectedSection.id, updater))
                      }
                      onCustomise={() => updateDocument((current) => customiseLegacySection(current))}
                      onDuplicate={() => handleDuplicateSection(selectedSection.id)}
                      onDelete={() => handleRemoveSection(selectedSection.id)}
                      onSaveForReuse={() => saveSectionForReuse(selectedSection)}
                      onClose={() => {
                        setSelectedSectionId("")
                        setRightPanel(null)
                      }}
                    />
                  ) : selectedBlock ? (
                    <BlockInspector
                      block={selectedBlock}
                      document={document}
                      onBack={() => {
                        setSelectedBlockId("")
                        setRightPanel(null)
                      }}
                      onMoveUp={() => {
                        if (selectedLocation && selectedIndex > 0) {
                          updateDocument((current) =>
                            reorderBlocks(
                              current,
                              selectedLocation.sectionId,
                              selectedIndex,
                              selectedIndex - 1
                            )
                          )
                        }
                      }}
                      onMoveDown={() => {
                        if (
                          selectedLocation &&
                          selectedIndex >= 0 &&
                          selectedIndex < selectedLocation.siblings.length - 1
                        ) {
                          updateDocument((current) =>
                            reorderBlocks(
                              current,
                              selectedLocation.sectionId,
                              selectedIndex,
                              selectedIndex + 1
                            )
                          )
                        }
                      }}
                      onUpdateDocument={updateDocument}
                    />
                  ) : null}
                </aside>
              )}

            </div>

      <AddSectionPicker
        open={pickerIndex !== null}
        document={document}
        onOpenChange={(open) => {
          if (!open) setPickerIndex(null)
        }}
        onPick={handlePickSection}
      />

      {/* Save as Template Dialog */}
      <Dialog open={saveTemplateDialogOpen} onOpenChange={setSaveTemplateDialogOpen}>
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save as template</DialogTitle>
            <DialogDescription>
              Enter a name for this template to save it to your library.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="template-name-input">Template name</FieldLabel>
              <Input
                id="template-name-input"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="e.g. Monthly Newsletter, Product Promo"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter" && templateName.trim()) handleSaveAsTemplateSubmit();
                }}
              />
            </Field>
          </FieldGroup>
          </DialogPanel>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveTemplateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveAsTemplateSubmit} disabled={savingTemplate || !templateName.trim()}>
              {savingTemplate ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Paste JSON Dialog */}
      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Paste template JSON</DialogTitle>
            <DialogDescription>
              Paste the JSON code of a template below to load it into the editor canvas.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="paste-json-input">JSON Code</FieldLabel>
              <Textarea
                id="paste-json-input"
                value={pasteJsonText}
                onChange={(e) => setPasteJsonText(e.target.value)}
                placeholder='{ "settings": {...}, "blocks": [...] }'
                className="min-h-44 font-mono text-xs p-3 rounded-lg border border-border"
                spellCheck={false}
              />
            </Field>
          </FieldGroup>
          </DialogPanel>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handlePasteJson} disabled={!pasteJsonText.trim()}>
              Import JSON
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
          </SidebarInset>
        </SidebarProvider>

        <DragOverlay dropAnimation={null}>
          {activeDrag?.kind === "block" ? (
            <div
              className="cursor-grabbing overflow-hidden rounded-md bg-card shadow-2xl ring-2 ring-primary"
              style={{
                width: activeDrag.width,
                backgroundColor: document.settings.contentColor,
              }}
            >
              <CanvasBlockPreview
                block={activeDrag.block}
                document={document}
              />
            </div>
          ) : activeDrag?.kind === "palette" ? (
            <PaletteDragChip blockType={activeDrag.blockType} />
          ) : null}
        </DragOverlay>
      </DndContext>
        </div>
      </div>
    </EditorToolbarProvider>
  )
}

function EditorHeader({
  documentName,
  onRename,
  onExit,
  onSave,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  saveState,
  flash,
  savedLabel,
  onRetry,
  onReload,
  readOnly,
  mode,
  onSaveAndExit,
  onSaveAsTemplate,
  onCopyJson,
  onPasteJson,
  view,
  onViewChange,
  viewport,
  onViewportChange,
}: {
  documentName: string
  onRename: (name: string) => void
  onExit?: () => void
  onSave?: () => void
  canUndo?: boolean
  canRedo?: boolean
  onUndo?: () => void
  onRedo?: () => void
  saveState: SaveQueueState
  flash: DockFlash
  savedLabel: string
  onRetry: () => void
  onReload: () => void
  readOnly: boolean
  mode: "campaign" | "template-creator" | "template-editor"
  onSaveAndExit: () => void
  onSaveAsTemplate: () => void
  onCopyJson: () => void
  onPasteJson: () => void
  view: EditorView
  onViewChange: (view: EditorView) => void
  viewport: PreviewViewport
  onViewportChange: (viewport: PreviewViewport) => void
}) {
  const allViews = [
    { id: "editor", label: "Editor", icon: PencilIcon },
    { id: "html", label: "HTML", icon: CodeIcon },
    { id: "preview", label: "Preview", icon: EyeIcon },
  ] as const
  // A read-only document has nothing to edit, so the canvas view is hidden.
  const views = readOnly ? allViews.filter((v) => v.id !== "editor") : allViews
  return (
    <header className="flex h-12 shrink-0 items-center justify-between bg-background px-4">
      {/* Left: Back chevron + Title */}
      <div className="flex items-center gap-3">
        <button
          onClick={onExit}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          type="button"
          title="Leave the editor"
          aria-label="Leave the editor"
        >
          <ChevronLeftIcon className="size-4" />
        </button>
        {readOnly ? (
          <span className="px-1.5 py-0.5 text-sm font-semibold tracking-tight text-foreground">
            {documentName || "Untitled Email"}
          </span>
        ) : (
          <HeaderTitle name={documentName} onRename={onRename} />
        )}
      </div>

      {/* Center: Switcher (Editor / HTML / Preview) */}
      <div className="flex items-center gap-0.5 rounded-lg bg-muted p-1 border border-border/10">
        {views.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onViewChange(id)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3.5 py-1 text-xs transition-colors",
              view === id
                ? "bg-card font-semibold text-foreground shadow-xs border border-border/5"
                : "font-medium text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className={cn("size-3", view === id && "text-primary")} />
            {label}
          </button>
        ))}
      </div>

      {/* Right: Actions, Status & Viewport */}
      <div className="flex items-center gap-3">
        <SaveIndicator
          saveState={saveState}
          flash={flash}
          savedLabel={savedLabel}
          onRetry={onRetry}
          onReload={onReload}
        />

        {/* Undo/Redo Buttons */}
        {!readOnly && (
        <div className="flex items-center gap-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 transition-colors"
            type="button"
            title="Undo"
            aria-label="Undo"
          >
            <Undo2Icon className="size-3.5" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 transition-colors"
            type="button"
            title="Redo"
            aria-label="Redo"
          >
            <Redo2Icon className="size-3.5" />
          </button>
        </div>
        )}

        {/* Vertical Divider */}
        <div className="h-4 w-px bg-border" />

        {/* Device Viewport Toggle (Desktop/Mobile) — drives the preview frame */}
        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-1 border border-border/10">
          <button
            type="button"
            title="Desktop preview"
            aria-label="Desktop preview"
            onClick={() => onViewportChange("desktop")}
            className={cn(
              "flex size-7 items-center justify-center rounded-md transition-colors",
              viewport === "desktop"
                ? "bg-card text-foreground shadow-xs border border-border/5"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <MonitorIcon className="size-3.5" />
          </button>
          <button
            type="button"
            title="Mobile preview"
            aria-label="Mobile preview"
            onClick={() => onViewportChange("mobile")}
            className={cn(
              "flex size-7 items-center justify-center rounded-md transition-colors",
              viewport === "mobile"
                ? "bg-card text-foreground shadow-xs border border-border/5"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <SmartphoneIcon className="size-3.5" />
          </button>
        </div>

        {/* Vertical Divider */}
        <div className="h-4 w-px bg-border" />

        {/* Action Buttons. In template-creator mode the only real persist
            path is "save as template", so that takes the primary slot. */}
        <div className="flex items-center gap-1">
          {readOnly ? null : mode === "template-creator" ? (
            <Button
              onClick={onSaveAsTemplate}
              variant="default"
              size="sm"
              className="h-8 px-4 font-semibold shadow-xs"
            >
              Save as template
            </Button>
          ) : (
            <Button
              onClick={onSave}
              variant="default"
              size="sm"
              className="h-8 px-4 font-semibold shadow-xs"
            >
              Save
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                type="button"
                title="More actions"
                aria-label="More actions"
              >
                <MoreHorizontalIcon className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={onCopyJson}>
                <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} className="size-4 mr-2" />
                Copy JSON
              </DropdownMenuItem>
              {!readOnly && (
                <DropdownMenuItem onClick={onPasteJson}>
                  <HugeiconsIcon icon={LayoutTwoColumnIcon} strokeWidth={2} className="size-4 mr-2" />
                  Paste JSON
                </DropdownMenuItem>
              )}
              {mode !== "template-creator" && !readOnly && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onSaveAndExit}>
                    <HugeiconsIcon icon={DoorOpenIcon} strokeWidth={2} className="size-4 mr-2" />
                    Save and exit
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}

// The header's save status. Failures and conflicts stay visible, with the one
// action that helps, until they are resolved; success just blinks past.
function SaveIndicator({
  saveState,
  flash,
  savedLabel,
  onRetry,
  onReload,
}: {
  saveState: SaveQueueState
  flash: DockFlash
  savedLabel: string
  onRetry: () => void
  onReload: () => void
}) {
  const base = "flex items-center gap-1 text-xs font-medium select-none mr-1.5"
  const action =
    "ml-1 rounded px-1 underline underline-offset-2 hover:bg-muted hover:text-foreground"
  const message = saveState.error?.message

  let content: React.ReactNode = null
  if (saveState.status === "blocked") {
    content = (
      <span className={cn(base, "text-amber-600 dark:text-amber-500")} title={message}>
        <AlertTriangleIcon className="size-3.5" />
        {saveState.error?.kind === "locked" ? "Can no longer be edited" : "Changed elsewhere"}
        <button type="button" className={action} onClick={onReload}>
          Reload
        </button>
      </span>
    )
  } else if (saveState.status === "error") {
    content = (
      <span className={cn(base, "text-destructive")} title={message}>
        <AlertTriangleIcon className="size-3.5" />
        {saveState.error?.kind === "unauthorized" ? "Signed out, not saved" : "Not saved"}
        <button type="button" className={action} onClick={onRetry}>
          Retry
        </button>
      </span>
    )
  } else if (saveState.status === "saving") {
    content = (
      <span className={cn(base, "text-muted-foreground")}>
        <Spinner className="size-3.5" />
        Saving…
      </span>
    )
  } else if (flash) {
    content = (
      <span
        className={cn(
          base,
          flash === "saved" ? "text-emerald-500" : "text-muted-foreground"
        )}
      >
        <CheckIcon className="size-3.5" />
        {flash === "saved" ? savedLabel : "Copied"}
      </span>
    )
  }

  // Polite live region so a failed background save is announced, not just drawn.
  return (
    <div role="status" aria-live="polite" className="contents">
      {content}
    </div>
  )
}

// The document name in the header, editable in place: click to swap the label
// for an input, commit on Enter/blur, Escape to cancel. Renames flow through
// updateDocument so they land in undo history like any other edit.
function HeaderTitle({
  name,
  onRename,
}: {
  name: string
  onRename: (name: string) => void
}) {
  const [draft, setDraft] = React.useState<string | null>(null)

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(name)}
        title="Rename"
        className="rounded-md px-1.5 py-0.5 text-sm font-semibold tracking-tight text-foreground transition-colors hover:bg-muted"
      >
        {name || "Untitled Email"}
      </button>
    )
  }

  const commit = () => {
    const next = draft.trim()
    if (next && next !== name) onRename(next)
    setDraft(null)
  }

  return (
    <Input
      autoFocus
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit()
        if (event.key === "Escape") setDraft(null)
      }}
      className="h-7 w-56 px-2 text-sm font-semibold"
    />
  )
}

// Renders the compiled email exactly as a client would, inside a sandboxed
// iframe so nothing in the output (links, raw-HTML blocks) can act on the app.
function EmailPreviewPane({
  html,
  viewport,
}: {
  html: string
  viewport: PreviewViewport
}) {
  return (
    <div className="flex min-h-0 flex-1 justify-center overflow-hidden bg-muted/30 p-4">
      <iframe
        title="Email preview"
        srcDoc={html}
        sandbox=""
        className={cn(
          "h-full rounded-lg border bg-white shadow-sm transition-[width] duration-200",
          viewport === "mobile" ? "w-[375px]" : "w-full"
        )}
      />
    </div>
  )
}

function EmailHtmlPane({
  html,
  onCopy,
}: {
  html: string
  onCopy: () => void
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between border-b px-4 py-2">
        <p className="text-xs font-medium text-muted-foreground">
          Compiled email HTML — exactly what gets sent · {formatKb(htmlBytes(html))}
          {gmailClipRisk(estimateSentBytes(html)) !== "ok" && (
            <span className="ml-2 font-semibold text-amber-600 dark:text-amber-400">
              {GMAIL_CLIP_MESSAGE}
            </span>
          )}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={onCopy}
        >
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
          Copy HTML
        </Button>
      </div>
      <pre className="min-h-0 flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
        {html}
      </pre>
    </div>
  )
}

function EditorLeftSidebar({
  onAddBlock,
  onOpenTheme,
}: {
  onAddBlock: (type: EmailBlock["type"]) => void
  onOpenTheme: () => void
  // onOpenSettings kept off the params while the Campaign settings button is
  // commented out below; re-add it here (and in the caller) to restore.
  onOpenSettings?: () => void
}) {
  return (
    <Sidebar variant="inset" collapsible="offcanvas" className="top-12 h-[calc(100vh-3rem)] bg-background [&>div]:bg-background">
      <SidebarContent className="overflow-hidden">
        <SidebarGroup className="min-h-0 flex-1 p-0">
          <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-scrollbar]]:hidden">
            <BlockLibrary onAddBlock={onAddBlock} />
          </ScrollArea>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t p-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            className="h-10 flex-1 justify-start px-2 text-sm font-semibold"
            onClick={onOpenTheme}
          >
            <HugeiconsIcon
              icon={PaintBrush01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Edit theme
          </Button>
          {/* Campaign settings — hidden for now (not useful in the editor sidebar).
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-10 w-10"
            title="Campaign settings"
            aria-label="Campaign settings"
            onClick={onOpenSettings}
          >
            <HugeiconsIcon icon={Settings02Icon} strokeWidth={2} />
          </Button>
          */}
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

function BlockLibrary({
  onAddBlock,
}: {
  onAddBlock: (type: EmailBlock["type"]) => void
}) {
  const [searchQuery, setSearchQuery] = React.useState("")

  // Base blocks only. Composites (text section, article card) stay out, so the
  // palette reads as a set of parts rather than a mix of parts and pre-built
  // layouts.
  const editorNewBlocks = React.useMemo(
    () => [
      ...BASE_BLOCKS,
      { type: "columns" as const, label: "Columns", icon: LayoutTwoColumnIcon },
    ],
    [],
  )

  const filteredBlocks = React.useMemo(() => {
    return editorNewBlocks.filter((block) =>
      block.label.toLowerCase().includes(searchQuery.toLowerCase())
    )
  }, [editorNewBlocks, searchQuery])

  return (
    <div className="flex flex-col gap-4 p-3.5">
      {/* Header */}
      <div>
        <p className="text-sm font-bold text-foreground">Content blocks</p>
        <p className="text-[11px] text-muted-foreground/75 mt-0.5">
          Click to add a block to the email.
        </p>
      </div>

      {/* Search Input */}
      <div className="relative">
        <SearchIcon className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/60" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search blocks..."
          className="h-8.5 pl-8 pr-3 text-xs bg-muted/20 border-border/40 focus-visible:bg-background/80"
        />
      </div>

      {/* Grid of Blocks */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-3 px-0.5">
        {filteredBlocks.map(({ type, label, icon }) => (
          <DraggableBlockTile
            key={`${type}-${label}`}
            dragId={`editor-palette:${type}:${label}`}
            blockType={type}
            onAddBlock={onAddBlock}
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/20 text-muted-foreground group-hover:bg-muted/40 group-hover:text-foreground transition-all duration-200">
              <HugeiconsIcon icon={icon} strokeWidth={1.5} className="size-4.5" />
            </div>
            <span className="font-semibold text-xs text-muted-foreground/90 group-hover:text-foreground transition-colors truncate">
              {label === "rawHtml" ? "Code" : label === "articleCard" ? "Article" : label === "paragraph" ? "Text" : label}
            </span>
          </DraggableBlockTile>
        ))}
      </div>
    </div>
  )
}

function DraggableBlockTile({
  dragId,
  blockType,
  onAddBlock,
  children,
}: {
  dragId: string
  blockType: EmailBlock["type"]
  onAddBlock: (type: EmailBlock["type"]) => void
  children: React.ReactNode
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: dragId,
    data: { kind: "palette", blockType },
  })

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={() => onAddBlock(blockType)}
      className={cn(
        "flex touch-none items-center gap-2.5 rounded-xl text-left transition-colors duration-200 hover:bg-muted/45 p-1 active:scale-[0.98] group w-full min-w-0",
        isDragging && "opacity-40"
      )}
    >
      {children}
    </button>
  )
}

function CampaignSettingsPanel({
  document,
  onUpdateDocument,
}: {
  document: EmailDocument
  onUpdateDocument: (updater: (current: EmailDocument) => EmailDocument) => void
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="border-b px-4 py-3">
        <p className="text-sm font-semibold">Settings</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Campaign details and sender information
        </p>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <CampaignSettings
          document={document}
          onUpdateDocument={onUpdateDocument}
        />
      </ScrollArea>
    </div>
  )
}

function CampaignSettings({
  document,
  onUpdateDocument,
}: {
  document: EmailDocument
  onUpdateDocument: (updater: (current: EmailDocument) => EmailDocument) => void
}) {
  return (
    <FieldGroup className="p-3">
      <Field>
        <FieldTitle>Campaign settings</FieldTitle>
      </Field>
      <Field>
        <FieldLabel htmlFor="new-doc-name">Campaign name</FieldLabel>
        <Input
          id="new-doc-name"
          value={document.name}
          onChange={(event) =>
            onUpdateDocument((current) =>
              touchDocument({ ...current, name: event.target.value })
            )
          }
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="new-subject">Subject line</FieldLabel>
        <Input
          id="new-subject"
          value={document.subject}
          onChange={(event) =>
            onUpdateDocument((current) =>
              touchDocument({ ...current, subject: event.target.value })
            )
          }
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="new-from-name">From name</FieldLabel>
        <Input
          id="new-from-name"
          value={document.fromName}
          onChange={(event) =>
            onUpdateDocument((current) =>
              touchDocument({ ...current, fromName: event.target.value })
            )
          }
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="new-from-email">From email</FieldLabel>
        <Input
          id="new-from-email"
          type="email"
          value={document.fromEmail}
          onChange={(event) =>
            onUpdateDocument((current) =>
              touchDocument({ ...current, fromEmail: event.target.value })
            )
          }
        />
      </Field>
    </FieldGroup>
  )
}

function EmailCanvas({
  document,
  sectionActions,
  inspectorOpen,
  onCloseInspector,
}: {
  document: EmailDocument
  sectionActions: SectionActions
  inspectorOpen: boolean
  onCloseInspector: () => void
}) {
  // Web fonts the document uses, loaded so the canvas shows them.
  useWebFonts([
    document.settings.fontFamily,
    document.settings.headingFontFamily,
    ...allBlocks(document).map((block) => (block.type === "heading" ? block.fontFamily : undefined)),
  ])
  const compiledBytes = useCompiledSize(document)
  return (
    <section
      className="flex min-h-0 flex-1 overflow-hidden [&_.ls-hover-drag-handle]:hidden [&_.ls-selected-block-highlight]:shadow-[inset_0_0_0_2px_var(--primary),0_0_0_3px_color-mix(in_oklch,var(--primary),transparent_78%)]"
      style={{ backgroundColor: document.settings.backgroundColor }}
    >
      <div
        className={cn(
          "flex min-h-full w-full flex-col items-center overflow-auto px-8 py-8 transition-[padding] duration-200 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          inspectorOpen && "xl:pr-[376px]"
        )}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            onCloseInspector()
          }
        }}
      >
        <CanvasFormattingToolbar
          onClose={onCloseInspector}
          swatches={[
            { label: "Accent", color: document.settings.accentColor },
            { label: "Link", color: document.settings.linkColor },
            { label: "Text", color: document.settings.textColor },
          ].filter(
            (swatch, index, all) =>
              all.findIndex((other) => other.color.toLowerCase() === swatch.color.toLowerCase()) === index,
          )}
        />
        <SectionList document={document} actions={sectionActions} />
        <div className="pointer-events-none sticky bottom-4 z-30 mt-6 flex w-full justify-center">
          <EmailSizeNotice bytes={compiledBytes} />
        </div>
      </div>
    </section>
  )
}

function PaletteDragChip({ blockType }: { blockType: EmailBlock["type"] }) {
  const entry = CONTENT_BLOCKS.find((block) => block.type === blockType)

  return (
    <div className="flex cursor-grabbing items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs font-medium shadow-xl">
      {entry && (
        <HugeiconsIcon
          icon={entry.icon}
          strokeWidth={1.5}
          className="size-4 text-foreground/60"
        />
      )}
      {BLOCK_LABELS[blockType]}
    </div>
  )
}

function CanvasFormattingToolbar({
  onClose,
  swatches,
}: {
  onClose: () => void
  swatches: { label: string; color: string }[]
}) {
  const { activeEditor } = useEditorToolbar()

  if (!activeEditor) return null

  return (
    <div
      className="sticky top-4 z-30 mb-8 flex w-full justify-center"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border bg-popover px-2 py-1.5 text-popover-foreground shadow-lg">
        <FormattingToolbar editor={activeEditor} swatches={swatches} />
        <Separator orientation="vertical" className="mx-1 data-vertical:h-7" />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClose}
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} data-icon="icon" />
          <span className="sr-only">Close formatting toolbar</span>
        </Button>
      </div>
    </div>
  )
}

