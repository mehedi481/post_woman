import { describe, expect, it } from "vitest";
import { checkIp, parseCidrs } from "../src/modules/security/ip-policy";
import { assertUrlAllowed, createGuardedLookup } from "../src/modules/security/guard";

const strict = { allowPrivateNetworks: false, allowedCidrs: [] };
const permissive = { allowPrivateNetworks: true, allowedCidrs: [] };

describe("checkIp (default policy)", () => {
  it.each([
    "127.0.0.1",
    "127.1.2.3",
    "10.0.0.5",
    "172.16.3.4",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.100.100.200",
    "0.0.0.0",
    "255.255.255.255",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd00:ec2::254",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::ffff:169.254.169.254",
    "198.18.0.1",
    "240.0.0.1",
  ])("blocks %s", (ip) => {
    expect(checkIp(ip, strict).allowed).toBe(false);
  });

  it.each(["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:4700:4700::1111"])("allows %s", (ip) => {
    expect(checkIp(ip, strict).allowed).toBe(true);
  });
});

describe("checkIp (private networks allowed)", () => {
  it("allows RFC1918 and loopback", () => {
    expect(checkIp("10.0.0.5", permissive).allowed).toBe(true);
    expect(checkIp("127.0.0.1", permissive).allowed).toBe(true);
    expect(checkIp("::1", permissive).allowed).toBe(true);
  });
  it("still blocks metadata and link-local", () => {
    expect(checkIp("169.254.169.254", permissive).allowed).toBe(false);
    expect(checkIp("fd00:ec2::254", permissive).allowed).toBe(false);
    expect(checkIp("100.100.100.200", permissive).allowed).toBe(false);
    expect(checkIp("fe80::1", permissive).allowed).toBe(false);
  });
});

describe("CIDR allowlist", () => {
  it("allows a configured range only", () => {
    const opts = { allowPrivateNetworks: false, allowedCidrs: parseCidrs("10.20.0.0/16") };
    expect(checkIp("10.20.1.1", opts).allowed).toBe(true);
    expect(checkIp("10.21.1.1", opts).allowed).toBe(false);
  });
});

describe("assertUrlAllowed", () => {
  it("rejects non-http schemes, IP literals in blocked ranges and localhost", () => {
    expect(() => assertUrlAllowed(new URL("file:///etc/passwd"), strict)).toThrow(/protocol/);
    expect(() => assertUrlAllowed(new URL("gopher://x/"), strict)).toThrow(/protocol/);
    expect(() => assertUrlAllowed(new URL("http://127.0.0.1:8080/"), strict)).toThrow(
      /not allowed/,
    );
    expect(() => assertUrlAllowed(new URL("http://[::1]/"), strict)).toThrow(/not allowed/);
    expect(() => assertUrlAllowed(new URL("http://0x7f.1/"), strict)).toThrow(/not allowed/);
    expect(() => assertUrlAllowed(new URL("http://2130706433/"), strict)).toThrow(/not allowed/);
    expect(() => assertUrlAllowed(new URL("http://localhost/"), strict)).toThrow(/localhost/);
    expect(() => assertUrlAllowed(new URL("http://api.localhost/"), strict)).toThrow(/localhost/);
    expect(() => assertUrlAllowed(new URL("https://example.com/"), strict)).not.toThrow();
  });
});

describe("guarded lookup", () => {
  function lookup(host: string, policy = strict) {
    return new Promise<{ err: Error | null; address: string }>((resolve) => {
      createGuardedLookup(policy)(host, {}, (err, address) =>
        resolve({ err, address: String(address) }),
      );
    });
  }
  it("blocks names that resolve to loopback", async () => {
    const r = await lookup("localhost");
    expect(r.err?.name).toBe("BlockedDestinationError");
  });
  it("reports DNS failures", async () => {
    const r = await lookup("does-not-exist.invalid");
    expect(r.err?.name).toBe("DnsFailureError");
  });
  it("permits loopback names when private networks are allowed", async () => {
    const r = await lookup("localhost", permissive);
    expect(r.err).toBeNull();
  });
});
