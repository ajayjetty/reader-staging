#!/usr/bin/env node
// Runs the command in this one process. The code is TypeScript, run as it is through tsx; there is no build step.
import { register } from "tsx/esm/api";

// node:sqlite prints an "experimental" warning on Node 22; that one warning is quieted here, for the command only.
const emit = process.emitWarning;
process.emitWarning = (warning, ...rest) => {
  const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type;
  if (type === "ExperimentalWarning" && String(warning).includes("SQLite")) return;
  return emit.call(process, warning, ...rest);
};

register();
await import("../src/cli.ts");
