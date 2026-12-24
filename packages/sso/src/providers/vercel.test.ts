import { describe, expect, it } from "vitest";
import { createVercelProvider } from "./vercel";

describe("createVercelProvider", () => {
  it("returns the fixed Vercel OpenID configuration", () => {
    const provider = createVercelProvider();

    expect(provider.id).toBe("vercel");
    expect(provider.defaultScopes).toContain("openid");
    expect(provider.metadata.issuer).toBe("https://vercel.com");
    expect(provider.metadata.authorization_endpoint).toBe(
      "https://vercel.com/oauth/authorize"
    );
    expect(provider.metadata.token_endpoint).toBe(
      "https://api.vercel.com/login/oauth/token"
    );
    expect(provider.metadata.code_challenge_methods_supported).toEqual([
      "S256",
    ]);
    expect(provider.revocationPolicy).toBe("cascade");
  });
});
