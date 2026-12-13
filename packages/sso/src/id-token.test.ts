import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyIdToken } from "./id-token";
import { createVercelProvider } from "./providers/vercel";

const provider = createVercelProvider();
const clientId = "client-id";

async function signingKeys(): Promise<{
  privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
  jwks: { keys: Awaited<ReturnType<typeof exportJWK>>[] };
}> {
  const { publicKey, privateKey } = await generateKeyPair("RS256", {
    extractable: true,
  });
  const jwk = await exportJWK(publicKey);
  jwk.alg = "RS256";
  jwk.kid = "test-key";
  jwk.use = "sig";
  return { jwks: { keys: [jwk] }, privateKey };
}

async function sign(opts: {
  privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
  nonce: string;
  picture?: string;
}): Promise<string> {
  return await new SignJWT({
    nonce: opts.nonce,
    picture: opts.picture ?? "https://example.com/avatar.png",
    // biome-ignore lint/style/useNamingConvention: OAuth protocol field name
    preferred_username: "ada",
  })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(provider.metadata.issuer)
    .setAudience(clientId)
    .setSubject("user-1")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(opts.privateKey);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("verifyIdToken", () => {
  it("returns the verified subject and drops a non-HTTPS picture", async () => {
    const keys = await signingKeys();
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json(keys.jwks)));
    const { createRemoteJWKSet } = await import("jose");
    const user = await verifyIdToken({
      clientId,
      expectedNonce: "nonce-1",
      idToken: await sign({
        nonce: "nonce-1",
        picture: "http://example.com/avatar.png",
        privateKey: keys.privateKey,
      }),
      jwks: createRemoteJWKSet(new URL(provider.metadata.jwks_uri)),
      provider,
    });

    expect(user).toEqual({ id: "user-1", username: "ada" });
  });

  it("rejects a token whose nonce does not match the authorization flow", async () => {
    const keys = await signingKeys();
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json(keys.jwks)));
    const { createRemoteJWKSet } = await import("jose");

    await expect(
      verifyIdToken({
        clientId,
        expectedNonce: "expected",
        idToken: await sign({ nonce: "other", privateKey: keys.privateKey }),
        jwks: createRemoteJWKSet(new URL(provider.metadata.jwks_uri)),
        provider,
      })
    ).rejects.toThrow("claims are invalid");
  });
});
