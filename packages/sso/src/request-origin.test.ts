import { describe, expect, it } from "vitest";
import {
  createOriginPolicy,
  getTrustedRequestOrigin,
  isTrustedPostRequest,
} from "./request-origin";

const httpsPolicy = createOriginPolicy({
  trustedOrigins: ["https://app.example"],
});

describe("createOriginPolicy", () => {
  it("allows one https origin and requires secure cookies", () => {
    expect(httpsPolicy.secureCookies).toBe(true);
    expect(httpsPolicy.origins.has("https://app.example")).toBe(true);
  });

  it("allows http only for localhost", () => {
    const policy = createOriginPolicy({
      trustedOrigins: ["http://localhost:3000"],
    });

    expect(policy.secureCookies).toBe(false);
  });

  it("rejects empty, credentialed, path, and mixed-protocol origins", () => {
    expect(() => createOriginPolicy({ trustedOrigins: [] })).toThrow(
      "At least one trusted origin"
    );
    expect(() =>
      createOriginPolicy({ trustedOrigins: ["https://user:pw@app.example"] })
    ).toThrow("Invalid trusted origin");
    expect(() =>
      createOriginPolicy({ trustedOrigins: ["https://app.example/admin"] })
    ).toThrow("Invalid trusted origin");
    expect(() =>
      createOriginPolicy({ trustedOrigins: ["http://app.example"] })
    ).toThrow("Invalid trusted origin");
    expect(() =>
      createOriginPolicy({
        trustedOrigins: ["https://app.example", "http://localhost:3000"],
      })
    ).toThrow("same protocol");
  });
});

describe("trusted requests", () => {
  it("accepts a POST whose URL origin and Origin header match the allowlist", () => {
    const request = new Request("https://app.example/api/auth/authorize", {
      headers: { origin: "https://app.example" },
      method: "POST",
    });

    expect(getTrustedRequestOrigin({ policy: httpsPolicy, request })).toBe(
      "https://app.example"
    );
    expect(isTrustedPostRequest({ policy: httpsPolicy, request })).toBe(true);
  });

  it("rejects missing, mismatched, and non-POST origins", () => {
    const get = new Request("https://app.example/api/auth/authorize", {
      headers: { origin: "https://app.example" },
    });
    const other = new Request("https://app.example/api/auth/authorize", {
      headers: { origin: "https://evil.example" },
      method: "POST",
    });
    const untrustedUrl = new Request(
      "https://evil.example/api/auth/authorize",
      {
        headers: { origin: "https://evil.example" },
        method: "POST",
      }
    );

    expect(isTrustedPostRequest({ policy: httpsPolicy, request: get })).toBe(
      false
    );
    expect(isTrustedPostRequest({ policy: httpsPolicy, request: other })).toBe(
      false
    );
    expect(
      getTrustedRequestOrigin({ policy: httpsPolicy, request: untrustedUrl })
    ).toBeUndefined();
    expect(
      isTrustedPostRequest({
        policy: httpsPolicy,
        request: new Request("https://app.example/sign-in", {
          headers: { origin: "not a url" },
          method: "POST",
        }),
      })
    ).toBe(false);
  });
});
