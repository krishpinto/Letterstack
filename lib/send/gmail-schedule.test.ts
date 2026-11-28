import { describe, expect, it } from "vitest";
import { describeGmailSchedule, estimateGmailSchedule, GMAIL_SENDS_PER_HOUR } from "./gmail-schedule";

describe("estimateGmailSchedule", () => {
  it("fits a small campaign in today's allowance", () => {
    expect(estimateGmailSchedule({ recipients: 120, dailyLimit: 450, remainingToday: 450 })).toMatchObject({
      days: 1,
      first: 120,
      perDay: 450,
    });
  });

  it("carries the rest over, a day's cap at a time", () => {
    // 300 left today, then 450, then 250.
    expect(estimateGmailSchedule({ recipients: 1_000, dailyLimit: 450, remainingToday: 300 })).toMatchObject({
      days: 3,
      first: 300,
    });
  });

  it("starts tomorrow when today's allowance is used up", () => {
    expect(estimateGmailSchedule({ recipients: 100, dailyLimit: 50, remainingToday: 0 })).toMatchObject({
      days: 2,
      first: 0,
    });
  });

  it("has nothing to say about an empty audience", () => {
    expect(estimateGmailSchedule({ recipients: 0, dailyLimit: 450, remainingToday: 450 })).toBeNull();
  });

  it("paces sends at several hundred an hour, not in a burst", () => {
    expect(GMAIL_SENDS_PER_HOUR).toBeGreaterThan(500);
    expect(GMAIL_SENDS_PER_HOUR).toBeLessThan(1_500);
  });
});

describe("describeGmailSchedule", () => {
  it("says how long a one-day send takes", () => {
    const text = describeGmailSchedule(estimateGmailSchedule({ recipients: 40, dailyLimit: 450, remainingToday: 450 }));
    expect(text).toBe("Goes out today, paced over about 5 minutes.");
  });

  it("says the number of days and today's share", () => {
    const text = describeGmailSchedule(
      estimateGmailSchedule({ recipients: 1_000, dailyLimit: 450, remainingToday: 300 }),
    );
    expect(text).toBe("This campaign will take 3 days: 300 today, then up to 450 a day.");
  });

  it("does not talk about today for a scheduled send", () => {
    const text = describeGmailSchedule(
      estimateGmailSchedule({ recipients: 1_000, dailyLimit: 450, remainingToday: 450 }),
      { scheduled: true },
    );
    expect(text).toBe("This campaign will take 3 days, up to 450 a day.");
  });

  it("explains a send that has to wait for tomorrow", () => {
    const text = describeGmailSchedule(estimateGmailSchedule({ recipients: 50, dailyLimit: 50, remainingToday: 0 }));
    expect(text).toBe("Today's Gmail allowance is used up, so this starts when it resets and takes 1 day, up to 50 a day.");
  });
});
