/**
 * A MODEL ERROR, SAID IN ONE PLAIN SENTENCE, with whether it is worth trying again.
 *
 * The vendor's client already tries again by itself, with waits, on a timeout, a rate limit, an overload and a dropped
 * connection (READER_MAX_RETRIES times, 2 unless set). What reaches this function is what was left after that. Nothing here
 * tries again: a read that fails says why, stores nothing, and the user reads the file again when the cause is gone.
 */
import Anthropic from "@anthropic-ai/sdk";

export const maxRetries = (): number => {
  const n = Number(process.env.READER_MAX_RETRIES);
  return Number.isInteger(n) && n >= 0 ? n : 2;
};

export type Explained = { said: string; tryAgain: boolean };

/** The most specific kind first. Pure. */
export function explainModelError(e: unknown): Explained {
  if (e instanceof Anthropic.AuthenticationError)
    return { said: "the model vendor did not accept the key. Check ANTHROPIC_API_KEY in .env", tryAgain: false };
  if (e instanceof Anthropic.PermissionDeniedError)
    return {
      said: "the key is not allowed to do this (the model, file upload or code execution may be switched off for it)",
      tryAgain: false,
    };
  if (e instanceof Anthropic.NotFoundError)
    return { said: "the model vendor does not know that model or file. Check READER_MODEL in .env", tryAgain: false };
  if (e instanceof Anthropic.RateLimitError)
    return {
      said: "the model vendor's rate limit was reached, after the tries allowed. Wait a few minutes and read the file again",
      tryAgain: true,
    };
  if (e instanceof Anthropic.BadRequestError)
    return {
      said: `the model vendor refused the request as badly formed (${String(e.message).slice(0, 200)}). This is a fault in Reader or a setting; trying again will not help`,
      tryAgain: false,
    };
  if (e instanceof Anthropic.APIConnectionTimeoutError)
    return {
      said: "the model vendor did not answer in time, after the tries allowed. Read the file again",
      tryAgain: true,
    };
  if (e instanceof Anthropic.APIUserAbortError) return { said: "the read was stopped", tryAgain: true };
  if (e instanceof Anthropic.APIConnectionError)
    return { said: "the model vendor could not be reached. Check the network and read the file again", tryAgain: true };
  if (e instanceof Anthropic.APIError && typeof e.status === "number" && e.status === 413)
    return { said: "the file is too large for the model vendor to take", tryAgain: false };
  if (e instanceof Anthropic.APIError && typeof e.status === "number" && e.status >= 500)
    return {
      said: `the model vendor had a fault of its own (${e.status}), after the tries allowed. Read the file again later`,
      tryAgain: true,
    };
  if (e instanceof Anthropic.APIError)
    return {
      said: `the model vendor answered with an error (${e.status ?? "no status"}: ${String(e.message).slice(0, 200)})`,
      tryAgain: false,
    };
  return { said: (e as Error)?.message ?? String(e), tryAgain: false };
}

/** An error to throw onward, carrying the plain sentence. */
export class ModelError extends Error {
  constructor(
    readonly explained: Explained,
    cause: unknown,
  ) {
    super(explained.said, { cause });
    this.name = "ModelError";
  }
}
