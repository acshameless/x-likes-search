/**
 * X API OAuth 2.0 Authorization Code + PKCE (read-only scopes).
 * Security guarantees:
 * - Never requests X password or reads browser cookies.
 * - Never bundles X App Secret in frontend code.
 * - Never logs access/refresh tokens.
 * - Stores tokens strictly in extension private storage (chrome.storage.local).
 */

const TOKEN_STORAGE_KEY = 'x_likes_oauth_tokens_v1';
const X_AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize';
const X_TOKEN_URL = 'https://api.x.com/2/oauth2/token';
const X_REVOKE_URL = 'https://api.x.com/2/oauth2/revoke';

export const REQUIRED_SCOPES = [
  'tweet.read',
  'users.read',
  'like.read',
  'offline.access',
];

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  scope: string;
  userId?: string;
  username?: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function generatePkcePair(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const codeVerifier = base64UrlEncode(randomBytes);
  const encoded = new TextEncoder().encode(codeVerifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const codeChallenge = base64UrlEncode(new Uint8Array(digest));
  return { codeVerifier, codeChallenge };
}

export function getDefaultRedirectUri(): string {
  if (typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL) {
    return chrome.identity.getRedirectURL('oauth2');
  }
  return 'https://localhost/oauth2';
}

export async function getStoredTokens(): Promise<OAuthTokens | null> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const res = await chrome.storage.local.get(TOKEN_STORAGE_KEY);
    return (res[TOKEN_STORAGE_KEY] as OAuthTokens) ?? null;
  }
  return null;
}

export async function saveTokens(tokens: OAuthTokens): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [TOKEN_STORAGE_KEY]: tokens });
  }
}

export async function clearTokens(): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.remove(TOKEN_STORAGE_KEY);
  }
}

export async function connectXOAuth(
  clientId: string,
  customRedirectUri?: string
): Promise<OAuthTokens> {
  if (!clientId.trim()) {
    throw new Error('Please configure your X API OAuth 2.0 Client ID in Settings first.');
  }
  if (typeof chrome === 'undefined' || !chrome.identity?.launchWebAuthFlow) {
    throw new Error('Chrome Identity API is only available inside the Chrome extension.');
  }

  const redirectUri = customRedirectUri?.trim() || getDefaultRedirectUri();
  const { codeVerifier, codeChallenge } = await generatePkcePair();
  const stateBytes = new Uint8Array(16);
  crypto.getRandomValues(stateBytes);
  const state = base64UrlEncode(stateBytes);

  const authUrl = new URL(X_AUTHORIZE_URL);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId.trim());
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', REQUIRED_SCOPES.join(' '));
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  const callbackUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive: true,
  });

  if (!callbackUrl) {
    throw new Error('OAuth authorization was cancelled.');
  }

  const parsed = new URL(callbackUrl);
  const returnedState = parsed.searchParams.get('state');
  const code = parsed.searchParams.get('code');
  const error = parsed.searchParams.get('error');

  if (error) {
    throw new Error(`X OAuth error: ${error}`);
  }
  if (returnedState !== state || !code) {
    throw new Error('OAuth state mismatch or missing authorization code.');
  }

  const body = new URLSearchParams({
    code,
    grant_type: 'authorization_code',
    client_id: clientId.trim(),
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  const tokenRes = await fetch(X_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`Failed to exchange OAuth code (${tokenRes.status}).`);
  }

  const data = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  const tokens: OAuthTokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in ?? 7200) * 1000,
    scope: data.scope ?? REQUIRED_SCOPES.join(' '),
  };

  await saveTokens(tokens);
  return tokens;
}

export async function refreshAccessToken(
  clientId: string,
  tokens: OAuthTokens
): Promise<OAuthTokens> {
  if (!tokens.refreshToken) {
    throw new Error('No refresh token available. Please reconnect your X account.');
  }

  const body = new URLSearchParams({
    refresh_token: tokens.refreshToken,
    grant_type: 'refresh_token',
    client_id: clientId.trim(),
  });

  const res = await fetch(X_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(`Token refresh failed (${res.status}). Please reconnect.`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  const next: OAuthTokens = {
    ...tokens,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? tokens.refreshToken,
    expiresAt: Date.now() + (data.expires_in ?? 7200) * 1000,
    scope: data.scope ?? tokens.scope,
  };

  await saveTokens(next);
  return next;
}

export async function getValidAccessToken(clientId: string): Promise<OAuthTokens> {
  const tokens = await getStoredTokens();
  if (!tokens) {
    throw new Error('X account is not connected.');
  }
  // Refresh 2 minutes before expiry
  if (Date.now() > tokens.expiresAt - 120_000) {
    return refreshAccessToken(clientId, tokens);
  }
  return tokens;
}

export async function disconnectXOAuth(clientId?: string): Promise<void> {
  const tokens = await getStoredTokens();
  if (tokens && clientId?.trim()) {
    try {
      const body = new URLSearchParams({
        token: tokens.accessToken,
        client_id: clientId.trim(),
        token_type_hint: 'access_token',
      });
      await fetch(X_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    } catch {
      // Best-effort remote revoke; always clear local tokens
    }
  }
  await clearTokens();
}
