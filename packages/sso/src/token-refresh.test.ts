import { afterEach, describe, expect, it, vi } from "vitest";
import type { SharedStore } from "./shared-store";
import { refreshWithSharedStore } from "./token-refresh";

const password = "session-password-must-be-32-characters";

function memoryStore(): SharedStore {
  const data = new Map<string, string>();

  return {
    delete: ({ key }) => {
      data.delete(key);
      return Promise.resolve();
    },
    get: ({ key }) => Promise.resolve(data.get(key)),
    set: ({ key, value }) => {
      data.set(key, value);
      return Promise.resolve();
    },
    setIfAbsent: ({ key, value }) => {
      if (data.has(key)) {
        return Promise.resolve(false);
      }
      data.set(key, value);
      return Promise.resolve(true);
    },
  };
}

const success = {
  ok: true as const,
  tokens: {
    accessToken: "access",
    accessTokenExpiresAt: Date.now() + 60_000,
    refreshToken: "rotated",
  },
};

afterEach(() => {
  vi.useRealTimers();
});

describe("refreshWithSharedStore", () => {
  it("calls the provider directly when no store is configured", async () => {
    const refresh = vi.fn(() => Promise.resolve(success));

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
      })
    ).resolves.toEqual(success);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("reuses a sealed result and does not call the provider again", async () => {
    const store = memoryStore();
    const refresh = vi.fn(() => Promise.resolve(success));
    await refreshWithSharedStore({
      password,
      refresh,
      refreshToken: "refresh",
      store,
    });
    refresh.mockClear();

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).resolves.toMatchObject({ ok: true, tokens: success.tokens });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shares an invalid_grant without refreshing again", async () => {
    const store = memoryStore();
    const refresh = vi.fn(() =>
      Promise.resolve({
        failure: {
          error: "invalid_grant" as const,
          providerError: "invalid_grant",
        },
        ok: false as const,
      })
    );

    await refreshWithSharedStore({
      password,
      refresh,
      refreshToken: "refresh",
      store,
    });
    refresh.mockClear();

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).resolves.toMatchObject({ error: "invalid_grant", ok: false });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("maps a provider timeout without storing it", async () => {
    const store = memoryStore();
    const refresh = vi.fn(() =>
      Promise.resolve({
        failure: { error: "timeout" as const },
        ok: false as const,
      })
    );

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).resolves.toEqual({ error: "provider_timeout", ok: false });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("returns a lock timeout when the owner never publishes a result", async () => {
    vi.useFakeTimers();
    const store = memoryStore();
    vi.spyOn(store, "setIfAbsent").mockResolvedValue(false);
    const refresh = vi.fn(() => Promise.resolve(success));
    const pending = refreshWithSharedStore({
      password,
      refresh,
      refreshToken: "refresh",
      store,
    });

    await vi.advanceTimersByTimeAsync(3000);

    await expect(pending).resolves.toEqual({
      error: "refresh_lock_timeout",
      ok: false,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("releases the lock on provider_timeout and provider_error so the next attempt can retry immediately", async () => {
    const store = memoryStore();
    const refresh = vi
      .fn()
      .mockResolvedValueOnce({
        failure: { error: "timeout" as const },
        ok: false as const,
      })
      .mockResolvedValueOnce({
        failure: { error: "provider_error" as const },
        ok: false as const,
      })
      .mockResolvedValueOnce(success);

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).resolves.toEqual({ error: "provider_timeout", ok: false });

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).resolves.toEqual({ error: "provider_error", ok: false });

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).resolves.toEqual(success);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("releases the lock when refresh() throws and still works when store.delete is omitted", async () => {
    const store = memoryStore();
    const refresh = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(success);

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).rejects.toThrow("boom");

    await expect(
      refreshWithSharedStore({
        password,
        refresh,
        refreshToken: "refresh",
        store,
      })
    ).resolves.toEqual(success);
    expect(refresh).toHaveBeenCalledTimes(2);

    const storeWithoutDelete: SharedStore = {
      get: store.get,
      set: store.set,
      setIfAbsent: store.setIfAbsent,
    };
    const failingRefresh = vi.fn(() =>
      Promise.resolve({
        failure: { error: "timeout" as const },
        ok: false as const,
      })
    );
    await expect(
      refreshWithSharedStore({
        password,
        refresh: failingRefresh,
        refreshToken: "other-refresh",
        store: storeWithoutDelete,
      })
    ).resolves.toEqual({ error: "provider_timeout", ok: false });
  });
});
