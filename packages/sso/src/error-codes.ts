/** OAuth and session error identifier safe to return to the UI. */
export const ACCESS_DENIED_ERROR_CODE = "access_denied" as const;

/** Fixed, provider-agnostic copy for `access_denied`. */
export const ACCESS_DENIED_ERROR_MESSAGE =
  "Sign-in was cancelled. To sign in, approve access on the consent page.";

/** OAuth and session error identifier safe to return to the UI. */
export const FLOW_EXPIRED_ERROR_CODE = "flow_expired" as const;

/** Fixed, provider-agnostic copy for `flow_expired`. */
export const FLOW_EXPIRED_ERROR_MESSAGE =
  "The sign-in attempt expired or could not be found. This happens if it took longer than 10 minutes, or was started in another browser or on another address of this site. Please start again.";

/** OAuth and session error identifier safe to return to the UI. */
export const FLOW_INVALID_ERROR_CODE = "flow_invalid" as const;

/** Fixed, provider-agnostic copy for `flow_invalid`. */
export const FLOW_INVALID_ERROR_MESSAGE =
  "The sign-in attempt could not be verified. Please start again.";

/** OAuth and session error identifier safe to return to the UI. */
export const FLOW_PASSWORD_UNKNOWN_ERROR_CODE =
  "flow_password_unknown" as const;

/** Fixed, provider-agnostic copy for `flow_password_unknown`. */
export const FLOW_PASSWORD_UNKNOWN_ERROR_MESSAGE =
  "The sign-in attempt could not be continued. Please start again.";

/** OAuth and session error identifier safe to return to the UI. */
export const INVALID_GRANT_ERROR_CODE = "invalid_grant" as const;

/** Fixed, provider-agnostic copy for `invalid_grant`. */
export const INVALID_GRANT_ERROR_MESSAGE =
  "Your session is no longer valid, for example because access was revoked. Please sign in again.";

/** OAuth and session error identifier safe to return to the UI. */
export const INVALID_ID_TOKEN_ERROR_CODE = "invalid_id_token" as const;

/** Fixed, provider-agnostic copy for `invalid_id_token`. */
export const INVALID_ID_TOKEN_ERROR_MESSAGE =
  "The identity information from the provider could not be verified. Please try again.";

/** OAuth and session error identifier safe to return to the UI. */
export const INVALID_ORIGIN_ERROR_CODE = "invalid_origin" as const;

/** Fixed, provider-agnostic copy for `invalid_origin`. */
export const INVALID_ORIGIN_ERROR_MESSAGE =
  "The request came from an address this site does not trust. Open the site from its regular address and try again.";

/** OAuth and session error identifier safe to return to the UI. */
export const PROVIDER_ERROR_CODE = "provider_error" as const;

/** Fixed, provider-agnostic copy for `provider_error`. */
export const PROVIDER_ERROR_MESSAGE =
  "The sign-in provider reported an error. Please try again later.";

/** OAuth and session error identifier safe to return to the UI. */
export const PROVIDER_TIMEOUT_ERROR_CODE = "provider_timeout" as const;

/** Fixed, provider-agnostic copy for `provider_timeout`. */
export const PROVIDER_TIMEOUT_ERROR_MESSAGE =
  "The sign-in provider did not respond in time. Please try again.";

/** OAuth and session error identifier safe to return to the UI. */
export const REFRESH_LOCK_TIMEOUT_ERROR_CODE = "refresh_lock_timeout" as const;

/** Fixed, provider-agnostic copy for `refresh_lock_timeout`. */
export const REFRESH_LOCK_TIMEOUT_ERROR_MESSAGE =
  "Your session could not be renewed in time. Please try again.";

/** OAuth and session error identifier safe to return to the UI. */
export const SESSION_EXPIRED_ERROR_CODE = "session_expired" as const;

/** Fixed, provider-agnostic copy for `session_expired`. */
export const SESSION_EXPIRED_ERROR_MESSAGE =
  "Your session has expired. Please sign in again.";

/** OAuth and session error identifier safe to return to the UI. */
export const SESSION_INVALID_ERROR_CODE = "session_invalid" as const;

/** Fixed, provider-agnostic copy for `session_invalid`. */
export const SESSION_INVALID_ERROR_MESSAGE =
  "Your session could not be verified. Please sign in again.";

/** OAuth and session error identifier safe to return to the UI. */
export const SESSION_PASSWORD_UNKNOWN_ERROR_CODE =
  "session_password_unknown" as const;

/** Fixed, provider-agnostic copy for `session_password_unknown`. */
export const SESSION_PASSWORD_UNKNOWN_ERROR_MESSAGE =
  "Your session could not be read. Please sign in again.";

/** OAuth and session error identifier safe to return to the UI. */
export const STATE_MISMATCH_ERROR_CODE = "state_mismatch" as const;

/** Fixed, provider-agnostic copy for `state_mismatch`. */
export const STATE_MISMATCH_ERROR_MESSAGE =
  "The sign-in response did not belong to this sign-in attempt. Please start again.";

/** OAuth and session error identifier safe to return to the UI. */
export const TOKEN_EXCHANGE_FAILED_ERROR_CODE =
  "token_exchange_failed" as const;

/** Fixed, provider-agnostic copy for `token_exchange_failed`. */
export const TOKEN_EXCHANGE_FAILED_ERROR_MESSAGE =
  "Sign-in could not be completed with the provider. Please try again.";

/** OAuth and session error identifiers safe to return to the UI. */
export const AUTH_ERROR_CODES = [
  INVALID_ORIGIN_ERROR_CODE,
  ACCESS_DENIED_ERROR_CODE,
  PROVIDER_ERROR_CODE,
  FLOW_EXPIRED_ERROR_CODE,
  FLOW_INVALID_ERROR_CODE,
  FLOW_PASSWORD_UNKNOWN_ERROR_CODE,
  STATE_MISMATCH_ERROR_CODE,
  TOKEN_EXCHANGE_FAILED_ERROR_CODE,
  INVALID_ID_TOKEN_ERROR_CODE,
  INVALID_GRANT_ERROR_CODE,
  SESSION_EXPIRED_ERROR_CODE,
  SESSION_INVALID_ERROR_CODE,
  SESSION_PASSWORD_UNKNOWN_ERROR_CODE,
  PROVIDER_TIMEOUT_ERROR_CODE,
  REFRESH_LOCK_TIMEOUT_ERROR_CODE,
] as const;

/** Error identifiers returned by authentication handlers. */
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

/** Error identifiers that can be returned by `handleAuthorize`. */
export const AUTHORIZE_ERROR_CODES = [
  INVALID_ORIGIN_ERROR_CODE,
] as const satisfies readonly AuthErrorCode[];

/** Error identifiers that can be returned by `handleCallback`. */
export const CALLBACK_ERROR_CODES = [
  ACCESS_DENIED_ERROR_CODE,
  PROVIDER_ERROR_CODE,
  FLOW_EXPIRED_ERROR_CODE,
  STATE_MISMATCH_ERROR_CODE,
  TOKEN_EXCHANGE_FAILED_ERROR_CODE,
  INVALID_ID_TOKEN_ERROR_CODE,
] as const satisfies readonly AuthErrorCode[];

/** Error identifiers that can be returned by `handleRefresh`. */
export const REFRESH_ERROR_CODES = [
  INVALID_GRANT_ERROR_CODE,
  SESSION_EXPIRED_ERROR_CODE,
  PROVIDER_TIMEOUT_ERROR_CODE,
  REFRESH_LOCK_TIMEOUT_ERROR_CODE,
  PROVIDER_ERROR_CODE,
] as const satisfies readonly AuthErrorCode[];

/** Sign-out currently has the same origin error as authorization. */
export const SIGN_OUT_ERROR_CODES = AUTHORIZE_ERROR_CODES;

/** Error identifiers emitted when the session cookie cannot be read. */
export const SESSION_READ_ERROR_CODES = [
  SESSION_EXPIRED_ERROR_CODE,
  SESSION_INVALID_ERROR_CODE,
  SESSION_PASSWORD_UNKNOWN_ERROR_CODE,
] as const satisfies readonly AuthErrorCode[];

/** Error identifiers emitted when the authorization-flow cookie cannot be read. */
export const FLOW_READ_ERROR_CODES = [
  FLOW_EXPIRED_ERROR_CODE,
  FLOW_INVALID_ERROR_CODE,
  FLOW_PASSWORD_UNKNOWN_ERROR_CODE,
] as const satisfies readonly AuthErrorCode[];

/** Error identifiers returned by the authorization handler. */
export type AuthorizeErrorCode = (typeof AUTHORIZE_ERROR_CODES)[number];

/** Error identifiers returned by the callback handler. */
export type CallbackErrorCode = (typeof CALLBACK_ERROR_CODES)[number];

/** Error identifiers returned by the refresh handler. */
export type RefreshErrorCode = (typeof REFRESH_ERROR_CODES)[number];

/** Error identifiers returned by the sign-out handler. */
export type SignOutErrorCode = (typeof SIGN_OUT_ERROR_CODES)[number];

/** Error identifiers emitted when the session cookie cannot be read. */
export type SessionReadErrorCode = (typeof SESSION_READ_ERROR_CODES)[number];

/** Error identifiers emitted when the authorization-flow cookie cannot be read. */
export type FlowReadErrorCode = (typeof FLOW_READ_ERROR_CODES)[number];

const AUTH_ERROR_MESSAGES = {
  [ACCESS_DENIED_ERROR_CODE]: ACCESS_DENIED_ERROR_MESSAGE,
  [FLOW_EXPIRED_ERROR_CODE]: FLOW_EXPIRED_ERROR_MESSAGE,
  [FLOW_INVALID_ERROR_CODE]: FLOW_INVALID_ERROR_MESSAGE,
  [FLOW_PASSWORD_UNKNOWN_ERROR_CODE]: FLOW_PASSWORD_UNKNOWN_ERROR_MESSAGE,
  [INVALID_GRANT_ERROR_CODE]: INVALID_GRANT_ERROR_MESSAGE,
  [INVALID_ID_TOKEN_ERROR_CODE]: INVALID_ID_TOKEN_ERROR_MESSAGE,
  [INVALID_ORIGIN_ERROR_CODE]: INVALID_ORIGIN_ERROR_MESSAGE,
  [PROVIDER_ERROR_CODE]: PROVIDER_ERROR_MESSAGE,
  [PROVIDER_TIMEOUT_ERROR_CODE]: PROVIDER_TIMEOUT_ERROR_MESSAGE,
  [REFRESH_LOCK_TIMEOUT_ERROR_CODE]: REFRESH_LOCK_TIMEOUT_ERROR_MESSAGE,
  [SESSION_EXPIRED_ERROR_CODE]: SESSION_EXPIRED_ERROR_MESSAGE,
  [SESSION_INVALID_ERROR_CODE]: SESSION_INVALID_ERROR_MESSAGE,
  [SESSION_PASSWORD_UNKNOWN_ERROR_CODE]: SESSION_PASSWORD_UNKNOWN_ERROR_MESSAGE,
  [STATE_MISMATCH_ERROR_CODE]: STATE_MISMATCH_ERROR_MESSAGE,
  [TOKEN_EXCHANGE_FAILED_ERROR_CODE]: TOKEN_EXCHANGE_FAILED_ERROR_MESSAGE,
} as const satisfies Record<AuthErrorCode, string>;

/**
 * Checks whether an untrusted value is one of the supported auth error codes.
 * Use this before displaying a code read from a URL parameter.
 */
export function isAuthErrorCode(value: unknown): value is AuthErrorCode {
  return (
    typeof value === "string" &&
    AUTH_ERROR_CODES.some((errorCode) => errorCode === value)
  );
}

/**
 * Returns fixed, provider-agnostic copy suitable for displaying to a user.
 * Provider-supplied descriptions must not be rendered in place of this copy.
 *
 * @example
 * if (isAuthErrorCode(error)) {
 *   const message = getAuthErrorMessage(error);
 * }
 */
export function getAuthErrorMessage(code: AuthErrorCode): string {
  return AUTH_ERROR_MESSAGES[code];
}
