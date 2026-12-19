import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createUpstashRedisKeyValueStore,
  upstashRedisKeyValueStore,
} from "./create-upstash-redis-key-value-store";
import { UpstashRedisKeyValueStoreAdapter } from "./upstash-redis-key-value-store-adapter";

interface MockClient {
  config: Record<string, unknown>;
  del: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  mget: ReturnType<typeof vi.fn>;
  scan: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
}

const { clients, pending } = vi.hoisted(() => ({
  clients: [] as MockClient[],
  pending: { next: undefined as Partial<MockClient> | undefined },
}));

vi.mock("@upstash/redis", () => ({
  // biome-ignore lint/style/useNamingConvention: this is the SDK export name
  Redis: class Redis {
    constructor(config: Record<string, unknown>) {
      const client: MockClient = {
        config,
        del: pending.next?.del ?? vi.fn(async () => 0),
        get: pending.next?.get ?? vi.fn(async () => null),
        mget: pending.next?.mget ?? vi.fn(async () => []),
        scan: pending.next?.scan ?? vi.fn(async () => ["0", []]),
        set: pending.next?.set ?? vi.fn(async () => "OK"),
      };
      pending.next = undefined;
      clients.push(client);
      Object.assign(this, client);
    }
  },
}));

function latestClient(): MockClient {
  const client = clients.at(-1);
  if (!client) {
    throw new Error("Expected a Redis client.");
  }
  return client;
}

describe("UpstashRedisKeyValueStoreAdapter", () => {
  beforeEach(() => {
    clients.length = 0;
    pending.next = undefined;
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("KV_REST_API_TOKEN", "");
  });

  it("exports a shared adapter and a factory", () => {
    expect(upstashRedisKeyValueStore).toBeInstanceOf(
      UpstashRedisKeyValueStoreAdapter
    );
    expect(createUpstashRedisKeyValueStore()).toBeInstanceOf(
      UpstashRedisKeyValueStoreAdapter
    );
    expect(createUpstashRedisKeyValueStore()).not.toBe(
      upstashRedisKeyValueStore
    );
  });

  it("reads credentials from options before the environment", async () => {
    const adapter = createUpstashRedisKeyValueStore({
      token: "option-token",
      url: "https://option.upstash.io",
    });
    await adapter.get({ key: "a" });
    expect(latestClient().config).toMatchObject({
      automaticDeserialization: false,
      token: "option-token",
      url: "https://option.upstash.io",
    });
  });

  it("stores a string and a TTL in seconds", async () => {
    const adapter = createUpstashRedisKeyValueStore();
    await adapter.set({ key: "a", value: "one" });
    await adapter.set({ key: "b", ttlSeconds: 5, value: "two" });
    expect(clients[0]?.set).toHaveBeenCalledWith("a", "one");
    expect(clients[1]?.set).toHaveBeenCalledWith("b", "two", { ex: 5 });
  });

  it("returns undefined for a missing key and deletes by key", async () => {
    const adapter = createUpstashRedisKeyValueStore();
    await expect(adapter.get({ key: "missing" })).resolves.toBeUndefined();
    await adapter.delete({ key: "missing" });
    expect(clients[1]?.del).toHaveBeenCalledWith("missing");
  });

  it("reads and deletes many keys in one command", async () => {
    const adapter = createUpstashRedisKeyValueStore();
    pending.next = { mget: vi.fn(async () => ["one", null]) };
    await expect(adapter.getMany({ keys: ["a", "missing"] })).resolves.toEqual({
      a: "one",
    });
    await expect(adapter.getMany({ keys: [] })).resolves.toEqual({});
    pending.next = { del: vi.fn(async () => 1) };
    await adapter.deleteMany({ keys: ["a", "missing"] });
    await adapter.deleteMany({ keys: [] });
    expect(clients[0]?.mget).toHaveBeenCalledWith("a", "missing");
    expect(clients[1]?.del).toHaveBeenCalledWith("a", "missing");
    expect(clients).toHaveLength(2);
  });

  it("scans a prefix and omits keys that disappear before the read", async () => {
    const adapter = createUpstashRedisKeyValueStore();
    const scan = vi
      .fn()
      .mockResolvedValueOnce(["10", ["user/1", "user/1"]])
      .mockResolvedValueOnce(["0", ["user/2"]]);
    pending.next = {
      mget: vi.fn(async () => ["ada", null]),
      scan,
    };
    await expect(adapter.listPrefix({ prefix: "user/" })).resolves.toEqual([
      { key: "user/1", value: "ada" },
    ]);
    expect(scan).toHaveBeenNthCalledWith(1, "0", {
      match: "user/*",
      type: "string",
    });
    expect(scan).toHaveBeenNthCalledWith(2, "10", {
      match: "user/*",
      type: "string",
    });
    expect(clients[0]?.mget).toHaveBeenCalledWith("user/1", "user/2");
  });

  it("escapes glob characters in the prefix", async () => {
    const adapter = createUpstashRedisKeyValueStore();
    const scan = vi.fn(async () => ["0", []] as [string, string[]]);
    pending.next = { scan };
    await adapter.listPrefix({ prefix: "a*b?[c]" });
    expect(scan).toHaveBeenCalledWith("0", {
      match: "a\\*b\\?\\[c\\]*",
      type: "string",
    });
  });

  it("rejects an aborted read before calling Redis", async () => {
    const adapter = createUpstashRedisKeyValueStore();
    const controller = new AbortController();
    controller.abort("stopped");
    await expect(
      adapter.get({ abortSignal: controller.signal, key: "a" })
    ).rejects.toBe("stopped");
    expect(clients).toHaveLength(0);
  });

  it("passes the call signal to the Redis client", async () => {
    const adapter = createUpstashRedisKeyValueStore();
    const controller = new AbortController();
    await adapter.get({ abortSignal: controller.signal, key: "a" });
    expect(latestClient().config["signal"]).toBe(controller.signal);
  });
});
