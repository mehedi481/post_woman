import { describe, expect, it } from "vitest";
import { cookieHeaderFor, mergeCookies, parseSetCookie } from "../src/modules/cookies/jar";

const url = new URL("https://api.example.com/v1/users/me");

describe("cookie jar", () => {
  it("parses attributes and defaults", () => {
    const c = parseSetCookie("sid=abc; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=60", url, 0);
    expect(c).toMatchObject({
      name: "sid",
      value: "abc",
      domain: "api.example.com",
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
      hostOnly: true,
    });
    expect(c?.expiresAt).toBe(new Date(60_000).toISOString());
    expect(parseSetCookie("a=1", url)?.path).toBe("/v1/users");
  });

  it("rejects foreign domains and insecure secure-cookies", () => {
    expect(parseSetCookie("a=1; Domain=evil.com", url)).toBeNull();
    expect(parseSetCookie("a=1; Domain=com", url)).toBeNull();
    expect(parseSetCookie("a=1; Secure", new URL("http://api.example.com/"))).toBeNull();
    expect(parseSetCookie("a=1; Domain=.example.com", url)?.hostOnly).toBe(false);
  });

  it("selects matching cookies by domain, path, secure and expiry", () => {
    const jar = [
      parseSetCookie("root=1; Path=/", url)!,
      parseSetCookie("v1=2; Path=/v1", url)!,
      parseSetCookie("other=3; Path=/v2", url)!,
      parseSetCookie("parent=4; Domain=example.com; Path=/", url)!,
      parseSetCookie("old=5; Path=/; Max-Age=0", url)!,
    ];
    expect(cookieHeaderFor(url, jar)).toBe("v1=2; root=1; parent=4");
    expect(cookieHeaderFor(new URL("https://www.example.com/"), jar)).toBe("parent=4");
    expect(cookieHeaderFor(new URL("https://notexample.com/"), jar)).toBeNull();
  });

  it("merges and drops expired cookies", () => {
    const a = parseSetCookie("a=1; Path=/", url)!;
    const a2 = parseSetCookie("a=2; Path=/", url)!;
    const gone = parseSetCookie("a=3; Path=/; Max-Age=0", url)!;
    expect(mergeCookies([a], [a2]).map((c) => c.value)).toEqual(["2"]);
    expect(mergeCookies([a], [gone])).toEqual([]);
  });
});
