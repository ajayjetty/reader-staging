/**
 * A READ NEVER STAYS "RUNNING" AFTER ITS PROCESS HAS ENDED. If the process is told to stop (a time limit, Ctrl-C, a closed
 * terminal), or runs out of anything to wait for with a read unfinished, the run is marked failed with why, and the process
 * ends with a failing exit code. A process killed outright cannot do this; the next open of the store does it instead
 * (`Store.closeDeadRuns`).
 */
import type { Store } from "./store";

const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 } as const;

export function guardRuns(storeOf: () => Store | null, isDone: () => boolean): void {
  const end = (why: string, code: number) => {
    const n = storeOf()?.failOwnRuns(why) ?? 0;
    if (n) console.error(`The read was not finished: ${why}. Nothing of it was stored.`);
    process.exit(code);
  };
  for (const [name, code] of Object.entries(SIGNALS))
    process.once(name, () => end(`the process was told to stop (${name}) while reading`, code));
  process.on("beforeExit", () => {
    if (!isDone()) end("the process had nothing left to wait for before the read finished", 1);
  });
}
