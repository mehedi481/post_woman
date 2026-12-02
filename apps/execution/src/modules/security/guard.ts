import dns from "node:dns";
import net from "node:net";
import type { LookupFunction } from "node:net";
import { checkIp, type IpPolicyOptions } from "./ip-policy";

export class BlockedDestinationError extends Error {
  readonly code = "BLOCKED_DESTINATION";
  constructor(message: string) {
    super(message);
    this.name = "BlockedDestinationError";
  }
}

export class DnsFailureError extends Error {
  readonly code = "DNS_FAILURE";
  constructor(message: string) {
    super(message);
    this.name = "DnsFailureError";
  }
}

const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "ws:", "wss:"]);

/** Validates scheme, port and IP-literal hosts before any connection attempt. */
export function assertUrlAllowed(url: URL, policy: IpPolicyOptions): void {
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new BlockedDestinationError(`Unsupported protocol ${url.protocol}`);
  }
  if (url.port !== "") {
    const port = Number(url.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new BlockedDestinationError(`Invalid port ${url.port}`);
    }
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "") throw new BlockedDestinationError("URL has no host");
  if (net.isIP(host)) {
    const verdict = checkIp(host, policy);
    if (!verdict.allowed)
      throw new BlockedDestinationError(`Destination ${host} is not allowed: ${verdict.reason}`);
  } else if (/^localhost$|\.localhost$/i.test(host) && !checkIp("127.0.0.1", policy).allowed) {
    // Fast, resolver-independent rejection; the guarded lookup would block it anyway.
    throw new BlockedDestinationError(
      "Destination localhost is not allowed: private network access is disabled",
    );
  }
}

/**
 * DNS lookup used for every outbound socket. It resolves all addresses, rejects the
 * connection if ANY of them is disallowed, and hands only validated addresses to the
 * socket — so the address that was checked is the address that is connected to
 * (no DNS-rebinding window between check and connect).
 */
export function createGuardedLookup(
  policy: IpPolicyOptions,
  onResolved?: (address: string) => void,
): LookupFunction {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) {
        callback(
          new DnsFailureError(`Could not resolve ${hostname}: ${err.code ?? err.message}`),
          "",
          4,
        );
        return;
      }
      if (addresses.length === 0) {
        callback(new DnsFailureError(`No addresses for ${hostname}`), "", 4);
        return;
      }
      for (const a of addresses) {
        const verdict = checkIp(a.address, policy);
        if (!verdict.allowed) {
          callback(
            new BlockedDestinationError(
              `Destination ${hostname} (${a.address}) is not allowed: ${verdict.reason}`,
            ),
            "",
            4,
          );
          return;
        }
      }
      const wantFamily = typeof options === "object" && options.family ? options.family : 0;
      const usable = wantFamily ? addresses.filter((a) => a.family === wantFamily) : addresses;
      const list = usable.length ? usable : addresses;
      onResolved?.(list[0]!.address);
      if (typeof options === "object" && options.all) {
        (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
      } else {
        callback(null, list[0]!.address, list[0]!.family);
      }
    });
  };
}
