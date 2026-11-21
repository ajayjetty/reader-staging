/**
 * WHAT A READ COST, AS AN ESTIMATE. The model reports the tokens it used; this table turns them into dollars.
 *
 * It is an ESTIMATE and is called one wherever it is shown: the vendor's bill is the truth. The prices are per million tokens,
 * as listed on the vendor's price page on the date below, and they change. A model not in the table has no estimate (none is
 * made up). Tokens written to the vendor's cache are counted at the plain input price, which may understate them.
 */
export const PRICES_AS_OF = "2026-11-03";
export const PRICES_SOURCE = "https://platform.claude.com/docs/en/about-claude/pricing";

/** US dollars per million tokens: input, output, and input read back from the vendor's cache. */
export const PRICES: Readonly<Record<string, { input: number; output: number; cacheRead: number }>> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
};

/** What the model said it used for one read, summed over its calls. `complete` is false when a call was ended before it reported. */
export type Usage = { model: string; calls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; complete: boolean };
export const noUsage = (model: string): Usage => ({ model, calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, complete: true });
export function addUsage(a: Usage, b: Partial<Usage> | undefined): Usage {
  if (!b) return a;
  return { model: a.model, calls: a.calls + (b.calls ?? 1), inputTokens: a.inputTokens + (b.inputTokens ?? 0), outputTokens: a.outputTokens + (b.outputTokens ?? 0),
    cacheReadTokens: a.cacheReadTokens + (b.cacheReadTokens ?? 0), cacheWriteTokens: a.cacheWriteTokens + (b.cacheWriteTokens ?? 0), complete: a.complete && b.complete !== false };
}

/** The estimate in US dollars, or null when the model has no price on file. Pure. */
export function estimateUsd(u: Usage): number | null {
  const p = PRICES[u.model];
  if (!p) return null;
  const usd = ((u.inputTokens + u.cacheWriteTokens) * p.input + u.outputTokens * p.output + u.cacheReadTokens * p.cacheRead) / 1_000_000;
  return Math.round(usd * 10_000) / 10_000;
}

/** The estimate said in words. */
export function costSaid(u: Usage): string {
  if (!u.calls) return "no model call was made";
  const usd = estimateUsd(u);
  const tokens = `${u.inputTokens.toLocaleString("en-US")} tokens in, ${u.outputTokens.toLocaleString("en-US")} out${u.cacheReadTokens ? `, ${u.cacheReadTokens.toLocaleString("en-US")} read from cache` : ""}, ${u.calls} call${u.calls === 1 ? "" : "s"}`;
  return `${tokens}; ${usd == null ? `no price on file for ${u.model}, so no estimate` : `about $${usd.toFixed(4)} (an estimate at the prices listed on ${PRICES_AS_OF}; the vendor's bill is the truth)`}${u.complete ? "" : "; a call was ended before it reported its use, so this is short"}`;
}
