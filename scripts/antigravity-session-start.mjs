#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const pluginRoot = process.env.PLUGIN_ROOT ? resolve(process.env.PLUGIN_ROOT) : resolve(scriptDir, "..");
const routesPath = join(pluginRoot, "skills", "jesus-mode", "references", "routes.md");

function extractAntigravityRoutes(markdown) {
  const startMatch = /^## Antigravity routes\s*$/m.exec(markdown);
  if (!startMatch) return null;
  const rest = markdown.slice(startMatch.index);
  const nextSection = /\n## [^\n]+/.exec(rest.slice(startMatch[0].length));
  return (nextSection ? rest.slice(0, startMatch[0].length + nextSection.index) : rest).trim();
}

try {
  const routesSource = readFileSync(routesPath, "utf8");
  const section = extractAntigravityRoutes(routesSource);
  if (!section) {
    process.stdout.write("{}\n");
    process.exit(0);
  }

  const message = [
    "Jstack Antigravity routing is active for this session (sourced from routes.md).",
    "For any code change, bug fix, investigation, feature, refactor, or PR work beyond a trivial one-line edit or pure Q&A, load the `jesus-mode` skill before starting.",
    "Apply the routing table below unconditionally for all subagents, workflows, swarms, and independent reviews:",
    "",
    section,
  ].join("\n");

  process.stdout.write(
    `${JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: message,
          },
        },
      ],
    })}\n`,
  );
} catch {
  process.stdout.write("{}\n");
}
