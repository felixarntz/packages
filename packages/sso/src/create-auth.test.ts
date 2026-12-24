import type { CookieJar, CookieStore } from "iron-session";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthEvent } from "./create-auth";
import { type AuthConfig, createAuth } from "./create-auth";
import { readFlowCookie } from "./flow-cookie";
import { createVercelProvider } from "./providers/vercel";

const password = "session-password-must-be-32-characters";
const origin = "https://app.example";
const callbackPath = "/api/auth/callback";
const clientId = "client-id";

let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
let jwks: { keys: Awaited<ReturnType<typeof exportJWK>>[] };

beforeAll(async () => {
  const keys = await generateKeyPair("RS256", { extractable: true });
  ({ privateKey } = keys);
  const jwk = await exportJWK(keys.publicKey);
  jwk.alg = "RS256";
  jwk.kid = "test-key";
  jwk.use = "sig";
  jwks = { keys: [jwk] };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function memoryJar(): CookieJar & CookieStore {
  const values = new Map<string, string>();

  return {
    get: (name) => {
      const value = values.get(name);
      return value === undefined ? undefined : { name, value };
    },
    read: (name) => values.get(name),
    set: (name, value) => {
      values.set(name, value);
    },
    write: (name, value) => {
      values.set(name, value);
    },
  };
}

function absorbCookies(opts: {
  headers: Headers;
  jar: CookieJar & CookieStore;
}): void {
  for (const cookie of opts.headers.getSetCookie()) {
    const [pair, ...attributes] = cookie.split(";").map((part) => part.trim());
    const separator = pair?.indexOf("=") ?? -1;
    const name = pair?.slice(0, separator) ?? "";
    const value = pair?.slice(separator + 1) ?? "";
    const maxAge = attributes.find((attribute) =>
      attribute.toLowerCase().startsWith("max-age=")
    );
    const expired = maxAge !== undefined && Number(maxAge.split("=")[1]) <= 0;

    if (expired || value.length === 0) {
      opts.jar.set(name, "", {});
      opts.jar.write(name, "", {});
    } else {
      opts.jar.set(name, value, {});
    }
  }
}

function request(opts: {
  jar: CookieJar & CookieStore;
  method?: string;
  url: string;
  originHeader?: string;
}): Request {
  const headers = new Headers();
  const cookies = opts.jar.names?.().flatMap((name) => {
    const value = opts.jar.read(name);
    return value ? [`${name}=${value}`] : [];
  });
  if (!opts.jar.names) {
    const names = ["__Secure-auth-flow", "__Host-auth-session", "auth-flow"];
    const pairs = names.flatMap((name) => {
      const value = opts.jar.read(name);
      return value ? [`${name}=${value}`] : [];
    });
    if (pairs.length > 0) {
      headers.set("cookie", pairs.join("; "));
    }
  } else if (cookies && cookies.length > 0) {
    headers.set("cookie", cookies.join("; "));
  }
  if (opts.originHeader) {
    headers.set("origin", opts.originHeader);
  }
  return new Request(opts.url, { headers, method: opts.method ?? "GET" });
}

function installFetch(opts: {
  tokenBody: () => unknown;
  tokenStatus?: number;
}): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn((input: string | URL | Request) => {
    const url = String(input);
    if (url === createVercelProvider().metadata.jwks_uri) {
      return Promise.resolve(Response.json(jwks));
    }
    if (url === createVercelProvider().metadata.token_endpoint) {
      return Promise.resolve(
        Response.json(opts.tokenBody(), { status: opts.tokenStatus ?? 200 })
      );
    }
    if (url === createVercelProvider().metadata.revocation_endpoint) {
      return Promise.resolve(new Response(null, { status: 200 }));
    }
    return Promise.reject(new Error(`Unexpected fetch: ${url}`));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function idToken(nonce: string): Promise<string> {
  return await new SignJWT({
    email: "ada@example.com",
    name: "Ada",
    nonce,
    picture: "https://example.com/avatar.png",
    // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
    preferred_username: "ada",
  })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer("https://vercel.com")
    .setAudience(clientId)
    .setSubject("user-1")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(privateKey);
}

function createTestAuth(opts?: {
  events?: AuthEvent[];
  provider?: AuthConfig["provider"];
  scopes?: readonly string[];
  sessionPassword?: string | Readonly<Record<number, string>>;
  trustedOrigins?: readonly string[];
}) {
  const jar = memoryJar();
  const events = opts?.events ?? [];
  const auth = createAuth(() => {
    const config: AuthConfig = {
      callbackPath,
      client: { clientId, clientSecret: "client-secret" },
      getCookieStore: () => Promise.resolve(jar),
      onEvent: (event: AuthEvent) => {
        events.push(event);
      },
      provider: opts?.provider ?? createVercelProvider(),
      sessionPassword: opts?.sessionPassword ?? password,
      trustedOrigins: opts?.trustedOrigins ?? [origin],
    };

    if (opts?.scopes) {
      config.scopes = opts.scopes;
    }

    return config;
  });

  return { auth, events, jar };
}

describe("createAuth", () => {
  it("rejects insecure configuration on first use", async () => {
    const shortPassword = createTestAuth({ sessionPassword: "too-short" });
    await expect(shortPassword.auth.getSession()).rejects.toThrow(
      "at least 32 characters"
    );

    const missingScope = createTestAuth({ scopes: ["email"] });
    await expect(missingScope.auth.getSession()).rejects.toThrow("openid");

    const badCallback = createAuth(() => ({
      callbackPath: "https://app.example/callback",
      client: { clientId, clientSecret: "client-secret" },
      getCookieStore: () => Promise.resolve(memoryJar()),
      provider: createVercelProvider(),
      sessionPassword: password,
      trustedOrigins: [origin],
    }));
    await expect(badCallback.getSession()).rejects.toThrow("callbackPath");
  });

  it("allows omitted PKCE methods and rejects a list that does not include S256", async () => {
    const source = createVercelProvider();
    const metadata = { ...source.metadata };
    metadata.code_challenge_methods_supported = undefined;
    const omitted = createAuth(() => ({
      callbackPath,
      client: { clientId, clientSecret: "client-secret" },
      getCookieStore: () => Promise.resolve(memoryJar()),
      provider: { ...source, metadata },
      sessionPassword: password,
      trustedOrigins: [origin],
    }));
    await expect(omitted.getSession()).resolves.toBeUndefined();

    const plain = createAuth(() => ({
      callbackPath,
      client: { clientId, clientSecret: "client-secret" },
      getCookieStore: () => Promise.resolve(memoryJar()),
      provider: {
        ...source,
        metadata: {
          ...source.metadata,
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          code_challenge_methods_supported: ["plain"],
        },
      },
      sessionPassword: password,
      trustedOrigins: [origin],
    }));
    await expect(plain.getSession()).rejects.toThrow("secure code flow");
  });

  it("accepts a dynamic client secret and rejects an assertion the provider does not advertise", async () => {
    const dynamicSecret = createAuth(() => ({
      callbackPath,
      client: {
        clientId,
        getClientSecret: () => Promise.resolve("dynamic-secret"),
      },
      getCookieStore: () => Promise.resolve(memoryJar()),
      provider: createVercelProvider(),
      sessionPassword: password,
      trustedOrigins: [origin],
    }));
    await expect(dynamicSecret.getSession()).resolves.toBeUndefined();

    const source = createVercelProvider();
    const secretOnly = createAuth(() => ({
      callbackPath,
      client: {
        clientId,
        getClientAssertion: () => "signed-jwt",
      },
      getCookieStore: () => Promise.resolve(memoryJar()),
      provider: {
        ...source,
        metadata: {
          ...source.metadata,
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          token_endpoint_auth_methods_supported: ["client_secret_post"],
        },
      },
      sessionPassword: password,
      trustedOrigins: [origin],
    }));
    await expect(secretOnly.getSession()).rejects.toThrow(
      "client assertion authentication"
    );
  });

  it("signs in, refreshes a near-expiry token, and signs out", async () => {
    const { auth, events, jar } = createTestAuth();
    let tokenCalls = 0;
    const fetchMock = installFetch({
      tokenBody: () => {
        tokenCalls += 1;
        return {
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          access_token: tokenCalls === 1 ? "access-1" : "access-2",
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          expires_in: 60,
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          id_token: "replaced-after-authorize",
          // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
          refresh_token: tokenCalls === 1 ? "refresh-1" : "refresh-2",
        };
      },
    });

    const denied = await auth.handleAuthorize({
      request: request({
        jar,
        method: "GET",
        url: `${origin}/api/auth/authorize`,
      }),
    });
    expect(denied).toMatchObject({ error: "invalid_origin", ok: false });

    const authorized = await auth.handleAuthorize({
      request: request({
        jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/authorize`,
      }),
    });
    expect(authorized.ok).toBe(true);
    if (!authorized.ok) {
      return;
    }
    expect(authorized.headers.get("cache-control")).toBe("no-store");
    expect(new URL(authorized.redirectUrl).searchParams.get("client_id")).toBe(
      clientId
    );
    absorbCookies({ headers: authorized.headers, jar });

    const flow = await readFlowCookie({
      callbackPath,
      cookieJar: jar,
      onUnsealError: () => undefined,
      password,
      secureCookies: true,
    });
    expect(flow).toBeDefined();
    if (!flow) {
      return;
    }
    const signedIdToken = await idToken(flow.nonce);
    fetchMock.mockImplementation((input: string | URL | Request) => {
      const url = String(input);
      const provider = createVercelProvider();
      if (url === provider.metadata.jwks_uri) {
        return Promise.resolve(Response.json(jwks));
      }
      if (url === provider.metadata.token_endpoint) {
        tokenCalls += 1;
        return Promise.resolve(
          Response.json({
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            access_token: tokenCalls === 1 ? "access-1" : "access-2",
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            expires_in: 60,
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            id_token: signedIdToken,
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            refresh_token: tokenCalls === 1 ? "refresh-1" : "refresh-2",
          })
        );
      }
      if (url === provider.metadata.revocation_endpoint) {
        return Promise.resolve(new Response(null, { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const callback = await auth.handleCallback({
      request: request({
        jar,
        url: `${origin}${callbackPath}?code=auth-code&state=${flow.state}`,
      }),
    });
    expect(callback.ok).toBe(true);
    if (!callback.ok) {
      return;
    }
    expect(callback.user).toMatchObject({
      email: "ada@example.com",
      id: "user-1",
      name: "Ada",
      username: "ada",
    });
    absorbCookies({ headers: callback.headers, jar });

    await expect(auth.getCurrentUser()).resolves.toMatchObject({
      id: "user-1",
    });
    await expect(auth.getUserId()).resolves.toBe("user-1");
    await expect(auth.isUserSignedIn()).resolves.toBe(true);
    await expect(auth.getAccessToken()).resolves.toBe("access-1");
    await expect(auth.getSession()).resolves.toMatchObject({
      providerId: "vercel",
      user: { id: "user-1" },
    });

    const refreshed = await auth.handleRefresh({ cookieJar: jar });
    expect(refreshed).toEqual({ ok: true, refreshResult: "refreshed" });
    await expect(auth.getAccessToken()).resolves.toBe("access-2");

    const signedOut = await auth.handleSignOut({
      request: request({
        jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/signout`,
      }),
    });
    expect(signedOut.ok).toBe(true);
    absorbCookies({ headers: signedOut.headers, jar });
    await expect(auth.getCurrentUser()).resolves.toBeUndefined();
    expect(events).toEqual([]);
    expect(
      fetchMock.mock.calls.some(
        (call) =>
          String(call[0]) ===
          createVercelProvider().metadata.revocation_endpoint
      )
    ).toBe(true);
  });

  it("fails the callback for a missing flow, a state mismatch, and a provider denial", async () => {
    const { auth, events, jar } = createTestAuth();
    installFetch({
      tokenBody: () => ({
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        access_token: "access",
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        expires_in: 3600,
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        id_token: "not-a-jwt",
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        refresh_token: "refresh",
      }),
    });

    const missing = await auth.handleCallback({
      request: request({ jar, url: `${origin}${callbackPath}` }),
    });
    expect(missing).toMatchObject({ error: "flow_expired", ok: false });

    const authorized = await auth.handleAuthorize({
      request: request({
        jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/authorize`,
      }),
    });
    if (!authorized.ok) {
      throw new Error("Authorization did not start.");
    }
    absorbCookies({ headers: authorized.headers, jar });
    const flow = await readFlowCookie({
      callbackPath,
      cookieJar: jar,
      onUnsealError: () => undefined,
      password,
      secureCookies: true,
    });
    if (!flow) {
      throw new Error("Flow cookie was not written.");
    }

    const mismatch = await auth.handleCallback({
      request: request({
        jar,
        url: `${origin}${callbackPath}?code=auth-code&state=other-state`,
      }),
    });
    expect(mismatch).toMatchObject({ error: "state_mismatch", ok: false });

    const restart = await auth.handleAuthorize({
      request: request({
        jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/authorize`,
      }),
    });
    if (!restart.ok) {
      throw new Error("Authorization did not restart.");
    }
    absorbCookies({ headers: restart.headers, jar });
    const nextFlow = await readFlowCookie({
      callbackPath,
      cookieJar: jar,
      onUnsealError: () => undefined,
      password,
      secureCookies: true,
    });
    if (!nextFlow) {
      throw new Error("Flow cookie was not rewritten.");
    }

    const denied = await auth.handleCallback({
      request: request({
        jar,
        url: `${origin}${callbackPath}?error=access_denied&state=${nextFlow.state}`,
      }),
    });
    expect(denied).toMatchObject({ error: "access_denied", ok: false });
    expect(events.map((event) => event.type)).toContain("callback_failed");
  });

  it("clears the session when refresh is rejected with invalid_grant", async () => {
    const { auth, events, jar } = createTestAuth();
    let tokenCalls = 0;
    installFetch({
      tokenBody: () => {
        tokenCalls += 1;
        if (tokenCalls === 1) {
          return {
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            access_token: "access-1",
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            expires_in: 60,
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            id_token: "replaced",
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            refresh_token: "refresh-1",
          };
        }
        return { error: "invalid_grant" };
      },
      tokenStatus: 200,
    });

    const authorized = await auth.handleAuthorize({
      request: request({
        jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/authorize`,
      }),
    });
    if (!authorized.ok) {
      throw new Error("Authorization did not start.");
    }
    absorbCookies({ headers: authorized.headers, jar });
    const flow = await readFlowCookie({
      callbackPath,
      cookieJar: jar,
      onUnsealError: () => undefined,
      password,
      secureCookies: true,
    });
    if (!flow) {
      throw new Error("Flow cookie was not written.");
    }
    const signedIdToken = await idToken(flow.nonce);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request) => {
        const url = String(input);
        const provider = createVercelProvider();
        if (url === provider.metadata.jwks_uri) {
          return Promise.resolve(Response.json(jwks));
        }
        if (url === provider.metadata.token_endpoint) {
          tokenCalls += 1;
          if (tokenCalls === 1) {
            return Promise.resolve(
              Response.json({
                // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
                access_token: "access-1",
                // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
                expires_in: 60,
                // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
                id_token: signedIdToken,
                // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
                refresh_token: "refresh-1",
              })
            );
          }
          return Promise.resolve(
            Response.json({ error: "invalid_grant" }, { status: 400 })
          );
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`));
      })
    );

    const callback = await auth.handleCallback({
      request: request({
        jar,
        url: `${origin}${callbackPath}?code=auth-code&state=${flow.state}`,
      }),
    });
    expect(callback.ok).toBe(true);
    absorbCookies({ headers: callback.headers, jar });

    await expect(auth.handleRefresh({ cookieJar: jar })).resolves.toMatchObject(
      {
        error: "invalid_grant",
        ok: false,
      }
    );
    await expect(auth.isUserSignedIn()).resolves.toBe(false);
    expect(events.some((event) => event.type === "refresh_failed")).toBe(true);
  });

  it("rejects a callback that has state but no authorization code", async () => {
    const { auth, events, jar } = createTestAuth();
    const fetchMock = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      const provider = createVercelProvider();
      if (url === provider.metadata.jwks_uri) {
        return Promise.resolve(Response.json(jwks));
      }
      if (url === provider.metadata.revocation_endpoint) {
        return Promise.reject(new Error("revocation failed"));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    const authorized = await auth.handleAuthorize({
      request: request({
        jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/authorize`,
      }),
    });
    if (!authorized.ok) {
      throw new Error("Authorization did not start.");
    }
    absorbCookies({ headers: authorized.headers, jar });
    const flow = await readFlowCookie({
      callbackPath,
      cookieJar: jar,
      onUnsealError: () => undefined,
      password,
      secureCookies: true,
    });
    if (!flow) {
      throw new Error("Flow cookie was not written.");
    }

    const missingCode = await auth.handleCallback({
      request: request({
        jar,
        url: `${origin}${callbackPath}?state=${flow.state}`,
      }),
    });
    expect(missingCode).toMatchObject({
      error: "token_exchange_failed",
      ok: false,
    });

    const untrusted = await auth.handleSignOut({
      request: request({
        jar,
        method: "POST",
        url: `${origin}/api/auth/signout`,
      }),
    });
    expect(untrusted).toMatchObject({ error: "invalid_origin", ok: false });
    expect(events.some((event) => event.type === "callback_failed")).toBe(true);
  });

  it("revokes only the access token for cascade providers and both tokens for token-policy providers", async () => {
    const vercelProvider = createVercelProvider();
    const tokenPolicyProvider = {
      ...vercelProvider,
      revocationPolicy: "token" as const,
    };

    const cascadeRun = createTestAuth({ provider: vercelProvider });
    const cascadeFetch = installFetch({
      tokenBody: () => ({
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        access_token: "access-cascade",
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        expires_in: 3600,
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        id_token: "placeholder",
        // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
        refresh_token: "refresh-cascade",
      }),
    });

    const cascadeAuth = await cascadeRun.auth.handleAuthorize({
      request: request({
        jar: cascadeRun.jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/authorize`,
      }),
    });
    if (!cascadeAuth.ok) {
      throw new Error("Authorization did not start.");
    }
    absorbCookies({ headers: cascadeAuth.headers, jar: cascadeRun.jar });
    const cascadeFlow = await readFlowCookie({
      callbackPath,
      cookieJar: cascadeRun.jar,
      onUnsealError: () => undefined,
      password,
      secureCookies: true,
    });
    if (!cascadeFlow) {
      throw new Error("Flow cookie was not written.");
    }

    const cascadeIdToken = await idToken(cascadeFlow.nonce);
    cascadeFetch.mockImplementation((input, init) => {
      const url = String(input);
      if (url === vercelProvider.metadata.jwks_uri) {
        return Promise.resolve(Response.json(jwks));
      }
      if (url === vercelProvider.metadata.token_endpoint) {
        return Promise.resolve(
          Response.json({
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            access_token: "access-cascade",
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            expires_in: 3600,
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            id_token: cascadeIdToken,
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            refresh_token: "refresh-cascade",
          })
        );
      }
      if (url === vercelProvider.metadata.revocation_endpoint) {
        return Promise.resolve(new Response(null, { status: 200 }));
      }
      return Promise.reject(
        new Error(`Unexpected fetch: ${url} (${String(init?.method)})`)
      );
    });

    const cascadeCallback = await cascadeRun.auth.handleCallback({
      request: request({
        jar: cascadeRun.jar,
        url: `${origin}${callbackPath}?code=code-1&state=${cascadeFlow.state}`,
      }),
    });
    if (!cascadeCallback.ok) {
      throw new Error("Callback did not succeed.");
    }
    absorbCookies({ headers: cascadeCallback.headers, jar: cascadeRun.jar });

    const cascadeSignOut = await cascadeRun.auth.handleSignOut({
      request: request({
        jar: cascadeRun.jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/signout`,
      }),
    });
    expect(cascadeSignOut.ok).toBe(true);
    const cascadeRevocations = cascadeFetch.mock.calls
      .filter(
        (call) =>
          String(call[0]) === vercelProvider.metadata.revocation_endpoint
      )
      .map((call) => {
        const body = new URLSearchParams(String(call[1]?.body));
        return {
          token: body.get("token"),
          tokenTypeHint: body.get("token_type_hint"),
        };
      });
    expect(cascadeRevocations).toEqual([
      { token: "access-cascade", tokenTypeHint: "access_token" },
    ]);

    const tokenPolicyRun = createTestAuth({ provider: tokenPolicyProvider });
    const tokenPolicyAuth = await tokenPolicyRun.auth.handleAuthorize({
      request: request({
        jar: tokenPolicyRun.jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/authorize`,
      }),
    });
    if (!tokenPolicyAuth.ok) {
      throw new Error("Authorization did not start.");
    }
    absorbCookies({
      headers: tokenPolicyAuth.headers,
      jar: tokenPolicyRun.jar,
    });
    const tokenPolicyFlow = await readFlowCookie({
      callbackPath,
      cookieJar: tokenPolicyRun.jar,
      onUnsealError: () => undefined,
      password,
      secureCookies: true,
    });
    if (!tokenPolicyFlow) {
      throw new Error("Flow cookie was not written.");
    }

    const tokenPolicyIdToken = await idToken(tokenPolicyFlow.nonce);
    const tokenPolicyFetch = vi.fn<
      (input: string, init?: RequestInit) => Promise<Response>
    >((input) => {
      const url = String(input);
      if (url === tokenPolicyProvider.metadata.jwks_uri) {
        return Promise.resolve(Response.json(jwks));
      }
      if (url === tokenPolicyProvider.metadata.token_endpoint) {
        return Promise.resolve(
          Response.json({
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            access_token: "access-token-policy",
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            expires_in: 3600,
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            id_token: tokenPolicyIdToken,
            // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
            refresh_token: "refresh-token-policy",
          })
        );
      }
      if (url === tokenPolicyProvider.metadata.revocation_endpoint) {
        return Promise.resolve(new Response(null, { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", tokenPolicyFetch);

    const tokenPolicyCallback = await tokenPolicyRun.auth.handleCallback({
      request: request({
        jar: tokenPolicyRun.jar,
        url: `${origin}${callbackPath}?code=code-2&state=${tokenPolicyFlow.state}`,
      }),
    });
    if (!tokenPolicyCallback.ok) {
      throw new Error("Callback did not succeed.");
    }
    absorbCookies({
      headers: tokenPolicyCallback.headers,
      jar: tokenPolicyRun.jar,
    });

    tokenPolicyFetch.mockImplementation((input, init) => {
      const url = String(input);
      if (url === tokenPolicyProvider.metadata.revocation_endpoint) {
        const body = new URLSearchParams(String(init?.body));
        if (body.get("token_type_hint") === "access_token") {
          return Promise.resolve(new Response(null, { status: 500 }));
        }
        return Promise.resolve(new Response(null, { status: 200 }));
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const tokenPolicySignOut = await tokenPolicyRun.auth.handleSignOut({
      request: request({
        jar: tokenPolicyRun.jar,
        method: "POST",
        originHeader: origin,
        url: `${origin}/api/auth/signout`,
      }),
    });
    expect(tokenPolicySignOut.ok).toBe(true);
    absorbCookies({
      headers: tokenPolicySignOut.headers,
      jar: tokenPolicyRun.jar,
    });
    await expect(tokenPolicyRun.auth.getCurrentUser()).resolves.toBeUndefined();
    expect(tokenPolicyRun.events).toEqual([{ type: "revocation_failed" }]);

    const tokenPolicyRevocations = tokenPolicyFetch.mock.calls
      .filter(
        (call) =>
          String(call[0]) === tokenPolicyProvider.metadata.revocation_endpoint
      )
      .map((call) => {
        const body = new URLSearchParams(String(call[1]?.body));
        return {
          token: body.get("token"),
          tokenTypeHint: body.get("token_type_hint"),
        };
      });
    expect(tokenPolicyRevocations).toEqual([
      { token: "access-token-policy", tokenTypeHint: "access_token" },
      { token: "refresh-token-policy", tokenTypeHint: "refresh_token" },
    ]);
  });
});
