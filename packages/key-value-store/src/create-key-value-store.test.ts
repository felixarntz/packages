import { describe, expect, it } from "vitest";
import { keyValueStore } from "./create-key-value-store";
import { KeyValueStore } from "./key-value-store";
import type { KeyValueStoreAdapterV1 } from "./spec";

const adapter: KeyValueStoreAdapterV1 = {
  delete: () => Promise.resolve(),
  get: () => Promise.resolve(undefined),
  listPrefix: () => Promise.resolve([]),
  set: () => Promise.resolve(),
};

describe("keyValueStore", () => {
  it("returns a KeyValueStore", () => {
    expect(keyValueStore({ adapter })).toBeInstanceOf(KeyValueStore);
  });

  it("rejects a maxConcurrency below 1", () => {
    expect(() => keyValueStore({ adapter, maxConcurrency: 0 })).toThrow(
      "`maxConcurrency` must be an integer greater than or equal to 1."
    );
  });

  it("rejects a non-integer maxConcurrency", () => {
    expect(() => keyValueStore({ adapter, maxConcurrency: 1.5 })).toThrow(
      "`maxConcurrency` must be an integer greater than or equal to 1."
    );
  });
});
