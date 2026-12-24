import { timingSafeEqual } from "node:crypto";
import type { CookieJar, CookieStore, UnsealErrorReason } from "iron-session";
import { webCookies } from "iron-session";
import { createRemoteJWKSet } from "jose";
import type { AuthorizationFlow } from "./authorization-request";
import { createAuthorizationRequest } from "./authorization-request";
import type {
  AuthErrorCode,
  AuthorizeErrorCode,
  CallbackErrorCode,
  FlowReadErrorCode,
  RefreshErrorCode,
  SessionReadErrorCode,
  SignOutErrorCode,
} from "./error-codes";
import {
  clearFlowCookie,
  readFlowCookie,
  writeFlowCookie,
} from "./flow-cookie";
import type { AuthUser } from "./id-token";
import { verifyIdToken } from "./id-token";
import type { OauthProvider } from "./openid-configuration";
import type { OriginPolicy } from "./request-origin";
import {
  createOriginPolicy,
  getTrustedRequestOrigin,
  isTrustedPostRequest,
} from "./request-origin";
import type { AuthSession, SessionCookieData } from "./session-cookie";
import {
  clearSessionCookie,
  readSessionCookie,
  writeSessionCookie,
} from "./session-cookie";
import type { SharedStore } from "./shared-store";
import {
  exchangeAuthorizationCode,
  getClientAssertionType,
  getClientSecretAuthMethod,
  type OauthClient,
  refreshAccessToken,
  revokeToken,
  type TokenTypeHint,
} from "./token-endpoint";
import { refreshWithSharedStore } from "./token-refresh";

export type { CookieJar, CookieStore } from "iron-session";

const defaultSessionMaxAgeSeconds = 30 * 24 * 60 * 60;
const defaultRequestTimeoutSeconds = 10;
const refreshThresholdMilliseconds = 15 * 60 * 1000;
const sessionReadErrorCodeByUnsealReason = {
  expired: "session_expired",
  invalid: "session_invalid",
  "unknown-password": "session_password_unknown",
} satisfies Record<UnsealErrorReason, SessionReadErrorCode>;
const flowReadErrorCodeByUnsealReason = {
  expired: "flow_expired",
  invalid: "flow_invalid",
  "unknown-password": "flow_password_unknown",
} satisfies Record<UnsealErrorReason, FlowReadErrorCode>;

/**
 * Configuration for one provider-bound auth instance. Resolve secrets lazily
 * in the app wiring so missing deployment environment variables fail on use.
 */
export interface AuthConfig {
  /** Callback route path, without origin, query, or fragment. */
  callbackPath: string;
  client: OauthClient;
  /** Read-only iron-session CookieStore supplied by the server application. */
  getCookieStore: () => Promise<CookieStore>;
  /** Receives secret-free operational events and must not throw. */
  onEvent?: (event: AuthEvent) => void;
  provider: OauthProvider;
  /** Request-scoped memoizer used only by the read functions. */
  requestCache?: <T>(fn: () => Promise<T>) => () => Promise<T>;
  /** Provider request timeout in seconds. Defaults to 10. */
  requestTimeout?: number;
  /** Defaults to `provider.defaultScopes` and must include `openid`. */
  scopes?: readonly string[];
  /** Defaults to 30 days and caps inactivity and absolute session lifetime. */
  sessionMaxAgeSeconds?: number;
  /** iron-session password of at least 32 characters; a map supports rotation. */
  sessionPassword: string | Readonly<Record<number, string>>;
  /** Optional strongly consistent store for cross-instance refresh coordination. */
  store?: SharedStore;
  /** Trusted https origins, or http localhost origins for local development. */
  trustedOrigins: readonly string[];
}

/** Internal result helper for an auth operation and its allowed error codes. */
type AuthResult<
  Value extends object | undefined,
  Code extends AuthErrorCode = AuthErrorCode,
> =
  | (Value extends object ? { ok: true } & Value : { ok: true })
  | { ok: false; error: Code };

/**
 * Result of an operation that responds to an HTTP request. Headers contain
 * cookie changes and no-store/referrer protections; the app chooses status and
 * Location.
 */
type AuthHandlerResult<
  Value extends object | undefined,
  Code extends AuthErrorCode = AuthErrorCode,
> = AuthResult<Value, Code> & { headers: Headers };

/** Result of starting authorization, including the provider redirect URL. */
export type AuthorizeResult = AuthHandlerResult<
  { redirectUrl: string },
  AuthorizeErrorCode
>;

/** Result of consuming the provider callback and creating the signed-in session. */
export type CallbackResult = AuthHandlerResult<
  { user: AuthUser },
  CallbackErrorCode
>;

/** Result of revoking tokens and clearing the local session. */
export type SignOutResult = AuthHandlerResult<undefined, SignOutErrorCode>;

/** Result of refreshing the current session, including expected refresh errors. */
export type RefreshResult = AuthResult<
  { refreshResult: "not_needed" | "refreshed" },
  RefreshErrorCode
>;

/** Secret-free lifecycle event emitted only by the auth factory. */
export type AuthEvent =
  | {
      type: "callback_failed";
      error: CallbackErrorCode;
      providerError?: string;
    }
  | {
      type: "refresh_failed";
      error: RefreshErrorCode;
      providerError?: string;
    }
  | { type: "revocation_failed" }
  | {
      type: "session_read_failed";
      error: SessionReadErrorCode;
    }
  | { type: "flow_read_failed"; error: FlowReadErrorCode };

/**
 * Bound server-side entrypoints for provider authorization, cookies, and
 * session reads. Every request handler receives standard Web APIs or iron-session
 * adapters and returns plain data rather than framework responses.
 */
export interface Auth {
  /**
   * Returns an unexpired access token; expired tokens are never returned.
   *
   * @example
   * const accessToken = await getAccessToken();
   */
  getAccessToken: () => Promise<string | undefined>;
  /**
   * Returns the signed-in user's verified basic profile, if present.
   *
   * @example
   * const user = await getCurrentUser();
   */
  getCurrentUser: () => Promise<AuthUser | undefined>;
  /**
   * Returns the active public session, independent of access-token expiry.
   *
   * @example
   * const session = await getSession();
   */
  getSession: () => Promise<AuthSession | undefined>;
  /**
   * Returns the current user's provider identifier, if signed in.
   *
   * @example
   * const userId = await getUserId();
   */
  getUserId: () => Promise<string | undefined>;
  /**
   * Validates the POST origin, creates state/nonce/PKCE values, and writes the
   * short-lived flow cookie.
   *
   * @example
   * const result = await handleAuthorize({ request });
   * result.headers.set("Location", result.ok ? result.redirectUrl : getAdminUrl({ error: result.error }));
   */
  handleAuthorize: (opts: { request: Request }) => Promise<AuthorizeResult>;
  /**
   * Validates and consumes one authorization response, then writes the sealed
   * user and OAuth-token session cookie.
   *
   * @example
   * const result = await handleCallback({ request });
   * result.headers.set("Location", result.ok ? getAdminUrl() : getAdminUrl({ error: result.error }));
   */
  handleCallback: (opts: { request: Request }) => Promise<CallbackResult>;
  /**
   * Refreshes a near-expiry access token and writes through the supplied
   * iron-session CookieJar so framework adapters can propagate cookie changes.
   *
   * @example
   * const response = NextResponse.next();
   * await handleRefresh({ cookieJar: nextProxyCookies(request, response) });
   */
  handleRefresh: (opts: { cookieJar: CookieJar }) => Promise<RefreshResult>;
  /**
   * Revokes the access token when supported and always clears the local cookie
   * after a trusted-origin POST.
   *
   * @example
   * const result = await handleSignOut({ request });
   * return new Response(null, { status: 303, headers: result.headers });
   */
  handleSignOut: (opts: { request: Request }) => Promise<SignOutResult>;
  /**
   * Returns whether the user's session is active, not whether its access token is fresh.
   *
   * @example
   * const signedIn = await isUserSignedIn();
   */
  isUserSignedIn: () => Promise<boolean>;
}

/**
 * Creates a lazily configured auth instance. Configuration is validated once
 * on first use, and request-scoped caching is applied only to session reads.
 *
 * @example
 * const auth = createAuth(() => ({
 *   provider: createVercelProvider(),
 *   client: { clientId: requireEnv("VERCEL_APP_CLIENT_ID"), clientSecret: requireEnv("VERCEL_APP_CLIENT_SECRET") },
 *   callbackPath: getAuthCallbackUrl(), trustedOrigins: TRUSTED_ORIGINS,
 *   sessionPassword: requireEnv("AUTH_SESSION_SECRET"), getCookieStore: cookies,
 *   requestCache: cache,
 * }));
 */
export function createAuth(resolveConfig: () => AuthConfig): Auth {
  let runtime: AuthRuntime | undefined;

  const getRuntime = (): AuthRuntime => {
    if (runtime) {
      return runtime;
    }

    const config = resolveConfig();
    validateConfig(config);

    const sessionMaxAgeSeconds =
      config.sessionMaxAgeSeconds ?? defaultSessionMaxAgeSeconds;
    const requestTimeout =
      config.requestTimeout ?? defaultRequestTimeoutSeconds;
    const scopes = config.scopes ?? config.provider.defaultScopes;
    const originPolicy = createOriginPolicy({
      trustedOrigins: config.trustedOrigins,
    });
    const jwks = createRemoteJWKSet(
      new URL(config.provider.metadata.jwks_uri),
      { timeoutDuration: Math.ceil(requestTimeout * 1000) }
    );

    const emit = (event: AuthEvent): void => {
      config.onEvent?.(event);
    };

    const onFlowUnsealError = (reason: UnsealErrorReason): void => {
      emit({
        error: flowReadErrorCodeByUnsealReason[reason],
        type: "flow_read_failed",
      });
    };
    const onSessionUnsealError = (reason: UnsealErrorReason): void => {
      emit({
        error: sessionReadErrorCodeByUnsealReason[reason],
        type: "session_read_failed",
      });
    };

    const readRawSession = async (): Promise<SessionCookieData | undefined> =>
      readSessionCookie({
        cookieJar: await config.getCookieStore(),
        onUnsealError: onSessionUnsealError,
        password: config.sessionPassword,
        secureCookies: originPolicy.secureCookies,
        sessionMaxAgeSeconds,
      });

    const readActiveSession = async (): Promise<
      SessionCookieData | undefined
    > => {
      const session = await readRawSession();

      if (
        !session ||
        session.providerId !== config.provider.id ||
        session.expiresAt <= Date.now()
      ) {
        return undefined;
      }

      return session;
    };

    runtime = {
      config,
      emit,
      jwks,
      onFlowUnsealError,
      onSessionUnsealError,
      originPolicy,
      readActiveSession: config.requestCache
        ? config.requestCache(readActiveSession)
        : readActiveSession,
      readRawSession,
      requestTimeout,
      scopes,
      sessionMaxAgeSeconds,
    };

    return runtime;
  };

  return {
    getAccessToken: async () => {
      const session = await getRuntime().readActiveSession();

      return session && session.accessTokenExpiresAt > Date.now()
        ? session.accessToken
        : undefined;
    },

    getCurrentUser: async () => (await getRuntime().readActiveSession())?.user,

    getSession: async () => {
      const session = await getRuntime().readActiveSession();

      if (!session) {
        return;
      }

      return {
        expiresAt: session.expiresAt,
        providerId: session.providerId,
        signedInAt: session.signedInAt,
        user: session.user,
      };
    },

    getUserId: async () => (await getRuntime().readActiveSession())?.user.id,

    handleAuthorize: async ({ request }) => {
      const current = getRuntime();
      const headers = createResponseHeaders();

      if (!isTrustedPostRequest({ policy: current.originPolicy, request })) {
        return { error: "invalid_origin", headers, ok: false };
      }

      const requestOrigin = getTrustedRequestOrigin({
        policy: current.originPolicy,
        request,
      });

      if (!requestOrigin) {
        return { error: "invalid_origin", headers, ok: false };
      }

      const redirectUri = new URL(
        current.config.callbackPath,
        requestOrigin
      ).toString();
      const authorization = createAuthorizationRequest({
        clientId: current.config.client.clientId,
        provider: current.config.provider,
        redirectUri,
        scopes: current.scopes,
      });
      const cookieJar = webCookies(request, headers);

      await writeFlowCookie({
        callbackPath: current.config.callbackPath,
        cookieJar,
        flow: authorization.flow,
        onUnsealError: current.onFlowUnsealError,
        password: current.config.sessionPassword,
        secureCookies: current.originPolicy.secureCookies,
      });

      return { headers, ok: true, redirectUrl: authorization.redirectUrl };
    },

    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The ordered OAuth callback checks are kept together for security review.
    handleCallback: async ({ request }) => {
      const current = getRuntime();
      const headers = createResponseHeaders();
      const cookieJar = webCookies(request, headers);
      let flow: AuthorizationFlow | undefined;

      try {
        flow = await readFlowCookie({
          callbackPath: current.config.callbackPath,
          cookieJar,
          onUnsealError: current.onFlowUnsealError,
          password: current.config.sessionPassword,
          secureCookies: current.originPolicy.secureCookies,
        });
      } finally {
        await clearFlowCookie({
          callbackPath: current.config.callbackPath,
          cookieJar,
          onUnsealError: current.onFlowUnsealError,
          password: current.config.sessionPassword,
          secureCookies: current.originPolicy.secureCookies,
        });
      }

      const fail = (opts: {
        error: CallbackErrorCode;
        providerError?: string;
      }): CallbackResult => {
        const event: AuthEvent = {
          error: opts.error,
          type: "callback_failed",
        };

        if (opts.providerError) {
          event.providerError = opts.providerError;
        }

        current.emit(event);
        return { error: opts.error, headers, ok: false };
      };

      if (!flow) {
        return fail({ error: "flow_expired" });
      }

      const callbackUrl = new URL(request.url);
      const callbackOrigin = getTrustedRequestOrigin({
        policy: current.originPolicy,
        request,
      });
      const expectedRedirectUri = callbackOrigin
        ? new URL(current.config.callbackPath, callbackOrigin).toString()
        : undefined;

      if (
        !callbackOrigin ||
        callbackUrl.pathname !== current.config.callbackPath ||
        expectedRedirectUri !== flow.redirectUri
      ) {
        return fail({ error: "flow_expired" });
      }

      const returnedState = callbackUrl.searchParams.get("state") ?? undefined;

      if (
        !(
          returnedState &&
          constantTimeEquals({ left: returnedState, right: flow.state })
        )
      ) {
        return fail({ error: "state_mismatch" });
      }

      const returnedProviderError =
        callbackUrl.searchParams.get("error") ?? undefined;

      if (returnedProviderError) {
        return fail({
          error:
            returnedProviderError === "access_denied"
              ? "access_denied"
              : "provider_error",
          providerError: returnedProviderError.slice(0, 100),
        });
      }

      const code = callbackUrl.searchParams.get("code") ?? undefined;

      if (!code) {
        return fail({ error: "token_exchange_failed" });
      }

      const tokenResult = await exchangeAuthorizationCode({
        client: current.config.client,
        code,
        codeVerifier: flow.codeVerifier,
        provider: current.config.provider,
        redirectUri: flow.redirectUri,
        requestTimeout: current.requestTimeout,
      });

      if (!tokenResult.ok) {
        return fail({
          error: "token_exchange_failed",
          providerError:
            tokenResult.failure.error === "timeout"
              ? undefined
              : tokenResult.failure.providerError,
        });
      }

      if (!tokenResult.tokens.idToken) {
        return fail({ error: "invalid_id_token" });
      }

      let user: AuthUser;

      try {
        user = await verifyIdToken({
          clientId: current.config.client.clientId,
          expectedNonce: flow.nonce,
          idToken: tokenResult.tokens.idToken,
          jwks: current.jwks,
          provider: current.config.provider,
        });
      } catch {
        return fail({ error: "invalid_id_token" });
      }

      const signedInAt = Date.now();
      const expiresAt = tokenResult.tokens.refreshToken
        ? signedInAt + current.sessionMaxAgeSeconds * 1000
        : Math.min(
            tokenResult.tokens.accessTokenExpiresAt,
            signedInAt + current.sessionMaxAgeSeconds * 1000
          );
      const lifetimeSeconds = Math.max(
        1,
        Math.ceil((expiresAt - signedInAt) / 1000)
      );
      const sessionData: SessionCookieData = {
        accessToken: tokenResult.tokens.accessToken,
        accessTokenExpiresAt: tokenResult.tokens.accessTokenExpiresAt,
        expiresAt,
        kind: "auth-session",
        providerId: current.config.provider.id,
        signedInAt,
        user,
      };

      if (tokenResult.tokens.refreshToken) {
        sessionData.refreshToken = tokenResult.tokens.refreshToken;
      }

      await writeSessionCookie({
        cookieJar,
        data: sessionData,
        lifetimeSeconds,
        onUnsealError: current.onSessionUnsealError,
        password: current.config.sessionPassword,
        secureCookies: current.originPolicy.secureCookies,
        sessionMaxAgeSeconds: current.sessionMaxAgeSeconds,
      });

      return { headers, ok: true, user };
    },

    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Refresh outcomes must preserve the documented cookie-write invariants.
    handleRefresh: async ({ cookieJar }) => {
      const current = getRuntime();
      const session = await readSessionCookie({
        cookieJar,
        onUnsealError: current.onSessionUnsealError,
        password: current.config.sessionPassword,
        secureCookies: current.originPolicy.secureCookies,
        sessionMaxAgeSeconds: current.sessionMaxAgeSeconds,
      });

      if (!session) {
        return { ok: true, refreshResult: "not_needed" };
      }

      const now = Date.now();
      const clearExpiredSession = async (): Promise<RefreshResult> => {
        await clearSessionCookie({
          cookieJar,
          onUnsealError: current.onSessionUnsealError,
          password: current.config.sessionPassword,
          secureCookies: current.originPolicy.secureCookies,
          sessionMaxAgeSeconds: current.sessionMaxAgeSeconds,
        });
        current.emit({ error: "session_expired", type: "refresh_failed" });
        return { error: "session_expired", ok: false };
      };

      if (
        session.providerId !== current.config.provider.id ||
        session.expiresAt <= now
      ) {
        return clearExpiredSession();
      }

      const { refreshToken } = session;

      if (!refreshToken) {
        if (session.accessTokenExpiresAt <= now) {
          return clearExpiredSession();
        }

        return { ok: true, refreshResult: "not_needed" };
      }

      if (session.accessTokenExpiresAt - now > refreshThresholdMilliseconds) {
        return { ok: true, refreshResult: "not_needed" };
      }

      let result: Awaited<ReturnType<typeof refreshWithSharedStore>>;

      try {
        const refreshOptions: Parameters<typeof refreshWithSharedStore>[0] = {
          password: current.config.sessionPassword,
          refresh: () =>
            refreshAccessToken({
              client: current.config.client,
              provider: current.config.provider,
              refreshToken,
              requestTimeout: current.requestTimeout,
            }),
          refreshToken,
        };

        if (current.config.store) {
          refreshOptions.store = current.config.store;
        }

        result = await refreshWithSharedStore(refreshOptions);
      } catch {
        current.emit({
          error: "provider_error",
          type: "refresh_failed",
        });
        return { error: "provider_error", ok: false };
      }

      if (!result.ok) {
        const event: AuthEvent = {
          error: result.error,
          type: "refresh_failed",
        };

        if (
          (result.error === "invalid_grant" ||
            result.error === "provider_error") &&
          result.providerError
        ) {
          event.providerError = result.providerError;
        }

        if (result.error === "invalid_grant") {
          await clearSessionCookie({
            cookieJar,
            onUnsealError: current.onSessionUnsealError,
            password: current.config.sessionPassword,
            secureCookies: current.originPolicy.secureCookies,
            sessionMaxAgeSeconds: current.sessionMaxAgeSeconds,
          });
          current.emit(event);
          return { error: "invalid_grant", ok: false };
        }

        current.emit(event);
        return { error: result.error, ok: false };
      }

      const refreshedAt = Date.now();
      const expiresAt = Math.min(
        refreshedAt + current.sessionMaxAgeSeconds * 1000,
        session.signedInAt + current.sessionMaxAgeSeconds * 1000
      );

      try {
        const refreshedSession: SessionCookieData = {
          ...session,
          accessToken: result.tokens.accessToken,
          accessTokenExpiresAt: result.tokens.accessTokenExpiresAt,
          expiresAt,
        };

        if (result.tokens.refreshToken) {
          refreshedSession.refreshToken = result.tokens.refreshToken;
        }

        await writeSessionCookie({
          cookieJar,
          data: refreshedSession,
          lifetimeSeconds: Math.max(
            1,
            Math.ceil((expiresAt - refreshedAt) / 1000)
          ),
          onUnsealError: current.onSessionUnsealError,
          password: current.config.sessionPassword,
          secureCookies: current.originPolicy.secureCookies,
          sessionMaxAgeSeconds: current.sessionMaxAgeSeconds,
        });
      } catch {
        current.emit({
          error: "provider_error",
          type: "refresh_failed",
        });
        return { error: "provider_error", ok: false };
      }

      return { ok: true, refreshResult: "refreshed" };
    },

    handleSignOut: async ({ request }) => {
      const current = getRuntime();
      const headers = createResponseHeaders();

      if (!isTrustedPostRequest({ policy: current.originPolicy, request })) {
        return { error: "invalid_origin", headers, ok: false };
      }

      const cookieJar = webCookies(request, headers);
      const session = await readSessionCookie({
        cookieJar,
        onUnsealError: current.onSessionUnsealError,
        password: current.config.sessionPassword,
        secureCookies: current.originPolicy.secureCookies,
        sessionMaxAgeSeconds: current.sessionMaxAgeSeconds,
      });

      if (
        session?.providerId === current.config.provider.id &&
        current.config.provider.metadata.revocation_endpoint
      ) {
        const revocationOk = await revokeSessionTokens({
          client: current.config.client,
          provider: current.config.provider,
          requestTimeout: current.requestTimeout,
          session,
        });
        if (!revocationOk) {
          current.emit({ type: "revocation_failed" });
        }
      }

      await clearSessionCookie({
        cookieJar,
        onUnsealError: current.onSessionUnsealError,
        password: current.config.sessionPassword,
        secureCookies: current.originPolicy.secureCookies,
        sessionMaxAgeSeconds: current.sessionMaxAgeSeconds,
      });

      return { headers, ok: true };
    },

    isUserSignedIn: async () => Boolean(await getRuntime().readActiveSession()),
  };
}

/**
 * Revokes the session's access token, and its refresh token when the provider
 * does not cascade access-token revocation. Returns `false` if any revocation
 * request failed.
 */
async function revokeSessionTokens(opts: {
  client: OauthClient;
  provider: OauthProvider;
  requestTimeout: number;
  session: SessionCookieData;
}): Promise<boolean> {
  const tokensToRevoke: { token: string; tokenTypeHint: TokenTypeHint }[] = [];

  if (opts.session.accessToken) {
    tokensToRevoke.push({
      token: opts.session.accessToken,
      tokenTypeHint: "access_token",
    });
  }

  if (
    opts.provider.revocationPolicy !== "cascade" &&
    opts.session.refreshToken
  ) {
    tokensToRevoke.push({
      token: opts.session.refreshToken,
      tokenTypeHint: "refresh_token",
    });
  }

  const results = await Promise.allSettled(
    tokensToRevoke.map(({ token, tokenTypeHint }) =>
      revokeToken({
        client: opts.client,
        provider: opts.provider,
        requestTimeout: opts.requestTimeout,
        token,
        tokenTypeHint,
      })
    )
  );

  return results.every((result) => result.status === "fulfilled");
}

/** Builds consistent no-store headers for auth redirects and cookie updates. */
function createResponseHeaders(): Headers {
  return new Headers({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
}

/** Validates security-sensitive configuration before handling any request. */
function validateConfig(config: AuthConfig): void {
  if (!(config.provider.id && config.client.clientId)) {
    throw new Error("Provider and OAuth client identifiers are required.");
  }

  validateCallbackPath(config.callbackPath);
  validateSessionPassword(config.sessionPassword);
  validateRequestLimits({
    requestTimeout: config.requestTimeout,
    sessionMaxAgeSeconds: config.sessionMaxAgeSeconds,
  });
  validateScopes(config.scopes ?? config.provider.defaultScopes);
  validateProviderMetadata({
    client: config.client,
    provider: config.provider,
  });
  createOriginPolicy({ trustedOrigins: config.trustedOrigins });
}

/** Rejects callback paths that could change the configured route destination. */
function validateCallbackPath(callbackPath: string): void {
  if (
    !callbackPath.startsWith("/") ||
    callbackPath.startsWith("//") ||
    callbackPath.includes("?") ||
    callbackPath.includes("#")
  ) {
    throw new Error(
      "callbackPath must be an absolute path without a query or fragment."
    );
  }
}

/** Ensures every iron-session password can safely seal session contents. */
function validateSessionPassword(
  sessionPassword: string | Readonly<Record<number, string>>
): void {
  const passwords =
    typeof sessionPassword === "string"
      ? [sessionPassword]
      : Object.values(sessionPassword);

  if (
    passwords.length === 0 ||
    passwords.some((password) => password.length < 32)
  ) {
    throw new Error(
      "Every iron-session password must be at least 32 characters."
    );
  }
}

/** Validates configured session and provider-request timeout durations. */
function validateRequestLimits(opts: {
  requestTimeout?: number;
  sessionMaxAgeSeconds?: number;
}): void {
  const sessionMaxAgeSeconds =
    opts.sessionMaxAgeSeconds ?? defaultSessionMaxAgeSeconds;
  const requestTimeout = opts.requestTimeout ?? defaultRequestTimeoutSeconds;

  if (
    !Number.isSafeInteger(sessionMaxAgeSeconds) ||
    sessionMaxAgeSeconds <= 0
  ) {
    throw new Error("sessionMaxAgeSeconds must be a positive integer.");
  }

  if (!Number.isFinite(requestTimeout) || requestTimeout <= 0) {
    throw new Error("requestTimeout must be a positive number of seconds.");
  }
}

/** Requires the OpenID Connect scope needed to validate an ID token. */
function validateScopes(scopes: readonly string[]): void {
  if (scopes.length === 0 || !scopes.includes("openid")) {
    throw new Error("The configured scopes must include openid.");
  }
}

/** Validates the provider capabilities and HTTPS endpoints used by the flow. */
function validateProviderMetadata(opts: {
  client: OauthClient;
  provider: OauthProvider;
}): void {
  const { metadata } = opts.provider;
  const challengeMethods = metadata.code_challenge_methods_supported;
  /*
   * `code_challenge_methods_supported` is optional discovery metadata. When it
   * is missing, the document does not say whether the server accepts S256.
   * The authorization request still sends S256, which servers that do not
   * implement PKCE ignore. Reject only a document that lists methods and
   * leaves S256 out, because that server will not accept the challenge.
   */
  const supportsS256 =
    challengeMethods === undefined || challengeMethods.includes("S256");
  const supportsSecureCodeFlow =
    metadata.response_types_supported.includes("code") &&
    supportsS256 &&
    metadata.id_token_signing_alg_values_supported.some(
      (algorithm) => algorithm !== "none" && !algorithm.startsWith("HS")
    );

  if (!supportsSecureCodeFlow) {
    throw new Error(
      "The provider metadata does not support a secure code flow."
    );
  }

  const endpoints = [
    metadata.issuer,
    metadata.authorization_endpoint,
    metadata.token_endpoint,
    metadata.jwks_uri,
    ...(metadata.revocation_endpoint ? [metadata.revocation_endpoint] : []),
  ];

  for (const endpoint of endpoints) {
    validateProviderEndpoint(endpoint);
  }

  if ("getClientAssertion" in opts.client) {
    getClientAssertionType({
      clientAssertionType: opts.client.clientAssertionType,
      provider: opts.provider,
      revocation: false,
    });
    return;
  }

  getClientSecretAuthMethod({ provider: opts.provider, revocation: false });
}

/** Requires provider endpoints to be valid absolute HTTPS URLs. */
function validateProviderEndpoint(endpoint: string): void {
  let url: URL;

  try {
    url = new URL(endpoint);
  } catch (error) {
    throw new Error("Provider metadata contains an invalid endpoint URL.", {
      cause: error,
    });
  }

  if (url.protocol !== "https:") {
    throw new Error("Provider metadata endpoints must use HTTPS.");
  }
}

/** Constant-time comparison used for OAuth state validation. */
function constantTimeEquals(opts: { left: string; right: string }): boolean {
  const left = Buffer.from(opts.left);
  const right = Buffer.from(opts.right);

  return left.length === right.length && timingSafeEqual(left, right);
}

/** Complete provider-bound settings and request-scoped session accessors. */
interface AuthRuntime {
  config: AuthConfig;
  emit: (event: AuthEvent) => void;
  jwks: ReturnType<typeof createRemoteJWKSet>;
  onFlowUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
  onSessionUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
  originPolicy: OriginPolicy;
  readActiveSession: () => Promise<SessionCookieData | undefined>;
  readRawSession: () => Promise<SessionCookieData | undefined>;
  requestTimeout: number;
  scopes: readonly string[];
  sessionMaxAgeSeconds: number;
}
