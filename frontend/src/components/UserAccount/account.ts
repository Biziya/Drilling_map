import { createContext, useEffect, useState } from 'react';
import { apiUrl } from '../../services/api/http';
import { OPEN_SCOPE, changeScope, currentScope, isRestricted } from '../../auth/session';
import type { Session, Status } from '../../auth/session';
import { invalidate, remember, restore } from '../../auth/offline';
import type { Grant } from '../../auth/offline';
import { authorize } from '../../auth/actions';
import { clearMapData } from '../../state/mapDataStore';
import { clearAllMapViews } from '../../state/mapViewStore';
import { clearToasts } from '../Toast/toastStore';

interface Account {
  username: string;
  account: string;
  domain: string | null;
  displayName?: string | null;
  lastVerified: string | null;
}

async function loadAccount(): Promise<Account> {
  const response = await fetch(apiUrl('/api/me'), {
    credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Account unavailable');
  const data = await response.json() as Account;
  if (!data.username?.trim() || !data.account?.trim() ||
      (data.domain != null && typeof data.domain !== 'string') ||
      (data.displayName != null && typeof data.displayName !== 'string') ||
      (data.lastVerified != null && typeof data.lastVerified !== 'string')) {
    throw new Error('Invalid account');
  }
  return data;
}

interface IdentityResponse {
  openAccess?: boolean;
  isAuthenticated: boolean;
  hasAccess: boolean;
  user: Session & { windowsIdentity: string; isActive: boolean };
  roles: string[];
  permissions: string[];
  authenticatedAt: string;
  revalidationIntervalMinutes: number;
  offlineAccessAllowed: boolean;
  offlineGrant?: Grant;
}

type State = { user: Session | null | undefined; status: Status };
type AccountState = State & { profile?: Account | null | undefined; retry: () => void };
export const AccountContext = createContext<AccountState | null>(null);

function parse(data: IdentityResponse): Session {
  const { user, roles, permissions, authenticatedAt } = data;
  if (data.isAuthenticated !== true || data.hasAccess !== true || user?.isActive !== true ||
      !Number.isSafeInteger(user.id) || user.id < 1 || !user.username?.trim() ||
      !user.windowsIdentity?.trim() || !user.domain?.trim() ||
      !Array.isArray(roles) || !Array.isArray(permissions) || !permissions.includes('data.read') ||
      ![...roles, ...permissions].every(value => typeof value === 'string') ||
      ![user.displayName, user.department].every(v => v == null || typeof v === 'string') ||
      !Number.isFinite(Date.parse(authenticatedAt))) throw new Error('Invalid access response');
  return {
    ...user, account: user.windowsIdentity, lastVerified: authenticatedAt, roles, permissions,
    interval: Math.min(60, Math.max(1, Number(data.revalidationIntervalMinutes) || 15)) * 60000,
  };
}

export function useAccount(): AccountState {
  // An open build starts open and never waits for an identity check: the maps
  // render at once and keep their saved copy when the API is unreachable.
  const [state, setState] = useState<State>(() => ({ status: isRestricted() ? 'initializing' : 'open', user: undefined }));
  const [profile, setProfile] = useState<Account | null>();
  const [lookup, setLookup] = useState(0);
  const open = state.status === 'open';

  // The Windows challenge belongs to the account card. It must never block a map.
  useEffect(() => {
    if (!open) return;
    let active = true;
    void loadAccount().then(
      value => { if (active) setProfile(value); },
      () => { if (active) setProfile(null); },
    );
    return () => { active = false; };
  }, [open, lookup]);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isRestricted()) return undefined;
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('drilling-map-access');
    let disposed = false;
    let busy = false;
    let generation = 0;
    let timer: number;
    let expiry: number;
    let previous: State | undefined;
    let pending: { id: number; expired: boolean } | undefined;

    function publish(status: Status, user: Session | null = null, persist = false) {
      const offline = status === 'offline';
      const old = currentScope();
      const unrestricted = status === 'open';
      const reset = unrestricted ? !old?.openAccess :
        !user || old?.id !== user.id || old.offline !== offline || old.persist !== persist ||
        previous?.user?.permissions.join() !== user.permissions.join();
      if (reset) {
        changeScope(unrestricted ? OPEN_SCOPE
          : user ? { id: user.id, offline, persist } : undefined);
        clearMapData();
        clearAllMapViews();
        clearToasts();
      }
      if (offline && user) pending = { id: user.id, expired: false };
      if (status === 'expired' && pending) pending.expired = true;
      if (status === 'authenticated' && pending) {
        if (pending.id === user?.id) {
          void authorize('offline-started');
          void authorize(pending.expired ? 'offline-expired' : 'offline-restored');
        }
        pending = undefined;
      }
      previous = { status, user };
      setState(previous);
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      timer = window.setTimeout(check, unrestricted ? 900000 : user?.interval ?? 30000);
      if (user?.expires) expiry = window.setTimeout(() => publish('expired'), Math.max(0, user.expires - Date.now()));
    }

    function deny(code: number) {
      if (code === 401 || code === 403) channel?.postMessage(code);
      generation++;
      invalidate();
      publish(code === 401 ? 'unauthenticated' : code === 403 ? 'accessDenied' : 'error');
    }

    async function check() {
      if (disposed || busy) return;
      busy = true;
      const token = generation;
      const valid = () => !disposed && token === generation;
      if (!previous) setState({ status: 'authenticating', user: undefined });
      try {
        let response: Response;
        try {
          response = await fetch(apiUrl('/api/auth/me'), {
            credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(15000),
          });
        } catch (error) {
          if (!valid()) return;
          if (!(error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError'))) throw error;
          // A reachable server (including 401/403/503) must never be bypassed by a cached grant.
          const probe = await fetch(apiUrl('/api/health'), {
            credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(4000),
          }).catch(() => null);
          if (!valid()) return;
          if (probe) { deny(probe.status); return; }
          const cached = await restore();
          if (!valid()) return;
          if (cached === 'expired') publish('expired');
          else if (cached && (!previous?.user || previous.user.id === cached.id)) publish('offline', cached, true);
          else publish('error');
          return;
        }
        if (!valid()) return;
        if (!response.ok) { deny(response.status); return; }
        const data = await response.json() as IdentityResponse;
        if (!valid()) return;
        if (data.openAccess === true && data.hasAccess === true) {
          invalidate();
          publish('open');
          return;
        }
        const user = parse(data);
        const changed = previous?.user && previous.user.id !== user.id;
        if (changed) {
          pending = undefined;
          channel?.postMessage(409);
          invalidate();
          publish('authenticating');
        }
        const persist = await remember(user, data.offlineAccessAllowed ? data.offlineGrant : undefined);
        if (valid()) {
          publish('authenticated', user, persist);
          if (changed) void authorize('account-changed');
          if (persist && import.meta.env.PROD && 'serviceWorker' in navigator) {
            void navigator.serviceWorker.register('/offline-map.js').catch(() => undefined);
          }
        } else if (!disposed) invalidate();
      } catch {
        if (valid()) deny(500);
      } finally { busy = false; }
    }

    if (channel) channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (data !== 401 && data !== 403 && data !== 409) return;
      generation++;
      publish(data === 403 ? 'accessDenied' : data === 401 ? 'unauthenticated' : 'authenticating');
      if (data === 409) void check();
    };

    function reject(event: Event) {
      const code = (event as CustomEvent<number>).detail;
      deny(code);
      if (code === 409) void check();
    }
    function health(event: Event) {
      const online = (event as CustomEvent<string>).detail === 'online';
      if ((online && previous?.status === 'offline') || (!online && previous?.status === 'authenticated')) void check();
    }
    function reconnect() { void check(); }
    function wake() {
      if (previous?.user?.expires && previous.user.expires <= Date.now()) publish('expired');
      if (!document.hidden) void check();
    }
    // A discarded StrictMode mount must not initiate a second Windows handshake.
    queueMicrotask(() => void check());
    window.addEventListener('backend-health', health);
    window.addEventListener('access-rejected', reject);
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', reconnect);
    document.addEventListener('visibilitychange', wake);
    return () => {
      disposed = true;
      channel?.close();
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      window.removeEventListener('backend-health', health);
      window.removeEventListener('access-rejected', reject);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', reconnect);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [attempt]);

  if (open) return {
    ...state, profile,
    retry: () => { setProfile(undefined); setLookup(value => value + 1); },
  };
  return { ...state, retry: () => setAttempt(value => value + 1) };
}
