export type Status = 'initializing' | 'authenticating' | 'authenticated' | 'offline' |
  'unauthenticated' | 'accessDenied' | 'error' | 'expired';

export interface Session {
  id: number;
  openAccess?: boolean;
  guest?: boolean;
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

// Non-React request and storage code uses the current provider's scope.
// Only a managed profile with an approved grant may persist datasets.
export interface Scope { openAccess?: boolean; id: number; offline: boolean; persist: boolean }
let scope: Scope | undefined;
export function currentScope() { return scope; }
let clearDashboard: (() => void) | undefined;
export function onSessionReset(clear: () => void) { clearDashboard = clear; }
export function changeScope(value?: Scope) {
  clearDashboard?.();
  scope = value;
}

export function scopedKey(key: string) {
  return scope ? 'user:' + scope.id + ':' + key : key;
}

export function rejected(status: number, started: Scope | undefined) {
  if (started && scope === started && [401, 403, 409].includes(status)) {
    window.dispatchEvent(new CustomEvent('access-rejected', { detail: status }));
  }
}
