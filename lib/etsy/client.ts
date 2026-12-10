import { createHash, randomBytes } from "node:crypto";
import { requireServiceClient } from "@/lib/supabase/storage";

const API_BASE = "https://api.etsy.com/v3";
const AUTHORIZE_URL = "https://www.etsy.com/oauth/connect";
const TOKEN_URL = "https://api.etsy.com/v3/public/oauth/token";
const PROVIDER = "etsy";
const SCOPES = "transactions_r shops_r";
const REFRESH_MARGIN_MS = 60_000;

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

type StoredToken = {
  access_token: string;
  refresh_token: string;
  expires_at: string;
  shop_id: string | null;
};

export class EtsyNotConnectedError extends Error {}

function credentials() {
  const keystring = process.env.ETSY_API_KEY;
  const secret = process.env.ETSY_SHARED_SECRET;
  if (!keystring || !secret) return null;
  return { keystring, secret };
}

export function isEtsyConfigured(): boolean {
  return credentials() !== null;
}

function requireCredentials() {
  const creds = credentials();
  if (!creds) throw new EtsyNotConnectedError("ETSY_API_KEY and ETSY_SHARED_SECRET are not set");
  return creds;
}

function base64Url(buffer: Buffer): string {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createPkcePair() {
  const verifier = base64Url(randomBytes(48));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  const state = base64Url(randomBytes(24));
  return { verifier, challenge, state };
}

export function etsyAuthorizeUrl(redirectUri: string, state: string, challenge: string): string {
  const { keystring } = requireCredentials();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: keystring,
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

async function requestToken(body: Record<string, string>): Promise<TokenResponse> {
  const { keystring, secret } = requireCredentials();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "x-api-key": `${keystring}:${secret}`,
    },
    body: new URLSearchParams({ client_id: keystring, ...body }).toString(),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Etsy token request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }
  return (await res.json()) as TokenResponse;
}

async function saveToken(token: TokenResponse, extra: { account_id?: string; shop_id?: string } = {}) {
  const { error } = await requireServiceClient()
    .from("integration_tokens")
    .upsert({
      provider: PROVIDER,
      access_token: token.access_token,
      refresh_token: token.refresh_token,
      expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
      updated_at: new Date().toISOString(),
      ...extra,
    });
  if (error) throw new Error(`Saving Etsy token failed: ${error.message}`);
}

async function loadToken(): Promise<StoredToken | null> {
  const { data, error } = await requireServiceClient()
    .from("integration_tokens")
    .select("access_token, refresh_token, expires_at, shop_id")
    .eq("provider", PROVIDER)
    .maybeSingle();
  if (error) throw new Error(`Loading Etsy token failed: ${error.message}`);
  return (data as StoredToken | null) ?? null;
}

async function rawEtsyFetch<T>(path: string, accessToken: string): Promise<T> {
  const { keystring, secret } = requireCredentials();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "x-api-key": `${keystring}:${secret}`,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Etsy API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

export async function completeEtsyConnection(code: string, verifier: string, redirectUri: string) {
  const token = await requestToken({
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
    code,
    code_verifier: verifier,
  });
  const me = await rawEtsyFetch<{ user_id: number; shop_id: number | null }>(
    "/application/users/me",
    token.access_token
  );
  if (!me.shop_id) throw new Error("This Etsy account has no shop");
  await saveToken(token, { account_id: String(me.user_id), shop_id: String(me.shop_id) });
}

async function validSession(): Promise<{ accessToken: string; shopId: string }> {
  const stored = await loadToken();
  if (!stored?.shop_id) throw new EtsyNotConnectedError("Etsy is not connected");
  if (new Date(stored.expires_at).getTime() - Date.now() > REFRESH_MARGIN_MS) {
    return { accessToken: stored.access_token, shopId: stored.shop_id };
  }
  let token: TokenResponse;
  try {
    token = await requestToken({ grant_type: "refresh_token", refresh_token: stored.refresh_token });
  } catch (error) {
    throw new EtsyNotConnectedError(
      `Etsy connection expired, reconnect it (${error instanceof Error ? error.message : "refresh failed"})`
    );
  }
  await saveToken(token);
  return { accessToken: token.access_token, shopId: stored.shop_id };
}

export async function etsyShopFetch<T>(path: string): Promise<T> {
  const { accessToken, shopId } = await validSession();
  return rawEtsyFetch<T>(`/application/shops/${shopId}${path}`, accessToken);
}
