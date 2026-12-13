import { readFile, writeFile } from "node:fs/promises";

/**
 * Refreshes committed OpenID provider metadata from each provider's discovery
 * document. `id`, `defaultScopes`, and `authorizationParameters` stay as
 * checked in; only `metadata` is replaced. A default scope that the provider
 * no longer advertises fails the script instead of being removed.
 */
const providers = [
  {
    authorizationParameters: {
      // biome-ignore lint/style/useNamingConvention: Google authorization parameter
      access_type: "offline",
    },
    defaultScopes: ["openid", "email", "profile"],
    discoveryUrl:
      "https://accounts.google.com/.well-known/openid-configuration",
    id: "google",
    outputFile: new URL("../src/providers/google.openid.json", import.meta.url),
  },
  {
    defaultScopes: ["openid", "profile", "email", "offline_access"],
    discoveryUrl: "https://vercel.com/.well-known/openid-configuration",
    id: "vercel",
    outputFile: new URL("../src/providers/vercel.openid.json", import.meta.url),
  },
];

const requiredMetadataKeys = [
  "authorization_endpoint",
  "id_token_signing_alg_values_supported",
  "issuer",
  "jwks_uri",
  "response_types_supported",
  "subject_types_supported",
  "token_endpoint",
];

await Promise.all(providers.map((provider) => updateProvider(provider)));

async function updateProvider(provider) {
  const {
    authorizationParameters,
    defaultScopes,
    discoveryUrl,
    id,
    outputFile,
  } = provider;
  const response = await fetch(discoveryUrl);

  if (!response.ok) {
    throw new Error(
      `Discovery request for ${id} failed with status ${response.status}.`
    );
  }

  const metadata = await response.json();

  if (
    typeof metadata !== "object" ||
    metadata === null ||
    Array.isArray(metadata)
  ) {
    throw new Error(`Discovery document for ${id} is not an object.`);
  }

  for (const key of requiredMetadataKeys) {
    if (!Object.hasOwn(metadata, key)) {
      throw new Error(`Discovery document for ${id} is missing ${key}.`);
    }
  }

  const previous = await readPreviousDocument(outputFile);

  const keptScopes = previous?.defaultScopes ?? defaultScopes;
  const keptAuthorizationParameters =
    previous?.authorizationParameters ?? authorizationParameters;
  const scopesSupported = metadata.scopes_supported;

  if (Array.isArray(scopesSupported)) {
    for (const scope of keptScopes) {
      if (!scopesSupported.includes(scope)) {
        throw new Error(
          `${id} no longer advertises the default scope ${scope}.`
        );
      }
    }
  }

  const document = {
    defaultScopes: keptScopes,
    id,
    metadata: sortKeys(metadata),
  };

  if (keptAuthorizationParameters) {
    document.authorizationParameters = sortKeys(keptAuthorizationParameters);
  }
  const next = `${JSON.stringify(sortKeys(document), null, 2)}\n`;
  const current =
    previous === null
      ? null
      : `${JSON.stringify(sortKeys(previous), null, 2)}\n`;

  if (current === next) {
    console.log(`${id} metadata is current.`);
    return;
  }

  await writeFile(outputFile, next);
  console.log(`Updated ${id} metadata.`);
}

async function readPreviousDocument(outputFile) {
  try {
    return JSON.parse(await readFile(outputFile, "utf8"));
  } catch (error) {
    if (
      !(
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "ENOENT"
      )
    ) {
      throw error;
    }
  }

  return null;
}

function sortKeys(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => sortKeys(entry));
  }

  if (typeof value === "object" && value !== null) {
    const sorted = Object.create(null);

    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeys(value[key]);
    }

    return sorted;
  }

  return value;
}
