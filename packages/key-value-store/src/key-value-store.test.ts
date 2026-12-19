import { describe, expect, it } from "vitest";
import { KeyValueStore } from "./key-value-store";
import type { KeyValueStoreAdapterV1 } from "./spec";

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe("KeyValueStore", () => {
  it("reads, replaces, and deletes through the adapter", async () => {
    const stored = new Map<string, string>();
    const store = new KeyValueStore({
      adapter: {
        delete: ({ key }) => {
          stored.delete(key);
          return Promise.resolve();
        },
        get: ({ key }) => Promise.resolve(stored.get(key)),
        listPrefix: ({ prefix }) =>
          Promise.resolve(
            [...stored.entries()]
              .filter(([key]) => key.startsWith(prefix))
              .map(([key, value]) => ({ key, value }))
          ),
        set: ({ key, ttlSeconds, value }) => {
          stored.set(
            key,
            ttlSeconds === undefined ? value : `${value}:${ttlSeconds}`
          );
          return Promise.resolve();
        },
      },
    });

    await expect(store.get({ key: "a" })).resolves.toBeUndefined();
    await store.delete({ key: "missing" });
    await store.set({ key: "a", ttlSeconds: 5, value: "one" });
    await expect(store.get({ key: "a" })).resolves.toBe("one:5");
    await store.set({ key: "user/1", value: "ada" });
    await expect(store.listPrefix({ prefix: "user/" })).resolves.toEqual([
      { key: "user/1", value: "ada" },
    ]);
    await expect(store.listPrefix({ prefix: "" })).resolves.toEqual([
      { key: "a", value: "one:5" },
      { key: "user/1", value: "ada" },
    ]);
    await store.delete({ key: "a" });
    await expect(store.get({ key: "a" })).resolves.toBeUndefined();
  });

  it("rejects a ttl that is not a positive integer", async () => {
    const store = new KeyValueStore({
      adapter: {
        delete: () => Promise.resolve(),
        get: () => Promise.resolve(undefined),
        listPrefix: () => Promise.resolve([]),
        set: () => Promise.resolve(),
      },
    });
    await expect(
      store.set({ key: "a", ttlSeconds: 0, value: "x" })
    ).rejects.toThrow(
      "`ttlSeconds` must be an integer greater than or equal to 1."
    );
    await expect(
      store.setMany({
        entries: { a: { ttlSeconds: 1.5, value: "x" } },
      })
    ).rejects.toThrow(
      "`ttlSeconds` must be an integer greater than or equal to 1."
    );
  });

  it("uses native batch methods when stopOnError is true", async () => {
    const calls = { deleteMany: 0, get: 0, getMany: 0, set: 0, setMany: 0 };
    const adapter: KeyValueStoreAdapterV1 = {
      delete: () => Promise.resolve(),
      deleteMany: () => {
        calls.deleteMany += 1;
        return Promise.resolve();
      },
      get: () => {
        calls.get += 1;
        return Promise.resolve("single");
      },
      getMany: ({ keys }) => {
        calls.getMany += 1;
        const values: Record<string, string> = Object.create(null);
        for (const key of keys) {
          values[key] = key;
        }
        return Promise.resolve(values);
      },
      listPrefix: () => Promise.resolve([]),
      set: () => {
        calls.set += 1;
        return Promise.resolve();
      },
      setMany: () => {
        calls.setMany += 1;
        return Promise.resolve();
      },
    };
    const store = new KeyValueStore({ adapter });

    await expect(
      store.getMany({ keys: ["b", "a"], stopOnError: true })
    ).resolves.toEqual({ a: "a", b: "b" });
    await store.setMany({
      entries: { a: { ttlSeconds: 2, value: "x" } },
      stopOnError: true,
    });
    await store.deleteMany({ keys: ["a"], stopOnError: true });
    expect(calls).toEqual({
      deleteMany: 1,
      get: 0,
      getMany: 1,
      set: 0,
      setMany: 1,
    });
  });

  it("fans out omitted batch methods and omits absent keys", async () => {
    const seen: string[] = [];
    const store = new KeyValueStore({
      adapter: {
        delete: ({ key }) => {
          seen.push(`delete:${key}`);
          if (key === "denied") {
            return Promise.reject(new Error("denied"));
          }
          return Promise.resolve();
        },
        get: ({ key }) => {
          seen.push(`get:${key}`);
          if (key === "missing") {
            return Promise.resolve(undefined);
          }
          if (key === "denied") {
            return Promise.reject(new Error("denied"));
          }
          return Promise.resolve(key);
        },
        listPrefix: () => Promise.resolve([]),
        set: ({ key, ttlSeconds, value }) => {
          seen.push(`set:${key}:${value}:${ttlSeconds ?? ""}`);
          if (key === "denied") {
            return Promise.reject(new Error("denied"));
          }
          return Promise.resolve();
        },
      },
      maxConcurrency: 2,
    });

    await expect(store.getMany({ keys: [] })).resolves.toEqual({});
    await expect(store.setMany({ entries: {} })).resolves.toEqual({});
    await expect(store.deleteMany({ keys: [] })).resolves.toEqual({});
    expect(seen).toEqual([]);

    await expect(
      store.getMany({ keys: ["b", "missing", "denied"] })
    ).resolves.toEqual({
      b: { ok: true, value: "b" },
      denied: { error: expect.any(Error), ok: false },
    });
    await expect(
      store.setMany({
        entries: {
          a: { ttlSeconds: 3, value: "one" },
          denied: { value: "no" },
        },
      })
    ).resolves.toEqual({
      a: { ok: true },
      denied: { error: expect.any(Error), ok: false },
    });
    await expect(store.deleteMany({ keys: ["a", "denied"] })).resolves.toEqual({
      a: { ok: true },
      denied: { error: expect.any(Error), ok: false },
    });
    expect(seen).toEqual([
      "get:b",
      "get:missing",
      "get:denied",
      "set:a:one:3",
      "set:denied:no:",
      "delete:a",
      "delete:denied",
    ]);
  });

  it("rejects the batch on the first failure when stopOnError is true", async () => {
    const failure = new Error("denied");
    let started = 0;
    const gate = deferred();
    const store = new KeyValueStore({
      adapter: {
        delete: () => Promise.resolve(),
        get: ({ key }) => {
          started += 1;
          if (key === "denied") {
            return Promise.reject(failure);
          }
          return gate.promise.then(() => key);
        },
        listPrefix: () => Promise.resolve([]),
        set: () => Promise.resolve(),
      },
      maxConcurrency: 1,
    });

    const pending = store.getMany({
      keys: ["denied", "later"],
      stopOnError: true,
    });
    await expect(pending).rejects.toBe(failure);
    expect(started).toBe(1);
    gate.resolve();
  });
});
