/**
 * THE LOG: one JSON object per line on standard error, so that the output of a command stays its own and any collector can
 * read the log. It carries what happened and how long it took. It never carries a value, a file's text or a key: a caller
 * passes names, numbers and statuses only.
 */
export type LogFields = Record<string, string | number | boolean | null>;

export function logLine(level: "info" | "warn" | "error", event: string, fields: LogFields = {}): string {
  return JSON.stringify({ at: new Date().toISOString(), level, event, ...fields });
}
export function log(level: "info" | "warn" | "error", event: string, fields: LogFields = {}): void {
  process.stderr.write(`${logLine(level, event, fields)}\n`);
}
