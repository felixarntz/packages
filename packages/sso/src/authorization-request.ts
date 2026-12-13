import { createHash, randomBytes } from "node:crypto";
import type { OauthProvider } from "./openid-configuration";

/** Sealed values needed to validate and complete one authorization response. */
export interface AuthorizationFlow {
  codeVerifier: string;
  expiresAt: number;
  nonce: string;
  redirectUri: string;
  state: string;
}

/** Authorization URL and one-time flow values generated for a sign-in. */
export interface AuthorizationRequest {
  flow: AuthorizationFlow;
  redirectUrl: string;
}

/**
 * Generates cryptographically random state, nonce, and PKCE values, then
 * constructs the provider authorization URL. Callers must seal `flow` in a
 * short-lived, HTTP-only cookie before redirecting the browser.
 */
export function createAuthorizationRequest(opts: {
  provider: OauthProvider;
  clientId: string;
  redirectUri: string;
  scopes: readonly string[];
  now?: number;
}): AuthorizationRequest {
  const state = randomToken();
  const nonce = randomToken();
  const codeVerifier = randomToken();
  const challenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const url = new URL(opts.provider.metadata.authorization_endpoint);

  for (const [name, value] of Object.entries(
    opts.provider.authorizationParameters ?? {}
  )) {
    if (!RESERVED_AUTHORIZATION_PARAMETERS.has(name)) {
      url.searchParams.set(name, value);
    }
  }

  url.searchParams.set("client_id", opts.clientId);
  url.searchParams.set("redirect_uri", opts.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", opts.scopes.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");

  return {
    flow: {
      codeVerifier,
      expiresAt: (opts.now ?? Date.now()) + 10 * 60 * 1000,
      nonce,
      redirectUri: opts.redirectUri,
      state,
    },
    redirectUrl: url.toString(),
  };
}

const RESERVED_AUTHORIZATION_PARAMETERS = new Set([
  "client_id",
  "code_challenge",
  "code_challenge_method",
  "nonce",
  "redirect_uri",
  "response_type",
  "scope",
  "state",
]);

/** Creates a 256-bit base64url value without padding. */
function randomToken(): string {
  return randomBytes(32).toString("base64url");
}
