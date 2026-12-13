import type { CookieStore } from "iron-session";
import { describe, expect, it, vi } from "vitest";
import { readSessionCookie, writeSessionCookie } from "./session-cookie";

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

const session = {
  accessToken: "access",
  accessTokenExpiresAt: Date.now() + 60_000,
  expiresAt: Date.now() + 3_600_000,
  kind: "auth-session" as const,
  providerId: "vercel",
  signedInAt: Date.now(),
  user: { id: "user-1" },
};

describe("session cookies", () => {
  it("round-trips a sealed session and reports a tampered cookie", async () => {
    const store = memoryStore();
    const onUnsealError = vi.fn();

    await writeSessionCookie({
      cookieJar: store,
      data: session,
      lifetimeSeconds: 3600,
      onUnsealError,
      password,
      secureCookies: true,
      sessionMaxAgeSeconds: 3600,
    });

    await expect(
      readSessionCookie({
        cookieJar: store,
        onUnsealError,
        password,
        secureCookies: true,
        sessionMaxAgeSeconds: 3600,
      })
    ).resolves.toMatchObject({ accessToken: "access", user: { id: "user-1" } });

    store.set("__Host-auth-session", "not-a-seal", {});
    await expect(
      readSessionCookie({
        cookieJar: store,
        onUnsealError,
        password,
        secureCookies: true,
        sessionMaxAgeSeconds: 3600,
      })
    ).resolves.toBeUndefined();
    expect(onUnsealError).toHaveBeenCalledWith("invalid", expect.any(Error));
  });
});
