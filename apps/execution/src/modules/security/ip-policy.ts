import ipaddr from "ipaddr.js";

export interface IpPolicyOptions {
  allowPrivateNetworks: boolean;
  allowedCidrs: [ipaddr.IPv4 | ipaddr.IPv6, number][];
}

/** Ranges that stay blocked even when private networks are allowed (cloud metadata etc.). */
const ALWAYS_BLOCKED_V4 = new Set([
  "linkLocal",
  "unspecified",
  "broadcast",
  "multicast",
  "reserved",
]);
const ALWAYS_BLOCKED_V6 = new Set(["linkLocal", "unspecified", "multicast", "reserved"]);
/** Ranges unlocked by EXECUTION_ALLOW_PRIVATE_NETWORKS. */
const PRIVATE_V4 = new Set(["private", "loopback", "carrierGradeNat"]);
const PRIVATE_V6 = new Set(["uniqueLocal", "loopback"]);

/** Well-known metadata addresses, blocked unconditionally (also covered by range checks). */
const METADATA_ADDRESSES = new Set([
  "169.254.169.254",
  "169.254.170.2",
  "100.100.100.200",
  "fd00:ec2::254",
]);

export function parseCidrs(list: string): IpPolicyOptions["allowedCidrs"] {
  return list
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((c) => ipaddr.parseCIDR(c));
}

export type IpVerdict = { allowed: true } | { allowed: false; reason: string };

/**
 * Decides whether an outbound connection to `address` is permitted. The default policy only
 * allows globally routable unicast addresses.
 */
export function checkIp(address: string, opts: IpPolicyOptions): IpVerdict {
  let ip: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    ip = ipaddr.parse(address);
  } catch {
    return { allowed: false, reason: `Unparseable address ${address}` };
  }
  // Normalize IPv4-mapped IPv6 (::ffff:127.0.0.1) so it can't bypass IPv4 rules.
  if (ip.kind() === "ipv6" && (ip as ipaddr.IPv6).isIPv4MappedAddress()) {
    ip = (ip as ipaddr.IPv6).toIPv4Address();
  }
  const normalized = ip.toNormalizedString();
  if (METADATA_ADDRESSES.has(normalized) || METADATA_ADDRESSES.has(ip.toString())) {
    return { allowed: false, reason: "cloud metadata endpoints are blocked" };
  }
  const range = ip.range();
  const isV4 = ip.kind() === "ipv4";
  if ((isV4 ? ALWAYS_BLOCKED_V4 : ALWAYS_BLOCKED_V6).has(range)) {
    return { allowed: false, reason: `${range} addresses are blocked` };
  }
  for (const [net, bits] of opts.allowedCidrs) {
    if (net.kind() === ip.kind() && ip.match(net as never, bits)) return { allowed: true };
  }
  if (range === "unicast") return { allowed: true };
  if (opts.allowPrivateNetworks && (isV4 ? PRIVATE_V4 : PRIVATE_V6).has(range))
    return { allowed: true };
  return {
    allowed: false,
    reason: `${range} addresses are blocked${(isV4 ? PRIVATE_V4 : PRIVATE_V6).has(range) ? " (private network access is disabled on this server)" : ""}`,
  };
}
