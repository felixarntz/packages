import { timingSafeEqual } from "node:crypto";
import type { createRemoteJWKSet } from "jose";
import { jwtVerify } from "jose";
import type { OauthProvider } from "./openid-configuration";

/** Basic profile fields extracted only from a successfully verified ID token. */
export interface AuthUser {
  /** HTTPS URL from the OpenID Connect `picture` claim. */
  avatarUrl?: string;
  email?: string;
  /** Verified OpenID Connect `sub` claim. */
  id: string;
  name?: string;
  /** OpenID Connect `preferred_username` claim. */
  username?: string;
}

/**
 * Verifies an ID token's signature, issuer, audience, allowed algorithm,
 * lifetime, required claims, and nonce before mapping profile claims.
 */
export async function verifyIdToken(opts: {
  idToken: string;
  expectedNonce: string;
  provider: OauthProvider;
  clientId: string;
  jwks: ReturnType<typeof createRemoteJWKSet>;
}): Promise<AuthUser> {
  const algorithms =
    opts.provider.metadata.id_token_signing_alg_values_supported.filter(
      (algorithm) => algorithm !== "none" && !algorithm.startsWith("HS")
    );

  const { payload } = await jwtVerify(opts.idToken, opts.jwks, {
    algorithms,
    audience: opts.clientId,
    issuer: opts.provider.metadata.issuer,
    requiredClaims: ["exp", "iat", "sub", "nonce"],
  });

  if (
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    typeof payload["nonce"] !== "string" ||
    !constantTimeEquals({
      left: payload["nonce"],
      right: opts.expectedNonce,
    }) ||
    (payload["azp"] !== undefined && payload["azp"] !== opts.clientId) ||
    (Array.isArray(payload.aud) &&
      payload.aud.length > 1 &&
      payload["azp"] !== opts.clientId)
  ) {
    throw new Error("The ID token claims are invalid.");
  }

  const avatarUrl = getHttpsUrl(payload["picture"]);

  const user: AuthUser = { id: payload.sub };

  if (typeof payload["name"] === "string") {
    user.name = payload["name"];
  }
  if (typeof payload["preferred_username"] === "string") {
    user.username = payload["preferred_username"];
  }
  if (typeof payload["email"] === "string") {
    user.email = payload["email"];
  }
  if (avatarUrl) {
    user.avatarUrl = avatarUrl;
  }

  return user;
}

/** Compares equal-length UTF-8 values without data-dependent early exits. */
function constantTimeEquals(opts: { left: string; right: string }): boolean {
  const left = Buffer.from(opts.left);
  const right = Buffer.from(opts.right);

  return left.length === right.length && timingSafeEqual(left, right);
}

/** Accepts only absolute HTTPS picture URLs from the verified claims. */
function getHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
