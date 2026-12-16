export type Status = 'open' | 'initializing' | 'authenticating' | 'authenticated' | 'offline' |
  'unauthenticated' | 'accessDenied' | 'error' | 'expired';

export interface Session {
  id: number;
  username: string;
  account: string;
  domain: string;
  displayName?: string | null;
  department?: string | null;
  fullName?: string | null;
  email?: string | null;
  jobTitle?: string | null;
  employeeId?: string | null;
  lastVerified: string;
  roles: string[];
  permissions: string[];
  expires?: number;
  interval?: number;
}

/**
 * Sign-in gating runs only in a build made for a restricted rollout
 * (VITE_ACCESS_MODE=restricted, with the API's Authentication:Mode=Restricted).
 * Any other build is open: no sign-in screen, no per-user storage, and data
 * requests carry no credentials, exactly as before access control existed.
 */
export function isRestricted() { return import.meta.env.VITE_ACCESS_MODE === 'restricted'; }

// Non-React request and storage code uses the current provider's scope.
// Restricted: only a managed profile with an approved grant may persist datasets.
// Open: one shared saved copy of the maps, as before.
export interface Scope { openAccess?: boolean; id: number; offline: boolean; persist: boolean }
export const OPEN_SCOPE: Scope = { openAccess: true, id: 0, offline: false, persist: true };
let scope: Scope | undefined;
export function currentScope() { return scope ?? (isRestricted() ? undefined : OPEN_SCOPE); }
export function changeScope(value?: Scope) {
  scope = value;
}

export function scopedKey(key: string) {
  const current = currentScope();
  return current && !current.openAccess ? 'user:' + current.id + ':' + key : key;
}

export function rejected(status: number, started: Scope | undefined) {
  if (started && currentScope() === started && [401, 403, 409].includes(status)) {
    window.dispatchEvent(new CustomEvent('access-rejected', { detail: status }));
  }
}
