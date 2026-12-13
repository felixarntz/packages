import { describe, expect, it } from "vitest";
import { nextProxyCookies } from "./next";

describe("nextProxyCookies", () => {
  it("is re-exported for Next.js proxy cookie jars", () => {
    expect(typeof nextProxyCookies).toBe("function");
  });
});
