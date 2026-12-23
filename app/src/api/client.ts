import Constants from 'expo-constants';
import { Platform } from 'react-native';

function resolveBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, '');
  if (Platform.OS === 'web' && !__DEV__) return window.location.origin;
  if (Platform.OS === 'web') return `${window.location.protocol}//${window.location.hostname}:3000`;
  // In development a phone reaches the computer through the address Expo is served from.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:3000`;
}
export const BASE_URL = resolveBaseUrl();

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

let token: string | null = null;
let onSignedOut: () => void = () => undefined;
let clockOffsetMs = 0;
export const setToken = (t: string | null) => void (token = t);
export const getToken = () => token;
export const setSignedOutHandler = (fn: () => void) => void (onSignedOut = fn);
/** Phone clocks can be wrong; ages of positions are measured with the server clock. */
export const serverNow = () => Date.now() + clockOffsetMs;

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const usedToken = token;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15_000);
  let res: Response;
  let data: any;
  try {
    res = await fetch(`${BASE_URL}/api${path}`, {
      method,
      signal: abort.signal,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(usedToken ? { Authorization: `Bearer ${usedToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    data = await res.json();
  } catch {
    throw new ApiError(0, 'network', 'Pas de connexion. Vérifiez Internet sur votre appareil, puis réessayez.');
  } finally {
    clearTimeout(timer);
  }
  if (data?.serverTime) clockOffsetMs = new Date(data.serverTime).getTime() - Date.now();
  if (res.ok) return data as T;
  if (res.status === 401 && data?.error === 'signed_out' && usedToken && usedToken === token) onSignedOut();
  throw new ApiError(res.status, data?.error ?? 'server', data?.message ?? 'Un problème est survenu. Réessayez.');
}
export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Un problème est survenu. Réessayez.');
