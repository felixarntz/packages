/**
 * OpenID Connect Discovery 1.0 §3 metadata, plus fields from RFC 8414,
 * RFC 7009, and RFC 7662.
 *
 * Property names intentionally remain snake_case so raw discovery JSON can be
 * consumed directly and each property can be matched to the specification.
 */
export interface OpenIdProviderMetadata {
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly authorization_endpoint: string;
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly claims_supported?: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly code_challenge_methods_supported?: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly grant_types_supported?: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly id_token_signing_alg_values_supported: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly introspection_endpoint?: string;
  readonly issuer: string;
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly jwks_uri: string;
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly response_types_supported: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly revocation_endpoint?: string;
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly revocation_endpoint_auth_methods_supported?: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly scopes_supported?: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly subject_types_supported: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly token_endpoint: string;
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly token_endpoint_auth_methods_supported?: readonly string[];
  // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
  readonly userinfo_endpoint?: string;
  readonly [key: string]: unknown;
}

/**
 * Provider revocation behavior when an access token is revoked:
 * - `"token"`: revoking an access token invalidates only that token; refresh
 *   tokens must be revoked separately.
 * - `"cascade"`: revoking an access token also invalidates its associated
 *   refresh token.
 */
export type RevocationPolicy = "token" | "cascade";

/**
 * Provider identity and discovery metadata required by the OAuth/OIDC flow.
 * `id` must remain stable because it is stored with each session.
 */
export interface OauthProvider {
  /**
   * Extra authorization-request query parameters. Names already set by the
   * authorization request, such as `state` and `code_challenge`, are ignored.
   */
  readonly authorizationParameters?: Readonly<Record<string, string>>;
  readonly defaultScopes: readonly string[];
  readonly id: string;
  readonly metadata: OpenIdProviderMetadata;
  /**
   * Whether revoking an access token cascades to its associated refresh token.
   * Defaults to `"token"`.
   */
  readonly revocationPolicy?: RevocationPolicy;
}
