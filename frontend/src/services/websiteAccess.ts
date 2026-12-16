import { loadAccount } from '../components/UserAccount/account';
import { readStored, writeStored } from '../utils/storage';

/*
 * Whether the signed-in Windows user may use the website: only members of at
 * least one of the backend's Auth:AllowedGroups AD groups.
 *
 * The backend decides and enforces it (every API call from a non-member is
 * 403); this only chooses what the website shows. The answer comes from
 * GET /api/me (`isAuthorized`; a backend without the field has no group
 * check, so a missing field means allowed).
 *
 * The maps work offline from their saved copy, so the last answer the backend
 * gave is kept in localStorage and used while the backend cannot be reached.
 * Someone who has never been verified on this browser is "unverified" until
 * the backend answers.
 */
type WebsiteAccessStatus = 'allowed' | 'denied' | 'unverified';

export interface WebsiteAccess {
  status: WebsiteAccessStatus;
  /** The Windows account, e.g. BDOM\jsmith. */
  userName: string | null;
  /** backend: answered just now; cache: last answer, backend unreachable. */
  source: 'backend' | 'cache' | 'none';
}

interface CachedWebsiteAccess {
  userName: string;
  isAuthorized: boolean;
  lastUpdated: string;
}

const ACCESS_KEY = 'website-access';

function readCachedAccess(): CachedWebsiteAccess | null {
  const value = readStored(ACCESS_KEY) as Partial<CachedWebsiteAccess> | null;
  if (typeof value !== 'object' || value === null || typeof value.userName !== 'string' ||
      !value.userName.trim() || typeof value.isAuthorized !== 'boolean' ||
      typeof value.lastUpdated !== 'string') {
    return null;
  }
  return { userName: value.userName, isAuthorized: value.isAuthorized, lastUpdated: value.lastUpdated };
}

export async function checkWebsiteAccess(): Promise<WebsiteAccess> {
  const account = await loadAccount().catch(() => null);

  if (account) {
    const isAuthorized = account.isAuthorized !== false;
    writeStored(ACCESS_KEY, {
      userName: account.account,
      isAuthorized,
      lastUpdated: new Date().toISOString(),
    } satisfies CachedWebsiteAccess);

    return { status: isAuthorized ? 'allowed' : 'denied', userName: account.account, source: 'backend' };
  }

  const cached = readCachedAccess();
  if (cached) {
    return { status: cached.isAuthorized ? 'allowed' : 'denied', userName: cached.userName, source: 'cache' };
  }

  return { status: 'unverified', userName: null, source: 'none' };
}
