import { createContext, useEffect, useRef, useState } from 'react';
import { apiUrl } from '../../services/api/http';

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
