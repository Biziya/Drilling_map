import { createContext, useEffect, useRef, useState } from 'react';
import { apiUrl } from '../../services/api/http';

interface Account {
  username: string;
  account: string;
  domain: string | null;
  displayName?: string | null;
  /** UTC time the API verified this sign-in and checked the groups. */
  lastVerified: string | null;
  /** The API proved the Windows sign-in. */
  isVerified?: boolean;
  /** In one of the API's Auth:AllowedGroups. Missing means the API has no group check. */
  isAuthorized?: boolean;
}

let pending: Promise<Account> | null = null;

/**
 * The signed-in Windows account, proven by the API (GET /api/me). The access
 * gate and the account card ask at the same moment: they share one request.
 */
export function loadAccount(): Promise<Account> {
  pending ??= requestAccount().finally(() => { pending = null; });
  return pending;
}

async function requestAccount(): Promise<Account> {
  const response = await fetch(apiUrl('/api/me'), {
    credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Account unavailable');
  const data = await response.json() as Account;
  if (!data.username?.trim() || !data.account?.trim() ||
      (data.domain != null && typeof data.domain !== 'string') ||
      (data.displayName != null && typeof data.displayName !== 'string') ||
      (data.lastVerified != null && typeof data.lastVerified !== 'string') ||
      (data.isVerified != null && typeof data.isVerified !== 'boolean') ||
      (data.isAuthorized != null && typeof data.isAuthorized !== 'boolean')) {
    throw new Error('Invalid account');
  }
  return data;
}

type AccountState = { user: Account | null | undefined; retry: () => void };
export const AccountContext = createContext<AccountState | null>(null);

export function useAccount(): AccountState {
  const [user, setUser] = useState<Account | null>();
  const started = useRef(false);

  function retry() {
    setUser(undefined);
    void loadAccount().then(setUser, () => setUser(null));
  }

  useEffect(() => {
    // StrictMode replays the mount effect. Only explicit retries should fetch again.
    if (started.current) return;
    started.current = true;
    retry();
  }, []);

  return { user, retry };
}
