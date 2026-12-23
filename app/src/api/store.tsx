import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { io } from 'socket.io-client';
import { clearSecret, readSecret, saveSecret } from '../lib/storage';
import { api, ApiError, BASE_URL, serverNow, setSignedOutHandler, setToken } from './client';
import { Alert, Child, Invitation, Member, Report, Session, User, Zone } from './types';

const DAY = 86_400_000;
const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      gcTime: 7 * DAY,
      networkMode: 'always',
      retry: (n, e) => n < 2 && (!(e instanceof ApiError) || e.status === 0 || e.status >= 500),
    },
    mutations: { networkMode: 'always' },
  },
});
/** A failed refresh must not erase the last known data: it is saved as it was when it last succeeded. */
const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'safekid-cache',
  serialize: (saved) => JSON.stringify({
    ...saved,
    clientState: {
      ...saved.clientState,
      queries: saved.clientState.queries.map((q) => ({ ...q, promise: undefined, state: { ...q.state, status: 'success', error: null, fetchStatus: 'idle' } })),
    },
  }),
});

interface SessionValue {
  status: 'loading' | 'out' | 'in';
  user: User | null;
  signIn: (token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (u: User) => void;
  live: boolean;
}
const SessionContext = createContext<SessionValue>(null as never);
export const useSession = () => useContext(SessionContext);

const deviceLabel = Platform.select({ ios: 'iPhone ou iPad', android: 'Téléphone Android', default: 'Ordinateur ou navigateur' });
export const withDevice = <T extends object>(body: T) => ({ ...body, deviceLabel });

function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionValue['status']>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const [live, setLive] = useState(false);

  const setUser = useCallback((u: User) => {
    setUserState(u);
    void saveSecret('safekid-user', JSON.stringify(u));
  }, []);
  const forget = useCallback(async () => {
    setToken(null);
    setStatus('out');
    setUserState(null);
    client.clear();
    await Promise.all([clearSecret('safekid-token'), clearSecret('safekid-user'), AsyncStorage.removeItem('safekid-cache')]);
  }, []);
  const signIn = useCallback(async (token: string, u: User) => {
    client.clear();
    setToken(token);
    await saveSecret('safekid-token', token);
    setUser(u);
    setStatus('in');
  }, [setUser]);
  const signOut = useCallback(async () => {
    await api('POST', '/me/logout').catch(() => undefined);
    await forget();
  }, [forget]);

  useEffect(() => {
    setSignedOutHandler(() => void forget());
    void (async () => {
      const [token, saved] = await Promise.all([readSecret('safekid-token'), readSecret('safekid-user')]);
      if (!token || !saved) return setStatus('out');
      setToken(token);
      setUserState(JSON.parse(saved));
      setStatus('in');
      api<{ user: User }>('GET', '/me').then((r) => setUser(r.user)).catch(() => undefined);
    })();
  }, [forget, setUser]);

  useEffect(() => {
    if (status !== 'in') return;
    let socket: ReturnType<typeof io> | null = null;
    let stopped = false;
    void readSecret('safekid-token').then((token) => {
      if (stopped) return;
      socket = io(BASE_URL, { auth: { token }, transports: ['websocket', 'polling'], tryAllTransports: true });
      const refresh = () => void client.invalidateQueries();
      socket.on('connect', () => {
        setLive(true);
        refresh();
      });
      socket.on('disconnect', () => setLive(false));
      socket.on('changed', (e: { reason: string }) => {
        void client.invalidateQueries({ queryKey: ['children'] });
        if (e.reason !== 'position') refresh();
      });
    });
    return () => {
      stopped = true;
      socket?.close();
      setLive(false);
    };
  }, [status]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signOut, setUser, live }), [status, user, signIn, signOut, setUser, live]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  return (
    <PersistQueryClientProvider client={client} persistOptions={{
      persister, maxAge: 7 * DAY, buster: '1',
      dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.data !== undefined && ['children', 'alerts', 'members', 'zones'].includes(String(q.queryKey[0])) },
    }}>
      <SessionProvider>{children}</SessionProvider>
    </PersistQueryClientProvider>
  );
}

const every = (live: boolean) => (live ? 120_000 : 20_000);
export function useChildren() {
  const { live } = useSession();
  return useQuery({ queryKey: ['children'], queryFn: async () => (await api<{ children: Child[] }>('GET', '/children')).children, refetchInterval: every(live) });
}
export function useChild(id: string): Child | undefined {
  return useChildren().data?.find((c) => c.id === id);
}
export function useAlerts() {
  const { live } = useSession();
  return useQuery({ queryKey: ['alerts'], queryFn: async () => (await api<{ alerts: Alert[] }>('GET', '/alerts')).alerts, refetchInterval: every(live) });
}
export const useOpenAlerts = () => {
  const { data } = useAlerts();
  return useMemo(() => (data ?? []).filter((a) => !a.resolvedAt), [data]);
};
export const useZones = (childId: string, enabled = true) =>
  useQuery({ enabled, queryKey: ['zones', childId], queryFn: async () => (await api<{ zones: Zone[] }>('GET', `/children/${childId}/zones`)).zones });
export const useMembers = (childId: string, enabled = true) =>
  useQuery({ enabled, queryKey: ['members', childId], queryFn: () => api<{ members: Member[]; invitations: Invitation[] }>('GET', `/children/${childId}/members`) });
export const useSessions = () =>
  useQuery({ queryKey: ['sessions'], queryFn: async () => (await api<{ sessions: Session[] }>('GET', '/me/sessions')).sessions });
export const useReport = (childId: string, from: string, to: string) =>
  useQuery({
    queryKey: ['report', childId, from, to],
    queryFn: async () =>
      (await api<{ report: Report }>('GET', `/children/${childId}/report?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)).report,
  });
export function useRefresh() {
  const q = useQueryClient();
  return useCallback(() => q.invalidateQueries(), [q]);
}

/** Re-renders regularly so ages like "il y a 3 min" stay true. */
export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = setInterval(() => setNow(serverNow()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
