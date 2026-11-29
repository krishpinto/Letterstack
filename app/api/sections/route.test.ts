import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-helpers", () => ({
  currentOrganizationId: vi.fn(),
}));
vi.mock("@/db/saved-sections", () => ({
  SAVED_SECTION_LIMIT: 200,
  countSavedSections: vi.fn(),
  createSavedSection: vi.fn(),
  deleteSavedSection: vi.fn(),
  listSavedSections: vi.fn(),
}));

import {
  countSavedSections,
  createSavedSection,
  deleteSavedSection,
  listSavedSections,
} from "@/db/saved-sections";
import { currentOrganizationId } from "@/lib/auth-helpers";
import { DELETE } from "./[id]/route";
import { GET, POST } from "./route";

const ID = "3f2b8c1e-4a5d-4e6f-9a0b-1c2d3e4f5a6b";

function post(body: unknown) {
  return POST(
    new Request("http://test/api/sections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function del(id: string) {
  return DELETE(new Request(`http://test/api/sections/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });
}

const section = {
  id: "s1",
  name: "Hero",
  layout: "full",
  backgroundColor: "#1F4D3A",
  padding: { top: 40, right: 0, bottom: 40, left: 0 },
  radius: 0,
  shadow: false,
  mobile: { visibility: "all" },
  blocks: [{ id: "p", type: "paragraph", body: "<p>Hello</p>", align: "left" }],
};

beforeEach(() => {
  vi.mocked(currentOrganizationId).mockResolvedValue("org1");
  vi.mocked(countSavedSections).mockResolvedValue(0);
  vi.mocked(createSavedSection).mockImplementation(async (organizationId, name, s) => ({
    id: ID,
    organizationId,
    name,
    content: { version: 2, section: s },
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
  vi.mocked(createSavedSection).mockClear();
  vi.mocked(deleteSavedSection).mockReset();
});

describe("/api/sections", () => {
  it("needs a signed-in workspace member", async () => {
    vi.mocked(currentOrganizationId).mockResolvedValue(null as never);
    expect((await GET()).status).toBe(401);
    expect((await post({ name: "x", section })).status).toBe(401);
    expect((await del(ID)).status).toBe(401);
    expect(createSavedSection).not.toHaveBeenCalled();
  });

  it("lists only the current workspace's sections", async () => {
    vi.mocked(listSavedSections).mockResolvedValue([]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(listSavedSections).toHaveBeenCalledWith("org1");
  });

  it("saves a sanitized copy under the current workspace", async () => {
    const res = await post({
      name: "  Club hero  ",
      section: {
        ...section,
        legacy: true,
        backgroundColor: `red;" onmouseover="alert(1)`,
        backgroundImage: { src: "javascript:alert(1)" },
        blocks: [...section.blocks, { id: "evil", type: "section" }],
      },
    });
    expect(res.status).toBe(200);
    const [organizationId, name, saved] = vi.mocked(createSavedSection).mock.calls[0];
    expect(organizationId).toBe("org1");
    expect(name).toBe("Club hero");
    expect(saved.name).toBe("Club hero");
    expect(saved).not.toHaveProperty("legacy");
    expect(saved.backgroundColor).toBeUndefined();
    expect(saved.backgroundImage).toBeUndefined();
    expect(saved.blocks.map((b) => b.type)).toEqual(["paragraph"]);
  });

  it("refuses a missing name, a missing section, or one with no blocks", async () => {
    expect((await post({ section })).status).toBe(400);
    expect((await post({ name: "x".repeat(81), section })).status).toBe(400);
    expect((await post({ name: "x" })).status).toBe(400);
    expect((await post({ name: "x", section: { ...section, blocks: [] } })).status).toBe(400);
    expect(createSavedSection).not.toHaveBeenCalled();
  });

  it("refuses a section that is too large", async () => {
    const big = { ...section, blocks: [{ ...section.blocks[0], body: `<p>${"x".repeat(210 * 1024)}</p>` }] };
    expect((await post({ name: "Big", section: big })).status).toBe(413);
  });

  it("stops at the workspace limit", async () => {
    vi.mocked(countSavedSections).mockResolvedValue(200);
    expect((await post({ name: "One more", section })).status).toBe(409);
    expect(createSavedSection).not.toHaveBeenCalled();
  });

  it("deletes only within the workspace, and 404s otherwise", async () => {
    vi.mocked(deleteSavedSection).mockResolvedValue(true);
    expect((await del(ID)).status).toBe(200);
    expect(deleteSavedSection).toHaveBeenCalledWith("org1", ID);

    vi.mocked(deleteSavedSection).mockResolvedValue(false);
    expect((await del(ID)).status).toBe(404);

    vi.mocked(deleteSavedSection).mockClear();
    expect((await del("not-a-uuid")).status).toBe(404);
    expect(deleteSavedSection).not.toHaveBeenCalled();
  });
});
