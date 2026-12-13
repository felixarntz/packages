/** Normalized origin allowlist and cookie transport settings. */
export interface OriginPolicy {
  readonly origins: ReadonlySet<string>;
  readonly secureCookies: boolean;
}

/**
 * Validates configured origins and derives whether secure cookie prefixes are
 * required. Only all-HTTPS origins or all-HTTP localhost origins are allowed.
 */
export function createOriginPolicy(opts: {
  trustedOrigins: readonly string[];
}): OriginPolicy {
  if (opts.trustedOrigins.length === 0) {
    throw new Error("At least one trusted origin is required.");
  }

  const origins = new Set<string>();
  let protocol: string | undefined;

  for (const origin of opts.trustedOrigins) {
    let parsedOrigin: URL;

    try {
      parsedOrigin = new URL(origin);
    } catch (error) {
      throw new Error(`Invalid trusted origin: ${origin}`, { cause: error });
    }

    if (
      parsedOrigin.origin !== origin ||
      parsedOrigin.username ||
      parsedOrigin.password ||
      parsedOrigin.search ||
      parsedOrigin.hash ||
      (parsedOrigin.protocol !== "https:" &&
        !(
          parsedOrigin.protocol === "http:" &&
          parsedOrigin.hostname === "localhost"
        ))
    ) {
      throw new Error(`Invalid trusted origin: ${origin}`);
    }

    protocol ??= parsedOrigin.protocol;

    if (protocol !== parsedOrigin.protocol) {
      throw new Error("Trusted origins must use the same protocol.");
    }

    origins.add(parsedOrigin.origin);
  }

  return { origins, secureCookies: protocol === "https:" };
}

/**
 * Returns the request origin only when it is in the configured allowlist.
 * Never use an untrusted Host or forwarded-host value to build a redirect URI.
 */
export function getTrustedRequestOrigin(opts: {
  request: Request;
  policy: OriginPolicy;
}): string | undefined {
  let requestOrigin: string;

  try {
    requestOrigin = new URL(opts.request.url).origin;
  } catch {
    return undefined;
  }

  return opts.policy.origins.has(requestOrigin) ? requestOrigin : undefined;
}

/**
 * Validates a browser POST against both its request origin and the trusted
 * origin allowlist. Missing, malformed, or mismatched Origin headers fail.
 */
export function isTrustedPostRequest(opts: {
  request: Request;
  policy: OriginPolicy;
}): boolean {
  if (opts.request.method !== "POST") {
    return false;
  }

  const requestOrigin = getTrustedRequestOrigin(opts);
  const originHeader = opts.request.headers.get("origin");

  if (!(requestOrigin && originHeader)) {
    return false;
  }

  try {
    const parsedOrigin = new URL(originHeader);
    return (
      parsedOrigin.origin === originHeader && originHeader === requestOrigin
    );
  } catch {
    return false;
  }
}
