# @felixarntz/sso

OAuth single sign-on with sealed session cookies, PKCE, and refresh coordination.

## Setup

```bash
npm i @felixarntz/sso
```

## Usage

`createAuth` takes a function that returns the provider, client, cookie store, and session password. Resolve secrets inside that function so a missing environment variable fails on use.

Resolve secrets inside the function passed to `createAuth`, so a missing variable fails on use. Alternatively, pass a callback function for when secrets aren't statically defined in a variable, but resolved dynamically at runtime.

Its `getCookieStore` must return an iron-session `CookieStore`. The Next.js `cookies()` function satisfies that type. The `@felixarntz/sso` package itself does not import Next.js.

Handler results use `{ ok: true }` or `{ ok: false, error }`. `error` is a string code. `isAuthErrorCode` and `getAuthErrorMessage` turn that code into fixed user-facing copy.

### Configuration examples

#### Using Google with client secret

Here's a basic example for using Google SSO using client secret in Next.js:

```ts
import "server-only"; // Optional.

import { cookies } from "next/headers";
import { cache } from "react";
import { createAuth, createGoogleProvider } from "@felixarntz/sso";

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export const {
  getAccessToken,
  getCurrentUser,
  handleAuthorize,
  handleCallback,
  handleRefresh,
  handleSignOut,
} = createAuth(() => ({
  callbackPath: "/api/auth/callback",
  client: {
    clientId: requireEnv("GOOGLE_APP_CLIENT_ID"),
    clientSecret: requireEnv("GOOGLE_APP_CLIENT_SECRET"),
  },
  getCookieStore: cookies,
  provider: createGoogleProvider(),
  requestCache: cache,
  sessionPassword: requireEnv("AUTH_SESSION_SECRET"),
  trustedOrigins: ["https://example.com"],
}));
```

#### Using Vercel with OIDC token

Here's a basic example for using Vercel SSO using an OIDC token in Next.js:

```ts
import "server-only"; // Optional.

import { cookies } from "next/headers";
import { cache } from "react";
import { createAuth, createVercelProvider } from "@felixarntz/sso";
import { getVercelOidcToken } from "@vercel/oidc";

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export const {
  getAccessToken,
  getCurrentUser,
  handleAuthorize,
  handleCallback,
  handleRefresh,
  handleSignOut,
} = createAuth(() => ({
  callbackPath: "/api/auth/callback",
  client: {
    clientAssertionType:
      "urn:vercel:params:oauth:client-assertion-type:oidc-bearer",
    clientId: requireEnv("VERCEL_APP_CLIENT_ID"),
    getClientAssertion: () => getVercelOidcToken(),
  },
  getCookieStore: cookies,
  provider: createVercelProvider(),
  requestCache: cache,
  sessionPassword: requireEnv("AUTH_SESSION_SECRET"),
  trustedOrigins: ["https://example.com"],
}));
```

### Next.js route examples

The following examples assume the above code lives in a `@/lib/auth.ts` module.

#### Sign-in route

`app/api/auth/authorize/route.ts` accepts the POST from the sign-in form. A trusted origin receives the provider redirect URL. Any other result redirects back with the error code.

```ts
import { NextResponse } from "next/server";
import { handleAuthorize } from "@/lib/auth";

export async function POST(request: Request): Promise<Response> {
  const result = await handleAuthorize({ request });
  const destination = new URL(
    result.ok ? result.redirectUrl : `/?error=${result.error}`,
    request.url
  );

  return NextResponse.redirect(destination, {
    headers: result.headers,
    status: 303,
  });
}
```

The page starts that POST with a normal form. No client JavaScript is required.

```tsx
import { getCurrentUser } from "@/lib/auth";
import { getAuthErrorMessage, isAuthErrorCode } from "@felixarntz/sso";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const [{ error }, user] = await Promise.all([
    searchParams,
    getCurrentUser(),
  ]);
  const errorCode =
    typeof error === "string" && isAuthErrorCode(error) ? error : undefined;

  if (user) {
    return (
      <form action="/api/auth/signout" method="post">
        <p>Signed in as {user.id}.</p>
        <button type="submit">Sign out</button>
      </form>
    );
  }

  return (
    <form action="/api/auth/authorize" method="post">
      {errorCode ? <p role="alert">{getAuthErrorMessage(errorCode)}</p> : null}
      <button type="submit">Sign in</button>
    </form>
  );
}
```

`getAuthErrorMessage` returns fixed copy. Do not render a description supplied by the provider.

#### Callback route

`app/api/auth/callback/route.ts` is the provider's redirect target. It must be a GET, and its path must be the `callbackPath` passed to `createAuth`.

```ts
import { NextResponse } from "next/server";
import { handleCallback } from "@/lib/auth";

export async function GET(request: Request): Promise<Response> {
  const result = await handleCallback({ request });
  const destination = new URL(
    result.ok ? "/" : `/?error=${result.error}`,
    request.url
  );

  return NextResponse.redirect(destination, {
    headers: result.headers,
    status: 303,
  });
}
```

#### Sign-out route

`app/api/auth/signout/route.ts` revokes the access token when the provider has a revocation endpoint, then clears the session cookie. The local cookie is cleared even when revocation fails.

```ts
import { NextResponse } from "next/server";
import { handleSignOut } from "@/lib/auth";

export async function POST(request: Request): Promise<Response> {
  const result = await handleSignOut({ request });
  const destination = new URL(
    result.ok ? "/" : `/?error=${result.error}`,
    request.url
  );

  return NextResponse.redirect(destination, {
    headers: result.headers,
    status: 303,
  });
}
```

#### Session refresh

Call `handleRefresh` from `proxy.ts` on requests that need a fresh access token. `nextProxyCookies` writes the rotated cookie onto the outgoing response. The matcher below skips prefetch requests, matching the original app.

```ts
import { nextProxyCookies } from "@felixarntz/sso/next";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleRefresh } from "@/lib/auth";

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next();
  await handleRefresh({ cookieJar: nextProxyCookies(request, response) });
  return response;
}

export const config = {
  matcher: [
    {
      missing: [
        { key: "next-router-prefetch", type: "header" },
        { key: "purpose", type: "header", value: "prefetch" },
      ],
      source: "/",
    },
  ],
};
```

`getAccessToken()` returns the access token only while it is unexpired. `getCurrentUser()` still returns the signed-in profile after the access token has expired, until the session itself ends.
