import type { OauthProvider } from "./openid-configuration";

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
  clientId: string;
  clientSecret: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  requestTimeout: number;
}): Promise<TokenEndpointResult> {
  return requestToken({
    clientId: opts.clientId,
    clientSecret: opts.clientSecret,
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
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  requestTimeout: number;
}): Promise<TokenEndpointResult> {
  return requestToken({
    clientId: opts.clientId,
    clientSecret: opts.clientSecret,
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

/**
 * Revokes an access token when the provider publishes a revocation endpoint.
 * A non-success response or network failure rejects so the caller can record a
 * best-effort revocation failure while still clearing the local session.
 */
export async function revokeAccessToken(opts: {
  provider: OauthProvider;
  clientId: string;
  clientSecret: string;
  accessToken: string;
  requestTimeout: number;
}): Promise<void> {
  const endpoint = opts.provider.metadata.revocation_endpoint;

  if (!endpoint) {
    return;
  }

  const values = new URLSearchParams({
    token: opts.accessToken,
    // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
    token_type_hint: "access_token",
  });
  const headers = new Headers({
    "Content-Type": "application/x-www-form-urlencoded",
  });
  const authMethod = getClientAuthMethod({
    provider: opts.provider,
    revocation: true,
  });

  if (authMethod === "client_secret_basic") {
    headers.set(
      "Authorization",
      `Basic ${encodeClientCredentials({
        clientId: opts.clientId,
        clientSecret: opts.clientSecret,
      })}`
    );
  } else {
    values.set("client_id", opts.clientId);
    values.set("client_secret", opts.clientSecret);
  }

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

/** Performs a form-encoded request to the provider's token endpoint. */
async function requestToken(opts: {
  provider: OauthProvider;
  clientId: string;
  clientSecret: string;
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

  if (
    getClientAuthMethod({ provider: opts.provider, revocation: false }) ===
    "client_secret_basic"
  ) {
    headers.set(
      "Authorization",
      `Basic ${encodeClientCredentials({
        clientId: opts.clientId,
        clientSecret: opts.clientSecret,
      })}`
    );
  } else {
    values.set("client_id", opts.clientId);
    values.set("client_secret", opts.clientSecret);
  }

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

/** Selects a supported confidential-client authentication method. */
function getClientAuthMethod(opts: {
  provider: OauthProvider;
  revocation: boolean;
}): "client_secret_basic" | "client_secret_post" {
  const { provider, revocation } = opts;
  const { metadata } = provider;
  const supportedMethods = revocation
    ? (metadata.revocation_endpoint_auth_methods_supported ??
      metadata.token_endpoint_auth_methods_supported)
    : metadata.token_endpoint_auth_methods_supported;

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
