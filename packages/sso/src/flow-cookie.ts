import type {
  CookieJar,
  CookieStore,
  SessionOptions,
  UnsealErrorReason,
} from "iron-session";
import { getIronSession } from "iron-session";
import { z } from "zod";
import type { AuthorizationFlow } from "./authorization-request";

const flowLifetimeSeconds = 10 * 60;

const flowCookieSchema = z.object({
  codeVerifier: z.string().min(1),
  expiresAt: z.number().int().positive(),
  kind: z.literal("auth-flow"),
  nonce: z.string().min(1),
  redirectUri: z.string().url(),
  state: z.string().min(1),
});

/** Values kept only in the short-lived, sealed authorization-flow cookie. */
export interface FlowCookieData extends AuthorizationFlow {
  kind: "auth-flow";
}

/**
 * Reads and validates the current sign-in flow cookie. The flow expires after
 * ten minutes and is bound to the configured callback path.
 */
export async function readFlowCookie(opts: {
  cookieJar: CookieJar | CookieStore;
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  callbackPath: string;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
  now?: number;
}): Promise<AuthorizationFlow | undefined> {
  const session = await getIronSession<FlowCookieData>(
    opts.cookieJar,
    getFlowSessionOptions(opts)
  );
  const parsed = flowCookieSchema.safeParse(session);

  if (!parsed.success || parsed.data.expiresAt <= (opts.now ?? Date.now())) {
    return undefined;
  }

  return {
    codeVerifier: parsed.data.codeVerifier,
    expiresAt: parsed.data.expiresAt,
    nonce: parsed.data.nonce,
    redirectUri: parsed.data.redirectUri,
    state: parsed.data.state,
  };
}

/**
 * Seals one authorization flow in an HTTP-only cookie. The caller must only
 * invoke this after validating the request's Origin and callback destination.
 */
export async function writeFlowCookie(opts: {
  cookieJar: CookieJar | CookieStore;
  flow: AuthorizationFlow;
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  callbackPath: string;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
}): Promise<void> {
  const session = await getIronSession<FlowCookieData>(
    opts.cookieJar,
    getFlowSessionOptions(opts)
  );

  Object.assign(session, { kind: "auth-flow", ...opts.flow });
  await session.save();
}

/** Clears the flow cookie on every callback outcome. */
export async function clearFlowCookie(opts: {
  cookieJar: CookieJar | CookieStore;
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  callbackPath: string;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
}): Promise<void> {
  const session = await getIronSession<FlowCookieData>(
    opts.cookieJar,
    getFlowSessionOptions(opts)
  );

  session.destroy();
}

/** Creates identical iron-session options for flow reads, writes, and clears. */
function getFlowSessionOptions(opts: {
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  callbackPath: string;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
}): SessionOptions {
  const cookieName = opts.secureCookies ? "__Secure-auth-flow" : "auth-flow";

  return {
    cookieName,
    cookieOptions: {
      httpOnly: true,
      path: opts.callbackPath,
      sameSite: "lax",
      secure: opts.secureCookies,
    },
    onUnsealError: opts.onUnsealError,
    password: opts.password,
    ttl: flowLifetimeSeconds + 60,
  };
}
