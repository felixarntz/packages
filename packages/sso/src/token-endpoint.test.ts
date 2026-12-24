import { afterEach, describe, expect, it, vi } from "vitest";
import { createVercelProvider } from "./providers/vercel";
import {
  exchangeAuthorizationCode,
  refreshAccessToken,
  revokeAccessToken,
  revokeToken,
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
      client,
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
      client,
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
      client,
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
      client,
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
      client,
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
        client,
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
      client,
      provider: withoutRevocation,
      requestTimeout: 5,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses the revocation method list for a secret and an assertion", async () => {
    const fetchMock = vi.fn<
      (input: string, init?: RequestInit) => Promise<Response>
    >(() => Promise.resolve(new Response(null, { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    const source = createVercelProvider();
    const providerWithRevocationMethods = {
      ...source,
      metadata: {
        ...source.metadata,
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        revocation_endpoint_auth_methods_supported: ["client_secret_post"],
      },
    };

    await revokeAccessToken({
      accessToken: "access",
      client: { clientId: "client-id", getClientSecret: () => "dynamic" },
      provider: providerWithRevocationMethods,
      requestTimeout: 5,
    });

    const secretInit = fetchMock.mock.calls[0]?.[1];
    if (!secretInit) {
      throw new Error("The revocation request was not sent.");
    }
    const secretBody = new URLSearchParams(String(secretInit.body));
    expect(new Headers(secretInit.headers).get("authorization")).toBeNull();
    expect(secretBody.get("client_secret")).toBe("dynamic");

    const assertionProvider = {
      ...source,
      metadata: {
        ...source.metadata,
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        revocation_endpoint_auth_methods_supported: ["private_key_jwt"],
      },
    };
    await revokeAccessToken({
      accessToken: "access",
      client: {
        clientId: "client-id",
        getClientAssertion: () => Promise.resolve("signed-jwt"),
      },
      provider: assertionProvider,
      requestTimeout: 5,
    });

    const assertionInit = fetchMock.mock.calls[1]?.[1];
    if (!assertionInit) {
      throw new Error("The assertion revocation request was not sent.");
    }
    const assertionBody = new URLSearchParams(String(assertionInit.body));
    expect(assertionBody.get("client_assertion")).toBe("signed-jwt");
    expect(assertionBody.get("client_assertion_type")).toBe(
      "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
    );
    expect(assertionBody.get("client_secret")).toBeNull();
  });

  it("sends the requested token_type_hint in revokeToken", async () => {
    const fetchMock = vi.fn<
      (input: string, init?: RequestInit) => Promise<Response>
    >(() => Promise.resolve(new Response(null, { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);

    await revokeToken({
      client,
      provider,
      requestTimeout: 5,
      token: "refresh-1",
      tokenTypeHint: "refresh_token",
    });

    const init = fetchMock.mock.calls[0]?.[1];
    if (!init) {
      throw new Error("The revocation request was not sent.");
    }
    const body = new URLSearchParams(String(init.body));
    expect(body.get("token")).toBe("refresh-1");
    expect(body.get("token_type_hint")).toBe("refresh_token");
  });
});

describe("client assertion", () => {
  it("sends the RFC 7523 assertion type when only private_key_jwt is advertised", async () => {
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
    const jwtProvider = {
      ...source,
      metadata: {
        ...source.metadata,
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        token_endpoint_auth_methods_supported: ["private_key_jwt"],
      },
    };

    const result = await exchangeAuthorizationCode({
      client: {
        clientId: "client-id",
        getClientAssertion: () => "signed-jwt",
      },
      code: "auth-code",
      codeVerifier: "verifier",
      provider: jwtProvider,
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
    expect(body.get("client_id")).toBe("client-id");
    expect(body.get("client_assertion")).toBe("signed-jwt");
    expect(body.get("client_assertion_type")).toBe(
      "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
    );
    expect(body.get("client_secret")).toBeNull();
  });

  it("requires an explicit assertion type when Vercel advertises more than one", async () => {
    await expect(
      exchangeAuthorizationCode({
        client: {
          clientId: "client-id",
          getClientAssertion: () => "signed-jwt",
        },
        code: "auth-code",
        codeVerifier: "verifier",
        provider,
        redirectUri: "https://app.example/api/auth/callback",
        requestTimeout: 5,
      })
    ).rejects.toThrow("multiple client assertion types");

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
    const result = await exchangeAuthorizationCode({
      client: {
        clientAssertionType:
          "urn:vercel:params:oauth:client-assertion-type:oidc-bearer",
        clientId: "client-id",
        getClientAssertion: () => "signed-jwt",
      },
      code: "auth-code",
      codeVerifier: "verifier",
      provider,
      redirectUri: "https://app.example/api/auth/callback",
      requestTimeout: 5,
    });
    expect(result.ok).toBe(true);

    await expect(
      exchangeAuthorizationCode({
        client: {
          clientAssertionType: "urn:example:unsupported",
          clientId: "client-id",
          getClientAssertion: () => "signed-jwt",
        },
        code: "auth-code",
        codeVerifier: "verifier",
        provider,
        redirectUri: "https://app.example/api/auth/callback",
        requestTimeout: 5,
      })
    ).rejects.toThrow("does not support the client assertion type");
  });
});
