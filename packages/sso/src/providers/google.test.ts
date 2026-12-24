import { describe, expect, it } from "vitest";
import { createGoogleProvider } from "./google";

describe("createGoogleProvider", () => {
  it("returns the fixed Google OpenID configuration", () => {
    const provider = createGoogleProvider();

    expect(provider.id).toBe("google");
    expect(provider.authorizationParameters).toEqual({
      // biome-ignore lint/style/useNamingConvention: Google authorization parameter
      access_type: "offline",
    });
    expect(provider.defaultScopes).toEqual(["openid", "email", "profile"]);
    expect(provider.metadata.issuer).toBe("https://accounts.google.com");
    expect(provider.metadata.authorization_endpoint).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth"
    );
    expect(provider.metadata.token_endpoint).toBe(
      "https://oauth2.googleapis.com/token"
    );
    expect(provider.metadata.code_challenge_methods_supported).toContain(
      "S256"
    );
    expect(provider.revocationPolicy).toBe("cascade");
  });
});
