import { afterEach, describe, expect, it, vi } from "vitest";
import { createVercelProvider } from "./providers/vercel";
import {
  exchangeAuthorizationCode,
  refreshAccessToken,
  revokeAccessToken,
} from "./token-endpoint";

const provider = createVercelProvider();
const client = {
  clientId: "client-id",
  clientSecret: "client-secret",
};

function jsonResponse(body: unknown): Response {
  return Response.json(body);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("exchangeAuthorizationCode", () => {
  it("sends the PKCE verifier with HTTP Basic client authentication", async () => {
    const fetchMock = vi.fn<
      (input: string, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        jsonResponse({
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          access_token: "access",
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          expires_in: 3600,
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          id_token: "id-token",
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          refresh_token: "refresh",
        })
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await exchangeAuthorizationCode({
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      code: "auth-code",
      codeVerifier: "verifier",
      provider,
      redirectUri: "https://app.example/api/auth/callback",
      requestTimeout: 5,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.tokens.accessToken).toBe("access");
    expect(result.tokens.idToken).toBe("id-token");
    expect(result.tokens.refreshToken).toBe("refresh");
    expect(result.tokens.accessTokenExpiresAt).toBeGreaterThan(Date.now());

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    if (!init) {
      throw new Error("The token request was not sent.");
    }
    const headers = new Headers(init.headers);
    const body = new URLSearchParams(String(init.body));
    expect(url).toBe(provider.metadata.token_endpoint);
    expect(headers.get("authorization")?.startsWith("Basic ")).toBe(true);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code_verifier")).toBe("verifier");
    expect(body.get("client_secret")).toBeNull();
  });

  it("posts the client secret when Basic authentication is not advertised", async () => {
    const fetchMock = vi.fn<
      (input: string, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        jsonResponse({
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          access_token: "access",
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          expires_in: 60,
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          id_token: "id-token",
        })
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    const source = createVercelProvider();
    const postProvider = {
      ...source,
      metadata: {
        ...source.metadata,
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        token_endpoint_auth_methods_supported: ["client_secret_post"],
      },
    };

    const result = await exchangeAuthorizationCode({
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      code: "auth-code",
      codeVerifier: "verifier",
      provider: postProvider,
      redirectUri: "https://app.example/api/auth/callback",
      requestTimeout: 5,
    });

    expect(result.ok).toBe(true);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    if (!init) {
      throw new Error("The token request was not sent.");
    }
    const body = new URLSearchParams(String(init.body));
    expect(new Headers(init.headers).get("authorization")).toBeNull();
    expect(body.get("client_id")).toBe(client.clientId);
    expect(body.get("client_secret")).toBe(client.clientSecret);
  });

  it("maps invalid_grant, malformed success bodies, and timeouts", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        Response.json({ error: "invalid_grant" }, { status: 400 })
      )
    );
    const invalidGrant = await exchangeAuthorizationCode({
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      code: "auth-code",
      codeVerifier: "verifier",
      provider,
      redirectUri: "https://app.example/api/auth/callback",
      requestTimeout: 5,
    });
    expect(invalidGrant).toMatchObject({
      failure: { error: "invalid_grant", providerError: "invalid_grant" },
      ok: false,
    });

    vi.stubGlobal("fetch", () => Promise.resolve(jsonResponse({})));
    const malformed = await exchangeAuthorizationCode({
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      code: "auth-code",
      codeVerifier: "verifier",
      provider,
      redirectUri: "https://app.example/api/auth/callback",
      requestTimeout: 5,
    });
    expect(malformed).toMatchObject({
      failure: { error: "provider_error" },
      ok: false,
    });

    vi.stubGlobal("fetch", () =>
      Promise.reject(
        Object.assign(new Error("timed out"), { name: "TimeoutError" })
      )
    );
    const timeout = await refreshAccessToken({
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      provider,
      refreshToken: "refresh",
      requestTimeout: 5,
    });
    expect(timeout).toMatchObject({ failure: { error: "timeout" }, ok: false });
  });
});

describe("revokeAccessToken", () => {
  it("rejects when the provider rejects revocation and skips a missing endpoint", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 400 }))
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      revokeAccessToken({
        accessToken: "access",
        clientId: client.clientId,
        clientSecret: client.clientSecret,
        provider,
        requestTimeout: 5,
      })
    ).rejects.toThrow("rejected token revocation");

    const source = createVercelProvider();
    const metadata = { ...source.metadata };
    metadata.revocation_endpoint = undefined;
    const withoutRevocation = { ...source, metadata };
    await revokeAccessToken({
      accessToken: "access",
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      provider: withoutRevocation,
      requestTimeout: 5,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
