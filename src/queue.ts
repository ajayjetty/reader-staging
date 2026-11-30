/** The queue run: every waiting file read, one at a time, until none is left or the signal says stop (after the file in hand). */
import { existsSync, readFileSync } from "node:fs";
import type { Reader } from "./index";
import { loadSchema } from "./schema";
import type { QueueItem } from "./store";

export async function runQueue(
  reader: Reader,
  opts: { again?: boolean; signal?: AbortSignal; onItem?: (item: QueueItem, said: string, ok: boolean) => void } = {},
): Promise<{ done: number; failed: number; interrupted: number; waiting: number }> {
  reader.store.settleDeadQueue();
  if (opts.again) reader.store.againQueue();
  while (!opts.signal?.aborted) {
    const item = reader.store.takeQueue();
    if (!item) break;
    let ok = false,
      said: string;
    if (!existsSync(item.path)) said = `${item.path} is not there any more.`;
    else
      try {
        const r = await reader.read({
          file: item.path,
          schema: loadSchema(item.schema),
          sourceKind: item.source,
          ...(item.map ? { map: JSON.parse(readFileSync(item.map, "utf8")) as unknown } : {}),
        });
        ok = r.status !== "failed";
        said = r.message;
      } catch (e) {
        said = (e as Error)?.message ?? String(e);
      }
    reader.store.finishQueue(item.id, ok ? "done" : "failed", said);
    opts.onItem?.(item, said, ok);
  }
  const all = reader.store.listQueue();
  const n = (st: QueueItem["state"]) => all.filter((i) => i.state === st).length;
  return { done: n("done"), failed: n("failed"), interrupted: n("interrupted"), waiting: n("waiting") };
}
