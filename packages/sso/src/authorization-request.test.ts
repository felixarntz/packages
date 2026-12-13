import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAuthorizationRequest } from "./authorization-request";
import { createVercelProvider } from "./providers/vercel";

describe("createAuthorizationRequest", () => {
  it("builds a PKCE authorization URL and a ten-minute flow", () => {
    const now = 1_700_000_000_000;
    const request = createAuthorizationRequest({
      clientId: "client-id",
      now,
      provider: createVercelProvider(),
      redirectUri: "https://app.example/api/auth/callback",
      scopes: ["openid", "email"],
    });
    const url = new URL(request.redirectUrl);
    const challenge = createHash("sha256")
      .update(request.flow.codeVerifier)
      .digest("base64url");

    expect(url.origin + url.pathname).toBe(
      "https://vercel.com/oauth/authorize"
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(challenge);
    expect(url.searchParams.get("state")).toBe(request.flow.state);
    expect(url.searchParams.get("nonce")).toBe(request.flow.nonce);
    expect(url.searchParams.get("scope")).toBe("openid email");
    expect(request.flow.expiresAt).toBe(now + 10 * 60 * 1000);
    expect(request.flow.state).not.toBe(request.flow.nonce);
  });

  it("adds provider query parameters without replacing the request's own parameters", () => {
    const provider = createVercelProvider();
    const request = createAuthorizationRequest({
      clientId: "client-id",
      provider: {
        ...provider,
        authorizationParameters: {
          // biome-ignore lint/style/useNamingConvention: provider query parameter
          access_type: "offline",
          state: "must-not-win",
        },
      },
      redirectUri: "https://app.example/api/auth/callback",
      scopes: ["openid"],
    });
    const url = new URL(request.redirectUrl);

    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe(request.flow.state);
    expect(url.searchParams.get("state")).not.toBe("must-not-win");
  });
});
