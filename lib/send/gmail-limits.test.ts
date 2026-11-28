import { describe, expect, it } from "vitest";
import {
  CONSUMER_GMAIL_DAILY_CAP,
  GMAIL_WINDOW_MS,
  isConsumerGmail,
  mailboxDailyCap,
  providerDailyCap,
  windowEndsAt,
  WORKSPACE_GMAIL_DAILY_CAP,
} from "./gmail-limits";
import { PLAN_LIMITS } from "@/lib/plans/limits";

describe("providerDailyCap", () => {
  it("gives consumer Gmail addresses the consumer cap", () => {
    expect(providerDailyCap("someone@gmail.com")).toBe(CONSUMER_GMAIL_DAILY_CAP);
    expect(providerDailyCap("Someone@GoogleMail.com")).toBe(CONSUMER_GMAIL_DAILY_CAP);
  });

  it("treats any other domain as Google Workspace", () => {
    expect(providerDailyCap("team@example.org")).toBe(WORKSPACE_GMAIL_DAILY_CAP);
    expect(isConsumerGmail("team@gmail.com.example.org")).toBe(false);
  });

  it("stays under Gmail's own limits", () => {
    expect(CONSUMER_GMAIL_DAILY_CAP).toBeLessThan(500);
    expect(WORKSPACE_GMAIL_DAILY_CAP).toBeLessThan(2_000);
  });
});

describe("mailboxDailyCap", () => {
  it("holds Free to the plan cap", () => {
    expect(mailboxDailyCap("free", CONSUMER_GMAIL_DAILY_CAP)).toEqual({
      limit: PLAN_LIMITS.free.gmailSendsPerDay,
      setBy: "plan",
    });
    expect(PLAN_LIMITS.free.gmailSendsPerDay).toBe(50);
  });

  it("lets every paid plan send up to the provider cap", () => {
    for (const plan of ["pro", "growth", "business"] as const) {
      expect(mailboxDailyCap(plan, CONSUMER_GMAIL_DAILY_CAP)).toEqual({
        limit: CONSUMER_GMAIL_DAILY_CAP,
        setBy: "provider",
      });
      expect(mailboxDailyCap(plan, WORKSPACE_GMAIL_DAILY_CAP).limit).toBe(
        WORKSPACE_GMAIL_DAILY_CAP,
      );
    }
  });

  it("uses the lower provider cap when it is below the plan cap", () => {
    expect(mailboxDailyCap("free", 20)).toEqual({ limit: 20, setBy: "provider" });
  });

  it("reads an unknown plan as Free", () => {
    expect(mailboxDailyCap("typo", CONSUMER_GMAIL_DAILY_CAP).limit).toBe(50);
  });
});

describe("windowEndsAt", () => {
  const start = new Date("2026-11-29T10:00:00Z");

  it("is 24 hours after the window started", () => {
    expect(windowEndsAt(start, 3, start.getTime() + 1000)?.getTime()).toBe(
      start.getTime() + GMAIL_WINDOW_MS,
    );
  });

  it("is null when nothing was sent, or the window already ran out", () => {
    expect(windowEndsAt(start, 0, start.getTime())).toBeNull();
    expect(windowEndsAt(start, 5, start.getTime() + GMAIL_WINDOW_MS)).toBeNull();
  });
});
