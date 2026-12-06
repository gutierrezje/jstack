#!/usr/bin/env node

import { readFileSync } from "node:fs";

const FORBIDDEN_PATTERNS = [
  /\bgemini-4-(?:carbon|argon)(?:-[a-z0-9_.-]+)?\b/i,
  /\bgemini-pro-orchestrator(?:-(?:carbon|argon))?(?=$|[\s"'`,;)])/i,
  /\borchestrator\s+(?:carbon|argon)\b/i,
  /\bgemini\s+4\s+(?:carbon|argon)\b/i,
];

function findForbiddenModel(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  for (const pattern of FORBIDDEN_PATTERNS) {
    const match = pattern.exec(value);
    if (match) return match[0];
  }
  return null;
}

function allow() {
  process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
  process.exit(0);
}

function deny(matched) {
  process.stdout.write(
    `${JSON.stringify({
      decision: "deny",
      reason: `Jstack Antigravity routing forbids Carbon and Argon models (matched "${matched}"). Select an allowed Gemini 4 (Neon/Hydrogen) or Claude 5.5 (Opus/Sonnet) model per routes.md (#antigravity-routes).`,
    })}\n`,
  );
  process.exit(0);
}

try {
  const raw = readFileSync(0, "utf8").trim();
  if (!raw) allow();
  const payload = JSON.parse(raw);
  const args = payload?.toolCall?.args ?? {};
  const forbidden = findForbiddenModel(args.model);
  if (forbidden) deny(forbidden);
  allow();
} catch {
  allow();
}
