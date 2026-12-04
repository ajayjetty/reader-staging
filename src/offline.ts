/**
 * OFFLINE, BY THE USER'S WORD (READER_OFFLINE=1): no connection to anything but this machine. It is refused where a connection
 * is opened, so it holds for every library Reader uses, not only for Reader's own code. A model on this machine still answers.
 *
 * What it covers: connections made through Node (http, https, fetch, sockets). It does not cover other programs, or a library
 * with network code of its own outside Node.
 */
import net from "node:net";
import type { Model } from "./extract";

export const OFFLINE_NAME = "offline (no model)";
const here = (host: string): boolean => ["localhost", "::1"].includes(host) || /^127(\.\d{1,3}){3}$/.test(host);

let kept = false;
/** From here on, for as long as the process runs. */
export function keepOffline(): void {
  if (kept) return;
  kept = true;
  const connect = net.Socket.prototype.connect as (...args: unknown[]) => net.Socket;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    // Node passes its own calls as one list: [options, callback].
    const first = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
    const o = typeof first === "object" && first !== null ? (first as { host?: string; path?: string }) : null;
    const host = o ? o.host : typeof args[1] === "string" ? args[1] : undefined;
    // A path is a local socket, not the network. No host at all is this machine.
    if (o?.path == null && host !== undefined && !here(host))
      throw new Error(`READER_OFFLINE is set, so nothing was sent to ${host}`);
    return connect.apply(this, args);
  } as typeof net.Socket.prototype.connect;
}

/** Stands where the real model would: a key is set, and the user has said to stay offline. It refuses, and says why. */
export function offlineModel(): Model {
  const no = async (): Promise<never> => {
    throw new Error(
      "READER_OFFLINE is set, so no model was called. Read a sheet, a CSV or a text table by a column map, or unset it",
    );
  };
  return { name: OFFLINE_NAME, sandbox: no, page: no };
}
