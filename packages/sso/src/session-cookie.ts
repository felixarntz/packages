import type {
  CookieJar,
  CookieStore,
  SessionOptions,
  UnsealErrorReason,
} from "iron-session";
import { getIronSession } from "iron-session";
import { z } from "zod";
import type { AuthUser } from "./id-token";

const defaultSessionMaxAgeSeconds = 30 * 24 * 60 * 60;

const sessionCookieSchema = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: z.number().int().positive(),
  expiresAt: z.number().int().positive(),
  kind: z.literal("auth-session"),
  providerId: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
  signedInAt: z.number().int().positive(),
  user: z.object({
    avatarUrl: z.string().url().optional(),
    email: z.string().optional(),
    id: z.string().min(1),
    name: z.string().optional(),
    username: z.string().optional(),
  }),
});

/** Public, non-secret session data returned to server-side application code. */
export interface AuthSession {
  /** Absolute session end, capped by the access token when refresh is unavailable. */
  expiresAt: number;
  providerId: string;
  /** Milliseconds since the Unix epoch. */
  signedInAt: number;
  user: AuthUser;
}

/** Private session-cookie payload, including OAuth tokens sealed by iron-session. */
export interface SessionCookieData extends AuthSession {
  accessToken: string;
  accessTokenExpiresAt: number;
  kind: "auth-session";
  refreshToken?: string;
}

/**
 * Reads and validates a sealed session cookie. Invalid or expired contents are
 * treated as signed out; callers must not use token fields before validation.
 */
export async function readSessionCookie(opts: {
  cookieJar: CookieJar | CookieStore;
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  sessionMaxAgeSeconds?: number;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
  now?: number;
}): Promise<SessionCookieData | undefined> {
  const session = await getIronSession<SessionCookieData>(
    opts.cookieJar,
    getSessionOptions(opts)
  );
  const parsed = sessionCookieSchema.safeParse(session);

  if (!parsed.success) {
    if (session.kind !== undefined) {
      opts.onUnsealError("invalid", new Error("Invalid session cookie data."));
    }

    return undefined;
  }

  return parsed.data;
}

/**
 * Seals session and token data in the HTTP-only cookie. `lifetimeSeconds`
 * bounds both inactivity and absolute session expiry through the validated
 * `expiresAt` value.
 */
export async function writeSessionCookie(opts: {
  cookieJar: CookieJar | CookieStore;
  data: SessionCookieData;
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  sessionMaxAgeSeconds?: number;
  lifetimeSeconds: number;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
}): Promise<void> {
  const session = await getIronSession<SessionCookieData>(
    opts.cookieJar,
    getSessionOptions({
      ...opts,
      lifetimeSeconds: opts.lifetimeSeconds,
    })
  );

  Object.assign(session, opts.data);
  await session.save();
}

/** Clears all session-cookie data using the same name and path used for writes. */
export async function clearSessionCookie(opts: {
  cookieJar: CookieJar | CookieStore;
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  sessionMaxAgeSeconds?: number;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
}): Promise<void> {
  const session = await getIronSession<SessionCookieData>(
    opts.cookieJar,
    getSessionOptions(opts)
  );

  session.destroy();
}

/** Creates shared iron-session settings and reserves 60 seconds for cookie skew. */
function getSessionOptions(opts: {
  password: string | Readonly<Record<number, string>>;
  secureCookies: boolean;
  sessionMaxAgeSeconds?: number;
  lifetimeSeconds?: number;
  onUnsealError: (reason: UnsealErrorReason, error: unknown) => void;
}): SessionOptions {
  const maxAge =
    opts.lifetimeSeconds ??
    opts.sessionMaxAgeSeconds ??
    defaultSessionMaxAgeSeconds;

  return {
    cookieName: opts.secureCookies ? "__Host-auth-session" : "auth-session",
    cookieOptions: {
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: opts.secureCookies,
    },
    onUnsealError: opts.onUnsealError,
    password: opts.password,
    ttl: maxAge + 60,
  };
}
