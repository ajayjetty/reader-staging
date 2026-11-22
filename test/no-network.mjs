// NO TEST REACHES OUTSIDE THIS MACHINE (QUALITY.md check C1). Loaded before every test process and every process a test
// starts. A connection to anything but this machine throws, so a test that tried to use the network would fail.
import net from "node:net";

const connect = net.Socket.prototype.connect;
const here = new Set(["127.0.0.1", "::1", "localhost"]);
net.Socket.prototype.connect = function (...args) {
  const o = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof o === "object" && o !== null ? o.host : typeof args[1] === "string" ? args[1] : undefined;
  const isPath = typeof o === "object" && o !== null ? o.path != null : typeof o === "string";
  if (!isPath && host !== undefined && !here.has(host))
    throw new Error(`A test tried to reach ${host}. Tests use no network.`);
  return connect.apply(this, args);
};
