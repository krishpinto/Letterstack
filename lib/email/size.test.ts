import { describe, expect, it } from "vitest";
import {
  estimateSentBytes,
  formatKb,
  gmailClipRisk,
  htmlBytes,
  trackedLinkCount,
  GMAIL_CLIP_RISK_BYTES,
  GMAIL_CLIP_WARN_BYTES,
  TRACKED_LINK_BYTES,
} from "./size";

describe("Gmail clip risk", () => {
  it("is ok below the warning line, near up to the limit, over past it", () => {
    expect(gmailClipRisk(GMAIL_CLIP_WARN_BYTES - 1)).toBe("ok");
    expect(gmailClipRisk(GMAIL_CLIP_WARN_BYTES)).toBe("near");
    expect(gmailClipRisk(GMAIL_CLIP_RISK_BYTES - 1)).toBe("near");
    expect(gmailClipRisk(GMAIL_CLIP_RISK_BYTES)).toBe("over");
  });

  it("adds what click tracking adds to every tracked link", () => {
    const html =
      '<a href="https://a.example">a</a><a href="mailto:x@example.com">m</a>' +
      '<a href="{{unsubscribe_url}}" ses:no-track>u</a><a href="https://b.example" ses:no-track>b</a>' +
      '<a title="x" href="http://c.example">c</a>';
    expect(trackedLinkCount(html)).toBe(2);
    expect(estimateSentBytes(html)).toBe(htmlBytes(html) + 2 * TRACKED_LINK_BYTES);
  });

  it("counts UTF-8 bytes, not characters", () => {
    expect(htmlBytes("é")).toBe(2);
    expect(htmlBytes("→")).toBe(3);
  });

  it("formats sizes for people", () => {
    expect(formatKb(2048)).toBe("2.0 KB");
    expect(formatKb(104 * 1024)).toBe("104 KB");
  });
});
