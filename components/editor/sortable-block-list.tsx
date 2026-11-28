"use client";

import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import type { EmailBlock, EmailDocument, EmailSection } from "@/lib/email/document";
import { CanvasBlock, InsertIndicator } from "./canvas-block";
import {
  BlockCanvasProvider,
  isInsertHere,
  sectionContainerId,
  useRootCanvas,
  type CanvasContextValue,
} from "./canvas-context";

// dnd-kit strategy that disables sibling shifting — the insertion line is the
// single, consistent "where it lands" cue across the canvas and column cells.
const noShift = () => null;

type BlockActions = Pick<
  CanvasContextValue,
  | "onSelect"
  | "onUpdateBlock"
  | "onDuplicate"
  | "onRemove"
  | "onReorderTop"
  | "onReorderColumn"
  | "onAddToColumn"
>;

/**
 * One section's blocks: a sortable list and a drop target of its own, so a
 * block can be dragged within the section or into another one.
 */
export function SectionBlockList({
  section,
  sectionCount,
}: {
  section: EmailSection;
  sectionCount: number;
}) {
  const ctx = useRootCanvas();
  const containerId = sectionContainerId(section.id);
  const { setNodeRef } = useDroppable({ id: containerId, data: { kind: "section", sectionId: section.id } });
  const blocks = section.blocks;

  // What a block needs from the document is its settings (colors, fonts,
  // padding), not the other blocks. This copy changes only when something
  // other than the blocks changes, so editing one block does not hand every
  // other block a new document. `sections` is deliberately empty: a block reads
  // its own content from its `block` prop, never from here. A section's own
  // text colour is the default for its blocks, as in the compiled email.
  const { id, name, subject, fromName, fromEmail, settings } = ctx.document;
  const textColor = section.textColor;
  const documentShell = React.useMemo<EmailDocument>(
    () => ({
      version: 2,
      id,
      name,
      subject,
      fromName,
      fromEmail,
      settings: textColor ? { ...settings, textColor } : settings,
      updatedAt: "",
      sections: [],
    }),
    [id, name, subject, fromName, fromEmail, settings, textColor],
  );

  const {
    onSelect,
    onUpdateBlock,
    onDuplicate,
    onRemove,
    onReorderTop,
    onReorderColumn,
    onAddToColumn,
  } = ctx;
  const actions = React.useMemo<BlockActions>(
    () => ({
      onSelect,
      onUpdateBlock,
      onDuplicate,
      onRemove,
      onReorderTop,
      onReorderColumn,
      onAddToColumn,
    }),
    [onSelect, onUpdateBlock, onDuplicate, onRemove, onReorderTop, onReorderColumn, onAddToColumn],
  );

  // The last block of the last section can't go; the last block of any
  // other section asks to delete the section instead.
  const removable = blocks.length > 1 || sectionCount > 1;

  return (
    <div ref={setNodeRef}>
      <SortableContext items={blocks.map((b) => b.id)} strategy={noShift}>
        {blocks.map((block, index) => (
          <BlockItem
            key={block.id}
            block={block}
            total={blocks.length}
            removable={removable}
            containerId={containerId}
            isSelected={ctx.selectedBlockId === block.id}
            insertBefore={isInsertHere(ctx.insertTarget, containerId, index)}
            documentShell={documentShell}
            actions={actions}
          />
        ))}
        {isInsertHere(ctx.insertTarget, containerId, blocks.length) && <InsertIndicator />}
      </SortableContext>
    </div>
  );
}

/**
 * One top-level block. Memoized on its own inputs, and it gives CanvasBlock a
 * per-block canvas value, so typing in one block re-renders that block only.
 * Every prop here must be stable across unrelated edits: `block` keeps its
 * identity unless it was edited (lib/email/document.ts maps the tree and
 * returns untouched blocks as-is; column blocks are the exception, it copies
 * them on every edit, so they still re-render), and the callbacks come from EditorShell's
 * stable handlers.
 */
const BlockItem = React.memo(function BlockItem({
  block,
  total,
  removable,
  containerId,
  isSelected,
  insertBefore,
  documentShell,
  actions,
}: {
  block: EmailBlock;
  total: number;
  removable: boolean;
  containerId: string;
  isSelected: boolean;
  insertBefore: boolean;
  documentShell: EmailDocument;
  actions: BlockActions;
}) {
  const value = React.useMemo<CanvasContextValue>(
    () => ({
      ...actions,
      document: documentShell,
      selectedBlockId: isSelected ? block.id : "",
      // Only the list draws insertion lines; nothing inside a block reads this.
      insertTarget: null,
    }),
    [actions, documentShell, isSelected, block.id],
  );

  return (
    <div>
      {insertBefore && <InsertIndicator />}
      <BlockCanvasProvider value={value}>
        <CanvasBlock block={block} total={total} removable={removable} containerId={containerId} />
      </BlockCanvasProvider>
    </div>
  );
});
