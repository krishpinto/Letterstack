// Read-only check that a compiler change leaves stored emails unchanged.
//
// Compiles every stored design the way the app does (normalizeDocument, then
// compileEmailDocument) and writes one sha256 per design to a JSON file:
// every campaign, every template, and so every template an automation sends.
// Run it once on `main` and once on a branch, against the same database,
// then compare the two files:
//
//   npx tsx scripts/check-document-parity.ts --out=main.json
//   npx tsx scripts/check-document-parity.ts --out=branch.json
//   npx tsx scripts/check-document-parity.ts --compare main.json branch.json
//
// It only runs SELECTs. Point it at a development database or a Neon branch,
// never at production itself. The output holds ids and hashes, no content;
// keep it on your machine all the same.
import { config } from "dotenv";
config({ path: ".env.local" });

import crypto from "node:crypto";
import fs from "node:fs";
import { neon } from "@neondatabase/serverless";

import { installDnsShim } from "./_dns-shim";
import { compileEmailDocument } from "../lib/email/compiler";
import { normalizeDocument } from "../lib/email/document";

type Hashes = Record<string, string>;

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function collect(out: string) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  console.log(`Reading from ${new URL(url).host}`);
  installDnsShim();
  const sql = neon(url);

  const campaigns = (await sql`select id, status, document from campaigns where document is not null`) as {
    id: string;
    status: string;
    document: unknown;
  }[];
  const templates = (await sql`select id, document from email_templates where document is not null`) as {
    id: string;
    document: unknown;
  }[];
  const flows = (await sql`select flow::text as flow from automations`) as { flow: string }[];
  const automationTemplates = new Set(
    flows.flatMap((row) => [...row.flow.matchAll(/"templateId"\s*:\s*"([0-9a-f-]{36})"/gi)].map((m) => m[1])),
  );

  const hashes: Hashes = {};
  const failures: string[] = [];
  const compile = (key: string, document: unknown) => {
    try {
      const { html, text } = compileEmailDocument(normalizeDocument(structuredClone(document) as never));
      hashes[key] = sha256(`${html}\u0000${text}`);
    } catch (error) {
      failures.push(`${key}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  for (const row of campaigns) compile(`campaign:${row.status}:${row.id}`, row.document);
  for (const row of templates) {
    compile(`template${automationTemplates.has(row.id) ? ":automation" : ""}:${row.id}`, row.document);
  }

  fs.writeFileSync(out, JSON.stringify(hashes, null, 2));
  const count = (prefix: string) => Object.keys(hashes).filter((k) => k.startsWith(prefix)).length;
  console.log(
    `Wrote ${Object.keys(hashes).length} hashes to ${out}: ${count("campaign:")} campaigns, ` +
      `${count("template")} templates (${count("template:automation")} used by automations).`,
  );
  if (failures.length) {
    console.log(`${failures.length} designs failed to compile:\n${failures.join("\n")}`);
    process.exitCode = 1;
  }
}

function compare(a: string, b: string) {
  const left = JSON.parse(fs.readFileSync(a, "utf8")) as Hashes;
  const right = JSON.parse(fs.readFileSync(b, "utf8")) as Hashes;
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  const differ = keys.filter((k) => left[k] !== right[k]);
  console.log(`${keys.length - differ.length} of ${keys.length} designs compile identically.`);
  for (const key of differ) console.log(`  differs: ${key}`);
  if (differ.length) process.exitCode = 1;
}

const args = process.argv.slice(2);
if (args[0] === "--compare" && args.length === 3) {
  compare(args[1], args[2]);
} else {
  const out = args.find((arg) => arg.startsWith("--out="))?.slice("--out=".length);
  if (!out) {
    console.error("Usage: --out=<file.json> | --compare <a.json> <b.json>");
    process.exit(2);
  }
  collect(out).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
