/**
 * WHAT A READ COST, AS AN ESTIMATE. The model reports the tokens it used; this table turns them into dollars.
 *
 * It is an ESTIMATE and is called one wherever it is shown: the vendor's bill is the truth. The prices are per million tokens,
 * as listed on the vendor's price page on the date below, and they change. A model not in the table has no estimate (none is
 * made up). Tokens written to the vendor's cache are counted at the listed five-minute write price.
 */
import { settings } from "../settings";

export const PRICES_AS_OF = "2026-11-03";
export const PRICES_SOURCE = "https://platform.claude.com/docs/en/about-claude/pricing";

/** US dollars per million tokens: input, output, and input read back from the vendor's cache. */
export const PRICES: Readonly<
  Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>
> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
};

/** What the model said it used for one read, summed over its calls. `complete` is false when a call was ended before it reported. */
export type Usage = {
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  complete: boolean;
};
export const noUsage = (model: string): Usage => ({
  model,
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  complete: true,
});
export function addUsage(a: Usage, b: Partial<Usage> | undefined): Usage {
  if (!b) return a;
  return {
    model: a.model,
    calls: a.calls + (b.calls ?? 1),
    inputTokens: a.inputTokens + (b.inputTokens ?? 0),
    outputTokens: a.outputTokens + (b.outputTokens ?? 0),
    cacheReadTokens: a.cacheReadTokens + (b.cacheReadTokens ?? 0),
    cacheWriteTokens: a.cacheWriteTokens + (b.cacheWriteTokens ?? 0),
    complete: a.complete && b.complete !== false,
  };
}

/** The estimate in US dollars, or null when the model has no price on file. Pure. */
export function estimateUsd(u: Usage): number | null {
  const p = PRICES[u.model];
  if (!p) return null;
  const usd =
    (u.inputTokens * p.input +
      u.cacheWriteTokens * p.cacheWrite +
      u.outputTokens * p.output +
      u.cacheReadTokens * p.cacheRead) /
    1_000_000;
  return Math.round(usd * 10_000) / 10_000;
}

/** The estimate said in words. */
export function costSaid(u: Usage): string {
  if (!u.calls) return "no model call was made";
  const usd = estimateUsd(u);
  const tokens = `${u.inputTokens.toLocaleString("en-US")} tokens in, ${u.outputTokens.toLocaleString("en-US")} out${u.cacheReadTokens ? `, ${u.cacheReadTokens.toLocaleString("en-US")} read from cache` : ""}, ${u.calls} call${u.calls === 1 ? "" : "s"}`;
  return `${tokens}; ${usd == null ? `no price on file for ${u.model}, so no estimate` : `about $${usd.toFixed(4)} (an estimate at the prices listed on ${PRICES_AS_OF}; the vendor's bill is the truth)`}${u.complete ? "" : "; a call was ended before it reported its use, so this is short"}`;
}

/** THE SPENDING CAP FOR ONE READ, in US dollars (READER_MAX_USD_PER_READ); none when it is not set. */
export function capUsd(): number | null {
  return settings.maxUsdPerRead();
}

/**
 * Whether a read has reached its cap. A cap needs a price: with a cap set and no price on file for the model, the read is not
 * started at all (startable), since a cap that cannot be kept is worse than none. Pure.
 */
export function overCap(u: Usage, cap: number | null): boolean {
  const usd = estimateUsd(u);
  return cap != null && usd != null && usd >= cap;
}
export function startable(model: string, cap: number | null): string | null {
  return cap != null && !PRICES[model]
    ? `a spending cap is set (READER_MAX_USD_PER_READ) but no price is on file for ${model}, so the cap could not be kept. Unset the cap or choose a model with a price on file`
    : null;
}

/**
 * THE MOST OUTPUT A CALL MAY BE ALLOWED, so that the vendor itself stops it inside the cap: what is left of the cap after the
 * spend so far and the input, at the output price, never more than `most`. Pure.
 */
export function affordableOutput(
  model: string,
  cap: number | null,
  spentUsd: number,
  inputTokens: number,
  most: number,
): number {
  const p = PRICES[model];
  if (cap == null || !p) return most;
  const left = cap - spentUsd - (inputTokens * p.input) / 1_000_000;
  // Nothing left means no call at all: the caller refuses it. Never rounded up to a minimum the cap cannot pay for.
  return Math.max(0, Math.min(most, Math.floor((left * 1_000_000) / p.output)));
}

/**
 * WHAT A RUNNING CALL WILL COST, FROM WHAT THE STREAM SHOWS. The vendor reports a call's full use only as it ends, after its
 * sandbox loop has re-read the whole conversation at each step, so the cap has to look ahead. Each step is billed the
 * conversation so far; the next step is counted before it starts. Characters are taken as three to a token, and the cache
 * is assumed not to help, both on the side of stopping early. Hidden thinking cannot be seen, so this can still run low. Pure.
 */
export function projectedUsd(a: {
  model: string;
  spentUsd: number;
  firstInput: number;
  /** Characters the model wrote so far. */ writtenChars: number;
  /** Characters of tool results it has been given. */ resultChars: number;
  /** Sandbox steps finished so far. */ steps: number;
  /** Conversation size at each finished step, summed, in tokens. */ billedInput: number;
}): number | null {
  const p = PRICES[a.model];
  if (!p) return null;
  const context = a.firstInput + (a.writtenChars + a.resultChars) / 3;
  return a.spentUsd + ((a.billedInput + context) * p.input + (a.writtenChars / 3) * p.output) / 1_000_000;
}
