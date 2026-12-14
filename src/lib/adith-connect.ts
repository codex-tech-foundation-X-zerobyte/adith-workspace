/**
 * adith-connect.ts — "Continue with Dex" in ONE file.
 *
 * Copy this file into your project. No dependencies: only `fetch` and
 * WebCrypto, so the same file works in a browser, on a Node server, and in
 * serverless functions (Vercel, Cloudflare Workers, Netlify, Deno, Bun).
 *
 * Quick start
 * -----------
 *   import { createAdith } from "./adith-connect";
 *
 *   const adith = createAdith({
 *     clientId: "your-app",                                   // from ADITH admin
 *     redirectUri: "https://your-app.com/auth/adith/callback",
 *     clientSecret: process.env.ADITH_CLIENT_SECRET,          // server/serverless only — never in browser code
 *   });
 *
 *   // 1. Send the person to Dex by ADITH (store `transaction` in a short-lived
 *   //    HttpOnly cookie on a server, or sessionStorage in a browser):
 *   const { url, transaction } = await adith.getLoginUrl();
 *
 *   // 2. On your callback route, finish the sign-in:
 *   const { user, tokens } = await adith.handleCallback(callbackUrl, transaction);
 *   // user.sub is the person's stable ID in YOUR app. Create your own session.
 *
 * Security notes
 * --------------
 * - Authorization code flow with PKCE (S256) for every client.
 * - The ID token signature is verified against Dex's published JWKS
 *   (ES256), and issuer / audience / expiry / nonce are all checked.
 * - Browser apps are PUBLIC clients: no client secret, ever.
 * - Server and serverless apps are CONFIDENTIAL clients: keep the secret in
 *   an environment variable, never in git or browser code.
 */

export interface AdithConfig {
  /** Dex by ADITH issuer. Defaults to the live service. */
  issuer?: string;
  /** Your registered client ID, e.g. "zerobyte-sandbox". */
  clientId: string;
  /** Exact callback URL registered for your app. */
  redirectUri: string;
  /** Server / serverless only. Omit in browsers. */
  clientSecret?: string;
  /** Extra scopes beyond openid. Default: ["profile", "email"]. */
  scopes?: string[];
  /** Custom fetch (tests, proxies). Defaults to global fetch. */
  fetch?: typeof fetch;
  /** Allowed clock skew when checking token expiry. Default 5s. */
  clockToleranceSeconds?: number;
}

export interface AdithTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  createdAt: number;
}

export interface AdithUser {
  /** Stable user ID for your app. Use this as your user key. */
  sub: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  picture?: string;
  phoneNumber?: string;
  /** Session ID at Dex by ADITH. */
  sid?: string;
  /** How strongly they signed in: urn:adith:aal1 (one step) or urn:adith:aal2 (two steps). */
  acr?: string;
  authTime?: number;
}

export interface AdithTokens {
  accessToken: string;
  idToken: string;
  refreshToken?: string;
  /** Milliseconds since epoch when the access token expires. */
  expiresAt: number;
  scope?: string;
}

export class AdithError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "AdithError";
  }
}

/** Build config from environment variables (server / serverless). */
export function adithConfigFromEnv(env: Record<string, string | undefined>): AdithConfig {
  const clientId = env.ADITH_CLIENT_ID;
  const redirectUri = env.ADITH_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    throw new AdithError("bad_config", "Set ADITH_CLIENT_ID and ADITH_REDIRECT_URI environment variables.");
  }
  return {
    issuer: env.ADITH_ISSUER || "https://adith-id.onrender.com",
    clientId,
    redirectUri,
    clientSecret: env.ADITH_CLIENT_SECRET || undefined,
  };
}

// ---------------------------------------------------------------------------
// Small helpers (exported for tests and advanced use)
// ---------------------------------------------------------------------------

const b64url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const b64urlDecode = (value: string): Uint8Array => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export const randomToken = (bytes = 32): string => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

export async function pkceChallenge(codeVerifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier))));
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  const part = token.split(".")[1];
  if (!part) throw new AdithError("invalid_id_token", "The ID token is unreadable.");
  return JSON.parse(new TextDecoder().decode(b64urlDecode(part))) as Record<string, unknown>;
}

const safeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
  end_session_endpoint?: string;
  code_challenge_methods_supported?: string[];
}

interface Jwk {
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
  kid?: string;
  alg?: string;
  use?: string;
}

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------

export function createAdith(cfg: AdithConfig) {
  const issuer = (cfg.issuer ?? "https://adith-id.onrender.com").replace(/\/$/, "");
  if (new URL(issuer).protocol !== "https:" && !["localhost", "127.0.0.1"].includes(new URL(issuer).hostname)) {
    throw new AdithError("insecure_issuer", "The Dex by ADITH issuer must use https.");
  }
  const doFetch: typeof fetch = cfg.fetch ?? ((...args) => fetch(...args));
  const tolerance = cfg.clockToleranceSeconds ?? 5;
  let discoveryCache: Promise<Discovery> | undefined;
  let jwksCache: { keys: Jwk[]; fetchedAt: number } | undefined;

  async function discovery(): Promise<Discovery> {
    discoveryCache ??= (async () => {
      let doc: Discovery;
      try {
        const res = await doFetch(`${issuer}/.well-known/openid-configuration`);
        if (!res.ok) throw new Error(String(res.status));
        doc = (await res.json()) as Discovery;
      } catch {
        discoveryCache = undefined;
        throw new AdithError("discovery_failed", "Could not reach Dex by ADITH. Try again.");
      }
      if (doc.issuer !== issuer) {
        discoveryCache = undefined;
        throw new AdithError("issuer_mismatch", "Dex by ADITH answered with an unexpected issuer.");
      }
      if (!doc.code_challenge_methods_supported?.includes("S256")) {
        discoveryCache = undefined;
        throw new AdithError("unsupported_provider", "Dex by ADITH does not offer PKCE S256.");
      }
      return doc;
    })();
    return discoveryCache;
  }

  async function jwks(forceRefresh = false): Promise<Jwk[]> {
    if (!forceRefresh && jwksCache && Date.now() - jwksCache.fetchedAt < 10 * 60_000) return jwksCache.keys;
    const doc = await discovery();
    const res = await doFetch(doc.jwks_uri);
    if (!res.ok) throw new AdithError("jwks_failed", "Could not load Dex by ADITH signing keys.");
    const body = (await res.json()) as { keys?: Jwk[] };
    jwksCache = { keys: body.keys ?? [], fetchedAt: Date.now() };
    return jwksCache.keys;
  }

  /** Verify an ID token's ES256 signature and claims. Returns the user. */
  async function verifyIdToken(idToken: string, expectedNonce?: string): Promise<AdithUser> {
    const parts = idToken.split(".");
    if (parts.length !== 3) throw new AdithError("invalid_id_token", "The ID token is unreadable.");
    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0]!))) as { alg?: string; kid?: string };
    if (header.alg !== "ES256") throw new AdithError("invalid_id_token", "Unexpected ID token signing algorithm.");

    let keys = await jwks();
    let jwk = keys.find((k) => k.kid === header.kid) ?? (keys.length === 1 ? keys[0] : undefined);
    if (!jwk) {
      keys = await jwks(true); // key rotation: refetch once
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) {
      throw new AdithError("invalid_id_token", "No matching Dex by ADITH signing key.");
    }
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      b64urlDecode(parts[2]!) as BufferSource,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`) as BufferSource,
    );
    if (!valid) throw new AdithError("invalid_id_token", "The ID token signature is invalid.");

    const claims = decodeJwtPayload(idToken);
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== issuer) throw new AdithError("invalid_id_token", "The ID token came from an unexpected issuer.");
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(cfg.clientId)) throw new AdithError("invalid_id_token", "The ID token was not issued for this app.");
    if (typeof claims.exp !== "number" || claims.exp + tolerance < now) {
      throw new AdithError("invalid_id_token", "The ID token has expired.");
    }
    if (typeof claims.iat === "number" && claims.iat - tolerance > now) {
      throw new AdithError("invalid_id_token", "The ID token is from the future.");
    }
    if (expectedNonce !== undefined && !(typeof claims.nonce === "string" && safeEqual(claims.nonce, expectedNonce))) {
      throw new AdithError("nonce_mismatch", "The ID token does not belong to this sign-in.");
    }
    if (typeof claims.sub !== "string" || !claims.sub) {
      throw new AdithError("invalid_id_token", "The ID token has no user ID.");
    }
    return {
      sub: claims.sub,
      email: typeof claims.email === "string" ? claims.email : undefined,
      emailVerified: typeof claims.email_verified === "boolean" ? claims.email_verified : undefined,
      name: typeof claims.name === "string" ? claims.name : undefined,
      picture: typeof claims.picture === "string" ? claims.picture : undefined,
      phoneNumber: typeof claims.phone_number === "string" ? claims.phone_number : undefined,
      sid: typeof claims.sid === "string" ? claims.sid : undefined,
      acr: typeof claims.acr === "string" ? claims.acr : undefined,
      authTime: typeof claims.auth_time === "number" ? claims.auth_time : undefined,
    };
  }

  /**
   * Step 1: build the Dex by ADITH sign-in URL.
   * Store `transaction` somewhere only your app can read (HttpOnly cookie on
   * a server, sessionStorage in a browser) until the callback. It expires
   * in 10 minutes and must be single-use.
   */
  async function getLoginUrl(options: { scopes?: string[]; offline?: boolean; loginHint?: string } = {}) {
    const doc = await discovery();
    const transaction: AdithTransaction = {
      state: randomToken(),
      nonce: randomToken(),
      codeVerifier: randomToken(48),
      createdAt: Date.now(),
    };
    const scopes = [...new Set(["openid", ...(options.scopes ?? cfg.scopes ?? ["profile", "email"]), ...(options.offline ? ["offline_access"] : [])])];
    const query = new URLSearchParams({
      client_id: cfg.clientId,
      response_type: "code",
      redirect_uri: cfg.redirectUri,
      scope: scopes.join(" "),
      state: transaction.state,
      nonce: transaction.nonce,
      code_challenge: await pkceChallenge(transaction.codeVerifier),
      code_challenge_method: "S256",
    });
    if (options.offline) query.set("prompt", "consent");
    if (options.loginHint) query.set("login_hint", options.loginHint);
    return { url: `${doc.authorization_endpoint}?${query}`, transaction };
  }

  async function tokenRequest(body: Record<string, string>): Promise<Record<string, unknown>> {
    const doc = await discovery();
    const headers: Record<string, string> = {
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    };
    const form = new URLSearchParams(body);
    if (cfg.clientSecret) {
      headers.authorization = `Basic ${btoa(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`)}`;
    } else {
      form.set("client_id", cfg.clientId);
    }
    let res: Response;
    try {
      res = await doFetch(doc.token_endpoint, { method: "POST", headers, body: form });
    } catch {
      throw new AdithError("token_exchange_failed", "Could not reach Dex by ADITH. Try again.");
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || typeof json.id_token !== "string") {
      throw new AdithError(
        "token_exchange_failed",
        String(json.error_description ?? json.error ?? "Dex by ADITH could not finish the sign-in."),
      );
    }
    return json;
  }

  const toTokens = (json: Record<string, unknown>): AdithTokens => ({
    accessToken: String(json.access_token),
    idToken: String(json.id_token),
    refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : undefined,
    expiresAt: Date.now() + Number(json.expires_in ?? 0) * 1000,
    scope: typeof json.scope === "string" ? json.scope : undefined,
  });

  /**
   * Step 2: call on your callback route with the full callback URL and the
   * transaction you stored in step 1. Returns the verified user and tokens.
   * Create YOUR OWN session from `user.sub` after this.
   */
  async function handleCallback(callbackUrl: string, transaction: AdithTransaction) {
    if (Date.now() - transaction.createdAt > 10 * 60_000) {
      throw new AdithError("transaction_expired", "This sign-in took too long. Try again.");
    }
    const params = new URL(callbackUrl).searchParams;
    if (!params.get("state") || !safeEqual(params.get("state")!, transaction.state)) {
      throw new AdithError("bad_state", "This sign-in does not match the one that was started.");
    }
    const providerError = params.get("error");
    if (providerError) {
      throw new AdithError(providerError, params.get("error_description") ?? providerError);
    }
    const code = params.get("code");
    if (!code) throw new AdithError("provider_error", "Dex by ADITH did not return a sign-in code.");
    const json = await tokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: cfg.redirectUri,
      code_verifier: transaction.codeVerifier,
    });
    const user = await verifyIdToken(String(json.id_token), transaction.nonce);
    return { user, tokens: toTokens(json) };
  }

  /** Exchange a refresh token for fresh tokens. The old refresh token stops working. */
  async function refresh(refreshToken: string) {
    const json = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
    const user = await verifyIdToken(String(json.id_token));
    return { user, tokens: toTokens(json) };
  }

  /** Fetch the person's current profile claims with an access token. */
  async function getUser(accessToken: string): Promise<Record<string, unknown>> {
    const doc = await discovery();
    if (!doc.userinfo_endpoint) throw new AdithError("unsupported_provider", "No userinfo endpoint.");
    const res = await doFetch(doc.userinfo_endpoint, { headers: { authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new AdithError("session_revoked", "The access token is no longer valid.");
    return (await res.json()) as Record<string, unknown>;
  }

  /** URL that signs the person out of Dex by ADITH (then back to your app, if registered). */
  async function getLogoutUrl(idToken: string, postLogoutRedirectUri?: string): Promise<string> {
    const doc = await discovery();
    if (!doc.end_session_endpoint) throw new AdithError("unsupported_provider", "No end-session endpoint.");
    const query = new URLSearchParams({ id_token_hint: idToken, client_id: cfg.clientId });
    if (postLogoutRedirectUri) query.set("post_logout_redirect_uri", postLogoutRedirectUri);
    return `${doc.end_session_endpoint}?${query}`;
  }

  return { getLoginUrl, handleCallback, refresh, getUser, getLogoutUrl, verifyIdToken, discovery };
}

export type Adith = ReturnType<typeof createAdith>;

// ---------------------------------------------------------------------------
// Transaction storage adapters (pick the one for your runtime)
// ---------------------------------------------------------------------------

/** Server / serverless: serialize the transaction into a short-lived cookie. */
export function transactionCookie(transaction: AdithTransaction, name = "adith_tx"): string {
  const value = btoa(JSON.stringify(transaction)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

/** Server / serverless: read the transaction back from a Cookie header. */
export function transactionFromCookieHeader(cookieHeader: string | null | undefined, name = "adith_tx"): AdithTransaction | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name && rest.length) {
      try {
        return JSON.parse(new TextDecoder().decode(b64urlDecode(rest.join("=")))) as AdithTransaction;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Browser: start sign-in (stores the transaction in sessionStorage, then redirects). */
export async function startBrowserLogin(adith: Adith, options?: { scopes?: string[]; loginHint?: string }): Promise<void> {
  const { url, transaction } = await adith.getLoginUrl(options);
  window.sessionStorage.setItem("adith_tx", JSON.stringify(transaction));
  window.location.assign(url);
}

/** Browser: finish sign-in on your callback page. */
export async function finishBrowserLogin(adith: Adith) {
  const raw = window.sessionStorage.getItem("adith_tx");
  window.sessionStorage.removeItem("adith_tx");
  if (!raw) throw new AdithError("bad_state", "This sign-in was not started here. Try again.");
  return adith.handleCallback(window.location.href, JSON.parse(raw) as AdithTransaction);
}
