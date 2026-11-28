import { describe, expect, it } from "vitest";
import { formatKb, gmailClipRisk, htmlBytes, GMAIL_CLIP_BYTES, GMAIL_CLIP_WARN_BYTES } from "./size";

describe("Gmail clip risk", () => {
  it("is ok below the warning line, near up to the limit, over past it", () => {
    expect(gmailClipRisk(GMAIL_CLIP_WARN_BYTES - 1)).toBe("ok");
    expect(gmailClipRisk(GMAIL_CLIP_WARN_BYTES)).toBe("near");
    expect(gmailClipRisk(GMAIL_CLIP_BYTES)).toBe("near");
    expect(gmailClipRisk(GMAIL_CLIP_BYTES + 1)).toBe("over");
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
