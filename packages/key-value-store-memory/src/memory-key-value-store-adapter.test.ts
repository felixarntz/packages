import { describe, expect, it } from "vitest";
import {
  createMemoryKeyValueStore,
  memoryKeyValueStore,
} from "./create-memory-key-value-store";

describe("MemoryKeyValueStoreAdapter", () => {
  it("replaces a value and resolves a missing read and delete", async () => {
    const adapter = createMemoryKeyValueStore();
    await expect(adapter.get({ key: "a" })).resolves.toBeUndefined();
    await expect(adapter.delete({ key: "a" })).resolves.toBeUndefined();
    await adapter.set({ key: "a", value: "one" });
    await expect(adapter.get({ key: "a" })).resolves.toBe("one");
    await adapter.set({ key: "a", value: "two" });
    await expect(adapter.get({ key: "a" })).resolves.toBe("two");
    expect(adapter.storage.get("a")?.expiresAt).toBeUndefined();
    await adapter.delete({ key: "a" });
    expect(adapter.storage.has("a")).toBe(false);
  });

  it("stores a TTL and drops the entry once it is expired", async () => {
    const adapter = createMemoryKeyValueStore();
    await adapter.set({ key: "a", ttlSeconds: 5, value: "one" });
    const expiresAt = adapter.storage.get("a")?.expiresAt ?? 0;
    expect(expiresAt).toBeGreaterThan(Date.now());
    const stored = adapter.storage.get("a");
    if (stored) {
      stored.expiresAt = Date.now() - 1;
    }
    await expect(adapter.get({ key: "a" })).resolves.toBeUndefined();
    expect(adapter.storage.has("a")).toBe(false);
  });

  it("lists keys by raw prefix and removes expired entries", async () => {
    const adapter = createMemoryKeyValueStore();
    await adapter.set({ key: "user/1", value: "ada" });
    await adapter.set({ key: "user-settings", value: "theme" });
    await adapter.set({ key: "user/old", ttlSeconds: 5, value: "gone" });
    const expired = adapter.storage.get("user/old");
    if (expired) {
      expired.expiresAt = Date.now() - 1;
    }
    await expect(adapter.listPrefix({ prefix: "user/" })).resolves.toEqual([
      { key: "user/1", value: "ada" },
    ]);
    expect(adapter.storage.has("user/old")).toBe(false);
    await expect(adapter.listPrefix({ prefix: "" })).resolves.toEqual([
      { key: "user/1", value: "ada" },
      { key: "user-settings", value: "theme" },
    ]);
  });

  it("rejects an aborted write before changing storage", async () => {
    const adapter = createMemoryKeyValueStore();
    const controller = new AbortController();
    controller.abort();
    await expect(
      adapter.set({
        abortSignal: controller.signal,
        key: "a",
        value: "one",
      })
    ).rejects.toBe(controller.signal.reason);
    expect(adapter.storage.size).toBe(0);
  });

  it("exposes a map on the shared adapter", () => {
    expect(memoryKeyValueStore.storage).toBeInstanceOf(Map);
  });

  it("uses the map passed to createMemoryKeyValueStore", async () => {
    const storage = new Map();
    const adapter = createMemoryKeyValueStore({ storage });
    expect(adapter.storage).toBe(storage);
    await adapter.set({ key: "a", value: "one" });
    expect(storage.get("a")).toEqual({ value: "one" });
  });
});
