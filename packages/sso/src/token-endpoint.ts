import type { OauthProvider } from "./openid-configuration";

const RFC7523_JWT_BEARER =
  "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

/**
 * Confidential client credentials. Exactly one of `clientSecret`,
 * `getClientSecret`, and `getClientAssertion` is set.
 */
export type OauthClient =
  | { clientId: string; clientSecret: string }
  | { clientId: string; getClientSecret: () => string | Promise<string> }
  | {
      clientId: string;
      getClientAssertion: () => string | Promise<string>;
      /** Assertion-type URN. Required only when discovery allows more than one. */
      clientAssertionType?: string;
    };

/** OAuth token values returned by a successful authorization or refresh. */
export interface OauthTokenSet {
  accessToken: string;
  accessTokenExpiresAt: number;
  idToken?: string;
  refreshToken?: string;
}

/** Provider request failure details safe for mapping to auth-level errors. */
export type TokenEndpointError =
  | { error: "invalid_grant"; providerError?: string }
  | { error: "provider_error"; providerError?: string }
  | { error: "timeout" };

/** Result of a token endpoint operation without provider response bodies. */
export type TokenEndpointResult =
  | { ok: true; tokens: OauthTokenSet }
  | { ok: false; failure: TokenEndpointError };

/**
 * Exchanges an authorization code using the stored PKCE verifier and exact
 * redirect URI. The response is untrusted until its ID token is verified.
 */
export function exchangeAuthorizationCode(opts: {
  provider: OauthProvider;
  client: OauthClient;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  requestTimeout: number;
}): Promise<TokenEndpointResult> {
  return requestToken({
    client: opts.client,
    provider: opts.provider,
    requestTimeout: opts.requestTimeout,
    requireIdToken: true,
    values: {
      code: opts.code,
      // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
      code_verifier: opts.codeVerifier,
      // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
      grant_type: "authorization_code",
      // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
      redirect_uri: opts.redirectUri,
    },
  });
}

/**
 * Exchanges a refresh token for a new access token. The caller must persist a
 * rotated refresh token in the same sealed session as the returned access token.
 */
export function refreshAccessToken(opts: {
  provider: OauthProvider;
  client: OauthClient;
  refreshToken: string;
  requestTimeout: number;
}): Promise<TokenEndpointResult> {
  return requestToken({
    client: opts.client,
    provider: opts.provider,
    requestTimeout: opts.requestTimeout,
    requireIdToken: false,
    values: {
      // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
      grant_type: "refresh_token",
      // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
      refresh_token: opts.refreshToken,
    },
  });
}

/** RFC 7009 token type hint submitted to a provider's revocation endpoint. */
export type TokenTypeHint = "access_token" | "refresh_token";

/**
 * Revokes an OAuth token when the provider publishes a revocation endpoint.
 * A non-success response or network failure rejects so the caller can record a
 * best-effort revocation failure while still clearing the local session.
 */
export async function revokeToken(opts: {
  provider: OauthProvider;
  client: OauthClient;
  token: string;
  tokenTypeHint: TokenTypeHint;
  requestTimeout: number;
}): Promise<void> {
  const endpoint = opts.provider.metadata.revocation_endpoint;

  if (!endpoint) {
    return;
  }

  const values = new URLSearchParams({
    token: opts.token,
    // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
    token_type_hint: opts.tokenTypeHint,
  });
  const headers = new Headers({
    "Content-Type": "application/x-www-form-urlencoded",
  });

  await applyClientAuth({
    client: opts.client,
    headers,
    provider: opts.provider,
    revocation: true,
    values,
  });

  const response = await fetch(endpoint, {
    body: values,
    headers,
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(toTimeoutMilliseconds(opts.requestTimeout)),
  });

  if (!response.ok) {
    throw new Error("The provider rejected token revocation.");
  }
}

/**
 * Revokes an access token when the provider publishes a revocation endpoint.
 * A non-success response or network failure rejects so the caller can record a
 * best-effort revocation failure while still clearing the local session.
 */
export function revokeAccessToken(opts: {
  provider: OauthProvider;
  client: OauthClient;
  accessToken: string;
  requestTimeout: number;
}): Promise<void> {
  return revokeToken({
    client: opts.client,
    provider: opts.provider,
    requestTimeout: opts.requestTimeout,
    token: opts.accessToken,
    tokenTypeHint: "access_token",
  });
}

/** Performs a form-encoded request to the provider's token endpoint. */
async function requestToken(opts: {
  provider: OauthProvider;
  client: OauthClient;
  requestTimeout: number;
  values: Record<string, string>;
  requireIdToken: boolean;
}): Promise<TokenEndpointResult> {
  const headers = new Headers({
    // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
    Accept: "application/json",
    "Content-Type": "application/x-www-form-urlencoded",
  });
  const values = new URLSearchParams(opts.values);

  await applyClientAuth({
    client: opts.client,
    headers,
    provider: opts.provider,
    revocation: false,
    values,
  });

  const abortSignal = AbortSignal.timeout(
    toTimeoutMilliseconds(opts.requestTimeout)
  );
  let response: Response;
  let body: Record<string, unknown> | undefined;

  try {
    response = await fetch(opts.provider.metadata.token_endpoint, {
      body: values,
      headers,
      method: "POST",
      redirect: "error",
      signal: abortSignal,
    });
    body = await readJsonObject({ abortSignal, response });
  } catch (error) {
    return {
      failure: isTimeoutError(error)
        ? { error: "timeout" }
        : { error: "provider_error" },
      ok: false,
    };
  }

  if (!response.ok) {
    const providerError =
      typeof body?.["error"] === "string"
        ? body["error"].slice(0, 100)
        : undefined;

    return {
      failure:
        providerError === "invalid_grant"
          ? { error: "invalid_grant", providerError }
          : { error: "provider_error", providerError },
      ok: false,
    };
  }

  const accessToken = body?.["access_token"];
  const expiresIn = body?.["expires_in"];
  const idToken = body?.["id_token"];
  const refreshToken = body?.["refresh_token"];

  if (
    typeof accessToken !== "string" ||
    accessToken.length === 0 ||
    typeof expiresIn !== "number" ||
    !Number.isSafeInteger(expiresIn) ||
    expiresIn <= 0 ||
    !Number.isSafeInteger(Date.now() + expiresIn * 1000) ||
    (opts.requireIdToken &&
      (typeof idToken !== "string" || idToken.length === 0))
  ) {
    return {
      failure: { error: "provider_error" },
      ok: false,
    };
  }

  const tokens: OauthTokenSet = {
    accessToken,
    accessTokenExpiresAt: Date.now() + expiresIn * 1000,
  };

  if (typeof idToken === "string" && idToken.length > 0) {
    tokens.idToken = idToken;
  }
  if (typeof refreshToken === "string" && refreshToken.length > 0) {
    tokens.refreshToken = refreshToken;
  }

  return { ok: true, tokens };
}

/** Selects a supported client-secret authentication method. */
export function getClientSecretAuthMethod(opts: {
  provider: OauthProvider;
  revocation: boolean;
}): "client_secret_basic" | "client_secret_post" {
  const supportedMethods = getSupportedAuthMethods(opts);

  if (!supportedMethods || supportedMethods.includes("client_secret_basic")) {
    return "client_secret_basic";
  }

  if (supportedMethods.includes("client_secret_post")) {
    return "client_secret_post";
  }

  throw new Error(
    "The provider does not support client secret authentication."
  );
}

/**
 * Resolves the `client_assertion_type` URN for an assertion client.
 * An explicit type must be one of the provider's assertion candidates.
 */
export function getClientAssertionType(opts: {
  clientAssertionType?: string;
  provider: OauthProvider;
  revocation: boolean;
}): string {
  const candidates = supportedAssertionTypes(getSupportedAuthMethods(opts));
  const { clientAssertionType } = opts;

  if (clientAssertionType !== undefined) {
    if (!candidates.includes(clientAssertionType)) {
      throw new Error(
        `The provider does not support the client assertion type ${clientAssertionType}.`
      );
    }

    return clientAssertionType;
  }

  if (candidates.length === 1) {
    const [onlyCandidate] = candidates;

    if (onlyCandidate !== undefined) {
      return onlyCandidate;
    }
  }

  if (candidates.length > 1) {
    throw new Error(
      "The provider advertises multiple client assertion types. Set clientAssertionType."
    );
  }

  throw new Error(
    "The provider does not support client assertion authentication."
  );
}

/** Adds client authentication to a form body and its request headers. */
async function applyClientAuth(opts: {
  client: OauthClient;
  headers: Headers;
  provider: OauthProvider;
  revocation: boolean;
  values: URLSearchParams;
}): Promise<void> {
  const { client } = opts;

  if ("getClientAssertion" in client) {
    const assertionType = getClientAssertionType({
      clientAssertionType: client.clientAssertionType,
      provider: opts.provider,
      revocation: opts.revocation,
    });
    const assertion = await client.getClientAssertion();

    if (assertion.length === 0) {
      throw new Error("The OAuth client assertion is empty.");
    }

    opts.values.set("client_id", client.clientId);
    opts.values.set("client_assertion_type", assertionType);
    opts.values.set("client_assertion", assertion);
    return;
  }

  const clientSecret = await resolveClientSecret(client);
  const authMethod = getClientSecretAuthMethod({
    provider: opts.provider,
    revocation: opts.revocation,
  });

  if (authMethod === "client_secret_basic") {
    opts.headers.set(
      "Authorization",
      `Basic ${encodeClientCredentials({
        clientId: client.clientId,
        clientSecret,
      })}`
    );
    return;
  }

  opts.values.set("client_id", client.clientId);
  opts.values.set("client_secret", clientSecret);
}

/** Reads the secret method list, with revocation falling back to the token list. */
function getSupportedAuthMethods(opts: {
  provider: OauthProvider;
  revocation: boolean;
}): readonly string[] | undefined {
  const { metadata } = opts.provider;

  if (!opts.revocation) {
    return metadata.token_endpoint_auth_methods_supported;
  }

  return (
    metadata.revocation_endpoint_auth_methods_supported ??
    metadata.token_endpoint_auth_methods_supported
  );
}

/** URN assertion types advertised by a method list, plus RFC 7523 when JWT methods are present. */
function supportedAssertionTypes(
  methods: readonly string[] | undefined
): string[] {
  if (!methods) {
    return [];
  }

  const types = methods.filter((method) => method.startsWith("urn:"));

  if (
    (methods.includes("private_key_jwt") ||
      methods.includes("client_secret_jwt")) &&
    !types.includes(RFC7523_JWT_BEARER)
  ) {
    types.push(RFC7523_JWT_BEARER);
  }

  return types;
}

/** Resolves a static or dynamic client secret and rejects an empty result. */
async function resolveClientSecret(
  client: Exclude<OauthClient, { getClientAssertion: () => unknown }>
): Promise<string> {
  const clientSecret =
    "getClientSecret" in client
      ? await client.getClientSecret()
      : client.clientSecret;

  if (clientSecret.length === 0) {
    throw new Error("The OAuth client secret is empty.");
  }

  return clientSecret;
}

/** Encodes OAuth client credentials using form encoding before Basic auth. */
function encodeClientCredentials(opts: {
  clientId: string;
  clientSecret: string;
}): string {
  const encode = (value: string) =>
    new URLSearchParams({ value }).toString().slice("value=".length);

  return Buffer.from(
    `${encode(opts.clientId)}:${encode(opts.clientSecret)}`
  ).toString("base64");
}

/** Reads an untrusted JSON response as a plain object, otherwise undefined. */
async function readJsonObject(opts: {
  abortSignal: AbortSignal;
  response: Response;
}): Promise<Record<string, unknown> | undefined> {
  try {
    const value: unknown = await opts.response.json();

    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch (error) {
    if (opts.abortSignal.aborted) {
      throw error;
    }

    return undefined;
  }

  return undefined;
}

/** Converts configured seconds to the integer milliseconds expected by Fetch. */
function toTimeoutMilliseconds(seconds: number): number {
  return Math.ceil(seconds * 1000);
}

/** Distinguishes an aborted timeout from other provider or network failures. */
function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}
