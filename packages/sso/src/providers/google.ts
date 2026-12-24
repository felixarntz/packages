import type { OauthProvider } from "../openid-configuration";
import googleOpenId from "./google.openid.json" with { type: "json" };

/**
 * Creates the built-in Google provider configuration from the committed copy
 * of its OpenID Connect discovery metadata.
 *
 * @returns Provider metadata and default scopes for Google sign-in.
 *
 * @example
 * const provider = createGoogleProvider();
 */
export function createGoogleProvider(): OauthProvider {
  return {
    authorizationParameters: googleOpenId.authorizationParameters,
    defaultScopes: googleOpenId.defaultScopes,
    id: googleOpenId.id,
    metadata: googleOpenId.metadata,
    revocationPolicy: "cascade",
  };
}
