import type { OauthProvider } from "../openid-configuration";
import vercelOpenId from "./vercel.openid.json" with { type: "json" };

/**
 * Creates the built-in Vercel provider configuration from the committed copy
 * of its OpenID Connect discovery metadata.
 *
 * @returns Provider metadata and default scopes for Vercel sign-in.
 *
 * @example
 * const provider = createVercelProvider();
 */
export function createVercelProvider(): OauthProvider {
  return {
    defaultScopes: vercelOpenId.defaultScopes,
    id: vercelOpenId.id,
    metadata: vercelOpenId.metadata,
    revocationPolicy: "cascade",
  };
}
