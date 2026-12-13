import type { CookieStore } from "iron-session";
import { describe, expect, it } from "vitest";
import { readFlowCookie, writeFlowCookie } from "./flow-cookie";

const password = "session-password-must-be-32-characters";

function memoryStore(): CookieStore {
  const values = new Map<string, string>();

  return {
    get: (name) => {
      const value = values.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name, value) => {
      values.set(name, value);
    },
  };
}

describe("flow cookies", () => {
  it("reads a sealed flow and treats an expired flow as absent", async () => {
    const store = memoryStore();
    const now = 1_700_000_000_000;
    const flow = {
      codeVerifier: "verifier",
      expiresAt: now + 1000,
      nonce: "nonce",
      redirectUri: "https://app.example/api/auth/callback",
      state: "state",
    };

    await writeFlowCookie({
      callbackPath: "/api/auth/callback",
      cookieJar: store,
      flow,
      onUnsealError: () => undefined,
      password,
      secureCookies: false,
    });

    await expect(
      readFlowCookie({
        callbackPath: "/api/auth/callback",
        cookieJar: store,
        now,
        onUnsealError: () => undefined,
        password,
        secureCookies: false,
      })
    ).resolves.toEqual(flow);
    await expect(
      readFlowCookie({
        callbackPath: "/api/auth/callback",
        cookieJar: store,
        now: flow.expiresAt,
        onUnsealError: () => undefined,
        password,
        secureCookies: false,
      })
    ).resolves.toBeUndefined();
  });
});
