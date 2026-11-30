/**
 * THE QUEUE: files waiting to be read, kept in the database, so that stopping the process loses nothing. Each file is one
 * row with its own state: waiting, reading, done, failed, or interrupted (its process ended part way).
 *
 * AN INTERRUPTED READ BY A MODEL IS NOT READ AGAIN BY ITSELF. It may already have cost money, so a person says so. One read
 * by a column map costs nothing and goes back to waiting.
 *
 * Part of the store: these run SQL through the store's own connection and are reached only through the Store class.
 */
import type { QueueItem, Store } from "../store";
import { alive } from "./shared";

/** A file put in the queue. The same path for the same schema that is already waiting or being read is not added twice. */
export function enqueue(
  s: Store,
  a: { path: string; schema: string; source?: string | null; map?: string | null },
): boolean {
  const there = s.db
    .prepare("SELECT 1 FROM queue WHERE path = ? AND schema = ? AND state IN ('waiting', 'reading', 'interrupted')")
    .get(a.path, a.schema);
  if (there) return false;
  s.db
    .prepare("INSERT INTO queue (path, schema, source, map, state, added_at) VALUES (?, ?, ?, ?, 'waiting', ?)")
    .run(a.path, a.schema, a.source ?? null, a.map ?? null, new Date().toISOString());
  return true;
}

/** Files whose process is gone: those read by a map wait again, the others are interrupted until a person says to read them. */
export function settleDeadQueue(s: Store): number {
  let n = 0;
  for (const r of s.db.prepare("SELECT id, pid, map FROM queue WHERE state = 'reading'").all() as Array<{
    id: number;
    pid: number;
    map: string | null;
  }>) {
    if (alive(r.pid)) continue;
    s.db
      .prepare("UPDATE queue SET state = ?, pid = NULL, said = ? WHERE id = ?")
      .run(
        r.map ? "waiting" : "interrupted",
        r.map ? null : "its process ended part way; it may have cost something, so it is read again only with --again",
        r.id,
      );
    n++;
  }
  return n;
}

/** Interrupted files put back to waiting, on a person's word. */
export function againQueue(s: Store): number {
  return Number(
    s.db.prepare("UPDATE queue SET state = 'waiting', said = NULL WHERE state = 'interrupted'").run().changes,
  );
}

/** The oldest waiting file, taken by this process in one step, so that two processes never take the same one. */
export function takeQueue(s: Store): QueueItem | null {
  const r = s.db
    .prepare(
      "UPDATE queue SET state = 'reading', pid = ? WHERE id = (SELECT id FROM queue WHERE state = 'waiting' ORDER BY id LIMIT 1) RETURNING *",
    )
    .get(process.pid);
  return (r as QueueItem | undefined) ?? null;
}

export function finishQueue(s: Store, id: number, state: "done" | "failed", said: string): void {
  s.db.prepare("UPDATE queue SET state = ?, said = ?, pid = NULL WHERE id = ?").run(state, said, id);
}

export function listQueue(s: Store): QueueItem[] {
  return s.db.prepare("SELECT id, path, schema, source, map, state, said FROM queue ORDER BY id").all() as QueueItem[];
}
