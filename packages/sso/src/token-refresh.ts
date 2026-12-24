import { createHash } from "node:crypto";
import { sealData, unsealData } from "iron-session";
import { z } from "zod";
import type { SharedStore } from "./shared-store";
import type { OauthTokenSet, TokenEndpointResult } from "./token-endpoint";

const lockTtlSeconds = 30;
const resultTtlSeconds = 2 * 60;
const lockWaitMilliseconds = 3000;
const lockPollMilliseconds = 100;

const storedSuccessSchema = z.object({
  kind: z.literal("refresh-success"),
  tokens: z.object({
    accessToken: z.string().min(1),
    accessTokenExpiresAt: z.number().positive(),
    refreshToken: z.string().min(1).optional(),
  }),
});

/** Internal result used by create-auth to produce its public handler result. */
type CoordinatedRefreshResult =
  | { ok: true; tokens: OauthTokenSet }
  | {
      ok: false;
      error: "invalid_grant" | "provider_error";
      providerError?: string;
    }
  | {
      ok: false;
      error: "provider_timeout" | "refresh_lock_timeout";
    };

/**
 * Refreshes directly when no shared store is configured, or coordinates one
 * refresh across instances with an expiring lock and encrypted result record.
 */
export async function refreshWithSharedStore(opts: {
  refreshToken: string;
  password: string | Readonly<Record<number, string>>;
  store?: SharedStore;
  refresh: () => Promise<TokenEndpointResult>;
}): Promise<CoordinatedRefreshResult> {
  if (!opts.store) {
    return mapTokenResult(await opts.refresh());
  }

  const tokenHash = createHash("sha256")
    .update(opts.refreshToken)
    .digest("hex");
  const lockKey = `auth:refresh:lock:${tokenHash}`;
  const resultKey = `auth:refresh:result:${tokenHash}`;
  const existingResult = await readSharedResult({
    key: resultKey,
    password: opts.password,
    store: opts.store,
  });

  if (existingResult) {
    return existingResult;
  }

  const acquiredLock = await opts.store.setIfAbsent({
    key: lockKey,
    ttlSeconds: lockTtlSeconds,
    value: "locked",
  });

  if (!acquiredLock) {
    return waitForSharedResult({
      key: resultKey,
      password: opts.password,
      store: opts.store,
    });
  }

  let publishedResult = false;

  try {
    const racedResult = await readSharedResult({
      key: resultKey,
      password: opts.password,
      store: opts.store,
    });

    if (racedResult) {
      publishedResult = true;
      return racedResult;
    }

    const result = mapTokenResult(await opts.refresh());

    if (result.ok || result.error === "invalid_grant") {
      try {
        await writeSharedResult({
          key: resultKey,
          password: opts.password,
          result,
          store: opts.store,
        });
        publishedResult = true;
      } catch {
        if (!result.ok) {
          return result;
        }
      }
    }

    return result;
  } finally {
    if (!publishedResult && opts.store.delete) {
      try {
        await opts.store.delete({ key: lockKey });
      } catch {
        /*
         * Lock release is best-effort so cleanup failures never mask the
         * refresh result or error; the lock TTL remains the fallback.
         */
      }
    }
  }
}

/** Reads and authenticates a shared refresh result, if another request stored one. */
async function readSharedResult(opts: {
  store: SharedStore;
  key: string;
  password: string | Readonly<Record<number, string>>;
}): Promise<CoordinatedRefreshResult | undefined> {
  const value = await opts.store.get({ key: opts.key });

  if (value === undefined) {
    return undefined;
  }

  if (value === "invalid_grant") {
    return {
      error: "invalid_grant",
      ok: false,
      providerError: "invalid_grant",
    };
  }

  const unsealed: unknown = await unsealData(value, {
    password: opts.password,
    ttl: resultTtlSeconds,
  });
  const parsed = storedSuccessSchema.safeParse(unsealed);

  if (!parsed.success) {
    throw new Error("The shared refresh result is invalid.");
  }

  return { ok: true, tokens: parsed.data.tokens };
}

/** Stores a successful refresh as a short-lived iron-session encrypted seal. */
async function writeSharedResult(opts: {
  store: SharedStore;
  key: string;
  password: string | Readonly<Record<number, string>>;
  result: CoordinatedRefreshResult;
}): Promise<void> {
  if (!opts.result.ok) {
    await opts.store.set({
      key: opts.key,
      ttlSeconds: resultTtlSeconds,
      value: "invalid_grant",
    });
    return;
  }

  const tokens: {
    accessToken: string;
    accessTokenExpiresAt: number;
    refreshToken?: string;
  } = {
    accessToken: opts.result.tokens.accessToken,
    accessTokenExpiresAt: opts.result.tokens.accessTokenExpiresAt,
  };

  if (opts.result.tokens.refreshToken) {
    tokens.refreshToken = opts.result.tokens.refreshToken;
  }

  const value = await sealData(
    { kind: "refresh-success", tokens },
    { password: opts.password, ttl: resultTtlSeconds }
  );

  await opts.store.set({
    key: opts.key,
    ttlSeconds: resultTtlSeconds,
    value,
  });
}

/** Polls briefly for the lock owner to publish its result. */
function waitForSharedResult(opts: {
  store: SharedStore;
  key: string;
  password: string | Readonly<Record<number, string>>;
}): Promise<CoordinatedRefreshResult> {
  const deadline = Date.now() + lockWaitMilliseconds;
  const poll = async (): Promise<CoordinatedRefreshResult> => {
    const result = await readSharedResult(opts);

    if (result) {
      return result;
    }

    if (Date.now() >= deadline) {
      return { error: "refresh_lock_timeout", ok: false };
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, lockPollMilliseconds);
    });

    return poll();
  };

  return poll();
}

/** Maps token endpoint failures to the refresh operation's internal result. */
function mapTokenResult(result: TokenEndpointResult): CoordinatedRefreshResult {
  if (result.ok) {
    return result;
  }

  if (result.failure.error === "invalid_grant") {
    const failure: {
      error: "invalid_grant";
      ok: false;
      providerError?: string;
    } = {
      error: "invalid_grant",
      ok: false,
    };

    if (result.failure.providerError) {
      failure.providerError = result.failure.providerError;
    }

    return failure;
  }

  if (result.failure.error === "timeout") {
    return { error: "provider_timeout", ok: false };
  }

  const failure: {
    error: "provider_error";
    ok: false;
    providerError?: string;
  } = {
    error: "provider_error",
    ok: false,
  };

  if (result.failure.providerError) {
    failure.providerError = result.failure.providerError;
  }

  return failure;
}
