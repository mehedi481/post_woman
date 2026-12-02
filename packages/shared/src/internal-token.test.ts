import { describe, expect, it } from "vitest";
import { signInternalToken, verifyInternalToken } from "./internal-token";

const secret = "x".repeat(40);

describe("internal tokens", () => {
  it("round-trips claims", () => {
    const t = signInternalToken(secret, { sub: "u1", wid: "w1", aud: "http" });
    expect(verifyInternalToken(secret, t, "http")).toMatchObject({
      sub: "u1",
      wid: "w1",
      aud: "http",
    });
  });
  it("rejects wrong secret, audience, tampering and expiry", () => {
    const t = signInternalToken(secret, { sub: "u1", wid: "w1", aud: "http" });
    expect(verifyInternalToken("y".repeat(40), t, "http")).toBeNull();
    expect(verifyInternalToken(secret, t, "ws")).toBeNull();
    const [body, sig] = t.split(".");
    const forged = Buffer.from(
      JSON.stringify({ sub: "admin", wid: "w1", aud: "http", exp: 9e9, jti: "j" }),
    ).toString("base64url");
    expect(verifyInternalToken(secret, `${forged}.${sig}`, "http")).toBeNull();
    expect(verifyInternalToken(secret, `${body}.${sig}.x`, "http")).toBeNull();
    const expired = signInternalToken(secret, { sub: "u1", wid: "w1", aud: "http" }, -10);
    expect(verifyInternalToken(secret, expired, "http")).toBeNull();
  });
});
