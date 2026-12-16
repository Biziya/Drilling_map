import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../src/App';
import { verify, restore, remember } from '../src/auth/offline';
import { changeScope, currentScope } from '../src/auth/session';
import { readCachedDataset, writeCachedDataset } from '../src/services/cache/drillholeCache';
import { clearMapData } from '../src/state/mapDataStore';

const user = { id: 7, username: 'jsmith', domain: 'TEST', windowsIdentity: 'TEST\\jsmith', isActive: true };
const now = Date.now();
const authenticatedAt = new Date(now).toISOString();
const identity = { user, authenticatedAt, isAuthenticated: true, hasAccess: true, permissions: ['data.read'], roles: ['Viewer'] };
const nav = () => screen.queryByRole('navigation');
let grant;

// Sign-in gating only exists in a restricted build; the last tests switch it off.
beforeEach(async () => {
  vi.stubEnv('VITE_ACCESS_MODE', 'restricted');
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = await crypto.subtle.exportKey('spki', keys.publicKey);
  vi.stubEnv('VITE_OFFLINE_PUBLIC_KEY', Buffer.from(publicKey).toString('base64'));
  const payload = Buffer.from(JSON.stringify({
    audience: 'drilling-map/v1', id: 7, username: 'jsmith', domain: 'TEST', authenticatedAt,
    offlineValidUntil: new Date(now + 3600000).toISOString(), permissions: ['data.read'],
  }));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, payload);
  grant = { payload: payload.toString('base64'), signature: Buffer.from(signature).toString('base64') };
});

afterEach(() => {
  cleanup();
  changeScope();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([401, 403, 500, 503])('blocks pages and invalidates approval after HTTP %i', async status => {
  expect(await remember({ ...user, account: user.windowsIdentity }, grant)).toBe(true);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status })));
  render(<App />);
  expect(screen.getByText(/Verifying/)).toBeTruthy();
  expect(nav()).toBeNull();
  const alert = await screen.findByRole('alert');
  if (status === 403) expect(alert.textContent).toMatch(/Access denied/);
  expect(nav()).toBeNull();
  expect(await restore()).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('denies first offline launch and unavailable storage', async () => {
  vi.stubGlobal('indexedDB', undefined);
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError(); }));
  expect(await remember({ ...user, account: user.windowsIdentity }, grant)).toBe(false);
  render(<App />);
  await screen.findByRole('alert');
  expect(nav()).toBeNull();
});

it('rejects invalid, expired, altered and mismatched grants', async () => {
  expect(await verify(grant, undefined, now + 3600001)).toBe('expired');
  expect(await verify({ ...grant, payload: grant.payload.slice(4) })).toBeNull();
  expect(await verify({ ...grant, signature: 'bad' })).toBeNull();
  expect(await remember({ ...user, id: 42, account: user.windowsIdentity }, grant)).toBe(false);
});

it('isolates map responses by user', async () => {
  changeScope({ id: 7, persist: true });
  await writeCachedDataset('techno-map', [{ holeId: 'A', x: 1, y: 1 }]);
  expect(await readCachedDataset('techno-map')).toBeTruthy();
  changeScope({ id: 42, persist: true });
  expect(await readCachedDataset('techno-map')).toBeNull();
});

it('keeps one account across map switches and refresh, limits offline work and rechecks access', async () => {
  let online = true;
  let answer = () => Response.json({ ...identity, offlineGrant: grant, offlineAccessAllowed: true });
  vi.stubGlobal('fetch', vi.fn(async url => {
    if (!online) throw new TypeError();
    return url.endsWith('/auth/me') ? answer() : Response.json([]);
  }));
  render(<App />);
  await screen.findByRole('navigation');
  for (const name of ['Exploration Map', 'Techno Map']) {
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(screen.getByLabelText('Refresh map data').disabled).toBe(false));
    fireEvent.click(screen.getByLabelText('Refresh map data'));
    expect(screen.getByRole('button', { name: 'User account' }).textContent).toBe('JS');
    expect(screen.queryByLabelText('Screenshot map')).toBeNull();
    expect(screen.queryByLabelText('Upload hexagons from Excel')).toBeNull();
  }
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/auth/me'))).toHaveLength(1);
  online = false;
  fireEvent(window, new Event('offline'));
  await screen.findByText(/You are working offline/);
  expect(screen.queryByText('Drilling Details')).toBeNull();
  online = true;
  answer = () => Response.json({ ...identity, user: { ...user, id: 9, username: 'ann', windowsIdentity: 'TEST\\ann' } });
  fireEvent(window, new Event('online'));
  await waitFor(() => expect(currentScope()?.id).toBe(9));
  expect(await restore()).toBeNull();
  expect(screen.getByRole('button', { name: 'User account' }).textContent).toBe('AN');
  answer = () => new Response(null, { status: 403 });
  fireEvent(window, new Event('online'));
  await screen.findByText(/Access denied/);
  expect(nav()).toBeNull();
});

it('restores a managed offline session on reload, then blocks it after revocation', async () => {
  expect(await remember({ ...user, account: user.windowsIdentity }, grant)).toBe(true);
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError(); }));
  render(<App />);
  await screen.findByText(/You are working offline/);
  expect(screen.getByLabelText('Refresh map data').disabled).toBe(true);
  expect(screen.queryByLabelText('Screenshot map')).toBeNull();
  fetch.mockResolvedValue(new Response(null, { status: 403 }));
  fireEvent(window, new Event('online'));
  await screen.findByText(/Access denied/);
  expect(nav()).toBeNull();
  expect(await restore()).toBeNull();
});

it('does not enter offline mode if only the identity request failed', async () => {
  await remember({ ...user, account: user.windowsIdentity }, grant);
  vi.stubGlobal('fetch', vi.fn(async url => {
    if (url.endsWith('/health')) return new Response(null, { status: 200 });
    throw new TypeError();
  }));
  render(<App />);
  await screen.findByText(/Unable to verify/);
  expect(nav()).toBeNull();
});

it('locks an already mounted page on a rejected data request', async () => {
  vi.stubGlobal('fetch', vi.fn(async url => {
    if (url.endsWith('/auth/me')) return Response.json(identity);
    if (url.includes('exploration-map')) return new Response(null, { status: 401 });
    return Response.json([]);
  }));
  render(<App />);
  await screen.findByText(/Windows sign-in required/);
  expect(nav()).toBeNull();
});

it('keeps navigation open when Windows lookup fails and retries only the card', async () => {
  vi.stubEnv('VITE_ACCESS_MODE', '');
  let signedIn = false;
  vi.stubGlobal('fetch', vi.fn(async url => url.endsWith('/api/me')
    ? signedIn ? Response.json({ username: 'jsmith', account: user.windowsIdentity, domain: 'TEST', lastVerified: null })
      : new Response(null, { status: 401 })
    : Response.json([])));
  render(<App />);
  // An open build never waits for an identity check.
  expect(nav()).toBeTruthy();
  expect(screen.queryByText(/Verifying/)).toBeNull();
  expect(screen.getByText('Drilling Details')).toBeTruthy();
  expect(screen.getByText('Drilling by Rig')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Techno Map' }));
  expect(screen.getByLabelText('Upload hexagons from Excel')).toBeTruthy();
  expect(screen.getByLabelText('Screenshot map')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('User account'));
  await screen.findByText('Unable to load user information');
  expect(screen.queryByText('Guest')).toBeNull();
  signedIn = true;
  fireEvent.click(screen.getByText('Retry'));
  await screen.findByText(user.windowsIdentity);
  expect(screen.getByText('Developer')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'User account' }).textContent).toBe('JS');
  expect(screen.getByLabelText('Upload hexagons from Excel')).toBeTruthy();
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/auth/me'))).toHaveLength(0);
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/api\/me$/), expect.objectContaining({ credentials: 'include' }));
  // Data requests carry no credentials: the API answers them with its open CORS policy.
  const dataCalls = fetch.mock.calls.filter(([url]) => /exploration-map|techno-map/.test(url));
  expect(dataCalls.length).toBeGreaterThan(0);
  for (const [, init] of dataCalls) expect(init.credentials).not.toBe('include');
  expect(currentScope()).toMatchObject({ openAccess: true, persist: true });
});

it('keeps an open build usable from the saved copy when the API is unreachable', async () => {
  vi.stubEnv('VITE_ACCESS_MODE', '');
  // The map store is module-level: start from nothing, as a fresh page load does.
  clearMapData();
  // The shared saved copy, under the same key as before access control.
  await writeCachedDataset('exploration-map', [{ holeId: 'A', x: 418000, y: 4894000 }]);
  expect(await readCachedDataset('exploration-map')).toBeTruthy();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
  render(<App />);
  expect(nav()).toBeTruthy();
  await screen.findByText('1 drillholes');
  expect(screen.queryByText(/Unable to verify/)).toBeNull();
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/auth/me'))).toHaveLength(0);
});
