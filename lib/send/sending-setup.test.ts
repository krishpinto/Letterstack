import { describe, expect, it } from "vitest";

import {
  hasChosenSender,
  sendingSetupSkipKey,
  shouldShowSendingChooser,
  type ChooserContext,
} from "./sending-setup";

const none = { domainCount: 0, sharedLocalPart: null, activeMailboxCount: 0 };

describe("hasChosenSender", () => {
  it("is false for a new workspace on the platform default", () => {
    expect(hasChosenSender(none)).toBe(false);
  });

  it("counts a connected domain, even before it verifies", () => {
    expect(hasChosenSender({ ...none, domainCount: 1 })).toBe(true);
  });

  it("counts the workspace's own LetterStack address", () => {
    expect(hasChosenSender({ ...none, sharedLocalPart: "northfield-arts" })).toBe(true);
  });

  it("does not count an empty local part", () => {
    expect(hasChosenSender({ ...none, sharedLocalPart: "" })).toBe(false);
  });

  it("counts a working Gmail account", () => {
    expect(hasChosenSender({ ...none, activeMailboxCount: 1 })).toBe(true);
  });
});

describe("shouldShowSendingChooser", () => {
  const fresh: ChooserContext = {
    hasSender: false,
    canManage: true,
    skipped: false,
    forced: false,
    returningFromGmail: false,
  };

  it("shows for an owner or admin with no sender yet", () => {
    expect(shouldShowSendingChooser(fresh)).toBe(true);
  });

  it("never nags a workspace that already has a sender", () => {
    expect(shouldShowSendingChooser({ ...fresh, hasSender: true })).toBe(false);
  });

  it("stays away after Skip for now", () => {
    expect(shouldShowSendingChooser({ ...fresh, skipped: true })).toBe(false);
  });

  it("is hidden from members, who can't act on most of it", () => {
    expect(shouldShowSendingChooser({ ...fresh, canManage: false })).toBe(false);
    expect(shouldShowSendingChooser({ ...fresh, canManage: false, forced: true })).toBe(false);
  });

  it("opens on request even after a skip or with a sender", () => {
    expect(shouldShowSendingChooser({ ...fresh, skipped: true, forced: true })).toBe(true);
    expect(shouldShowSendingChooser({ ...fresh, hasSender: true, forced: true })).toBe(true);
  });

  it("steps aside when coming back from Google so the result shows", () => {
    expect(shouldShowSendingChooser({ ...fresh, returningFromGmail: true })).toBe(false);
    expect(shouldShowSendingChooser({ ...fresh, returningFromGmail: true, forced: true })).toBe(false);
  });
});

describe("sendingSetupSkipKey", () => {
  it("is scoped per workspace", () => {
    expect(sendingSetupSkipKey("a")).not.toBe(sendingSetupSkipKey("b"));
  });
});
