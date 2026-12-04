/**
 * EVERY SETTING, IN ONE PLACE. Reader is set by the environment (a `.env` file in the folder it is run from, read by
 * `env.ts`, or the environment itself). Nothing else in the code reads the environment: a check
 * (`scripts/check-boundaries.mjs`) fails the build if it does, and another (`scripts/check-settings.mjs`) fails it when
 * this list and `.env.example` do not name the same settings.
 *
 * Each is read when it is asked for, not when this file loads, so a `.env` loaded after import still counts.
 */
const env = (name: string): string | undefined => process.env[name] || undefined;

/** The model used when READER_MODEL names none. */
const DEFAULT_MODEL = "claude-opus-5-5";
/** The folder used when READER_DATA names none. */
export const DEFAULT_DATA = ".reader";
const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

export const settings = {
  /** ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN): is a key on file. The key itself is read only by the vendor's own client. */
  hasKey: (): boolean => !!(env("ANTHROPIC_API_KEY") || env("ANTHROPIC_AUTH_TOKEN")),
  /** READER_MODE: standin, anthropic, record or replay; empty when not set. Checked where the model is picked. */
  mode: (): string => (env("READER_MODE") ?? "").toLowerCase(),
  /** READER_OFFLINE: 1 to connect to nothing but this machine (offline.ts). Anything else but 0 is refused, so that a slip of the pen does not leave it off. */
  offline: (): boolean => {
    const o = env("READER_OFFLINE") ?? "0";
    if (o !== "1" && o !== "0") throw new Error(`READER_OFFLINE is "${o}"; it is 1 or 0.`);
    return o === "1";
  },
  /** READER_RECORDINGS: where recorded answers are kept. */
  recordings: (): string => env("READER_RECORDINGS") ?? "eval/recordings",
  /** READER_MODEL: the vendor's model id. */
  model: (): string => env("READER_MODEL") ?? DEFAULT_MODEL,
  /** READER_EFFORT: how hard the model is asked to think. A value that is not one of the five is refused, not passed on. */
  effort: (): (typeof EFFORTS)[number] => {
    const e = env("READER_EFFORT") ?? "high";
    if (!(EFFORTS as readonly string[]).includes(e))
      throw new Error(`READER_EFFORT is "${e}"; it is one of ${EFFORTS.join(", ")}.`);
    return e as (typeof EFFORTS)[number];
  },
  /** READER_DATA: where the database and the original files are kept; none when not set (each command has its own default). */
  dataDir: (): string | undefined => env("READER_DATA"),
  /** READER_MAX_USD_PER_READ: the operator's spending cap for one read, in US dollars; none unless set. */
  maxUsdPerRead: (): number | null => {
    const n = Number(env("READER_MAX_USD_PER_READ"));
    return Number.isFinite(n) && n > 0 ? n : null;
  },
  /** READER_MAX_RETRIES: how many times the vendor's client tries again on a timeout, a rate limit or an overload. */
  maxRetries: (): number => {
    const n = Number(env("READER_MAX_RETRIES"));
    return env("READER_MAX_RETRIES") !== undefined && Number.isInteger(n) && n >= 0 ? n : 2;
  },
  /** READER_STUCK_MS: how long the model's stream may send nothing before the call is given up as stuck. */
  stuckMs: (): number => Number(env("READER_STUCK_MS")) || 600_000,
  /** READER_FIX_MINUTES_MOST: the minutes the model may spend fixing its parser before pages are read one at a time. */
  fixMinutesMost: (fallback: number): number => Number(env("READER_FIX_MINUTES_MOST")) || fallback,
};
