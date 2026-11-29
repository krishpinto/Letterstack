// Locks the compiled HTML and plain text of every starter template and of a
// few documents shaped like older saves. A stored document must keep
// compiling to the same email unless it opts into a newer property, so any
// change to these files has to be deliberate — and explained in its commit.
//
// The files live in __snapshots__/compiled/. To accept an intended change,
// run `npx vitest run lib/email/compiler.snapshot.test.ts -u` and review the
// diff before committing it.

import { describe, expect, it, vi } from "vitest";

// The social icon base URL is read from APP_URL when the compiler module
// loads; pin it so the output doesn't depend on the shell running the tests.
vi.hoisted(() => {
  delete process.env.APP_URL;
});

import { compileEmailDocument } from "./compiler";
import { initialEmailDocument, normalizeDocument } from "./document";
import { ALL_PREBUILT_TEMPLATES, blankDocument } from "./templates";
import { SAVED_DOCUMENT_FIXTURES } from "./__fixtures__/saved-documents";
import { SECTIONED_DOCUMENT_FIXTURES } from "./__fixtures__/sectioned-documents";

const DIR = "./__snapshots__/compiled";

const CASES = [
  ...ALL_PREBUILT_TEMPLATES.map((t) => ({ id: `template-${t.id}`, build: t.build })),
  { id: "template-blank", build: blankDocument },
  { id: "initial-document", build: () => structuredClone(initialEmailDocument) },
  ...SAVED_DOCUMENT_FIXTURES.map((f) => ({
    id: `saved-${f.id}`,
    // Stored documents go through normalizeDocument() on their way to the
    // compiler everywhere the app loads them.
    build: () => normalizeDocument(structuredClone(f.document)),
  })),
  // Documents that use sections: the section layout, not the classic frame.
  ...SECTIONED_DOCUMENT_FIXTURES.map((f) => ({
    id: `sectioned-${f.id}`,
    build: () => normalizeDocument(structuredClone(f.document)),
  })),
];

describe.each(CASES)("compiled snapshot: $id", ({ id, build }) => {
  it("html", async () => {
    await expect(compileEmailDocument(build()).html).toMatchFileSnapshot(`${DIR}/${id}.html`);
  });

  it("text", async () => {
    await expect(compileEmailDocument(build()).text).toMatchFileSnapshot(`${DIR}/${id}.txt`);
  });
});
