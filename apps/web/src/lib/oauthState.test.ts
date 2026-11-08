import { describe, it, expect } from "vitest";
import { signOAuthState, verifyOAuthState } from "./oauthState";

describe("OAuth state", () => {
  const s = signOAuthState("t1", "pinterest", "gizli", 1000);
  it("geçerli imzayı kabul eder", () => expect(verifyOAuthState(s, "pinterest", "gizli", 2000)).toBe("t1"));
  it("başka amaç, sır, süresi geçmiş ya da bozuk değeri reddeder", () => {
    expect(verifyOAuthState(s, "google-ads", "gizli", 2000)).toBeNull();
    expect(verifyOAuthState(s, "pinterest", "baska", 2000)).toBeNull();
    expect(verifyOAuthState(s, "pinterest", "gizli", 1000 + 16 * 60_000)).toBeNull();
    expect(verifyOAuthState(`${s}x`, "pinterest", "gizli", 2000)).toBeNull();
    expect(verifyOAuthState("bozuk", "pinterest", "gizli", 2000)).toBeNull();
  });
});
