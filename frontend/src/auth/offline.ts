import { identityRecord } from '../services/cache/drillholeCache';
import type { Session } from './session';

export interface Grant { payload: string; signature: string }
const PIN = 'drilling-map:approved';
const publicKey = () => String(import.meta.env.VITE_OFFLINE_PUBLIC_KEY ?? '');
const bytes = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));

export async function verify(grant: Grant, key = publicKey(), now = Date.now()): Promise<Session | 'expired' | null> {
  try {
    if (!key || !grant?.payload || !grant.signature) return null;
    const verifier = await crypto.subtle.importKey('spki', bytes(key),
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const body = bytes(grant.payload);
    if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifier, bytes(grant.signature), body)) return null;
    const data = JSON.parse(new TextDecoder().decode(body)) as {
      audience: string; id: number; username: string; domain: string;
      authenticatedAt: string; offlineValidUntil: string; permissions: string[];
    };
    const expires = Date.parse(data.offlineValidUntil);
    const issued = Date.parse(data.authenticatedAt);
    if (data.audience !== 'drilling-map/v1' || !Number.isSafeInteger(data.id) || data.id <= 0 ||
        !data.username?.trim() || !data.domain?.trim() || data.permissions?.length !== 1 ||
        data.permissions[0] !== 'data.read' || !Number.isFinite(issued) || !Number.isFinite(expires) ||
        issued > now + 60000 || expires <= issued || expires - issued > 168 * 3600000) return null;
    if (expires <= now) return 'expired';
    return {
      id: data.id, username: data.username, domain: data.domain,
      account: data.domain + '\\' + data.username, lastVerified: data.authenticatedAt,
      roles: [], permissions: ['data.read'], expires,
    };
  } catch { return null; }
}

export function invalidate() {
  try { localStorage.removeItem(PIN); } catch { /* Storage unavailable. */ }
  void identityRecord(null).catch(() => undefined);
}

export async function remember(user: Session, grant?: Grant) {
  if (!grant || !publicKey()) { invalidate(); return false; }
  try {
    const checked = await verify(grant);
    if (!checked || checked === 'expired' || checked.id !== user.id ||
        checked.account.toLowerCase() !== user.account.toLowerCase()) { invalidate(); return false; }
    localStorage.removeItem(PIN);
    if (!await identityRecord(grant)) return false;
    localStorage.setItem(PIN, grant.signature);
    return true;
  } catch { invalidate(); return false; }
}

export async function restore() {
  try {
    const pinned = localStorage.getItem(PIN);
    if (!pinned) return null;
    const grant = await identityRecord() as Grant | null;
    if (!grant || pinned !== grant.signature) return null;
    return await verify(grant);
  } catch { return null; }
}
