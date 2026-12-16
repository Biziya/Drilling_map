import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import UserAccount from '../../src/components/UserAccount/UserAccount';
import { AccountContext, useAccount } from '../../src/components/UserAccount/account';

function Header() {
  return <AccountContext value={useAccount()}><UserAccount /></AccountContext>;
}

const user = { username: 'bsarangerel', domain: 'BDOM', account: 'BDOM\\bsarangerel', lastVerified: '2026-11-05T13:54:10Z' };
const response = value => Response.json({
  isAuthenticated: true, hasAccess: true, roles: ['Viewer'], permissions: ['data.read'],
  user: { ...value, windowsIdentity: value.account, id: 1, isActive: true },
  authenticatedAt: user.lastVerified,
});
const button = () => screen.getByRole('button', { name: 'User account' });
// These cases drive the restricted sign-in card; an open build only shows /api/me.
beforeEach(() => { vi.stubEnv('VITE_ACCESS_MODE', 'restricted'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('loads once, displays local details, toggles and restores focus', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response(user)));
  render(<StrictMode><Header /></StrictMode>);
  expect(button().getAttribute('aria-busy')).toBe('true');
  await screen.findByText('BS');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/api\/auth\/me$/), expect.objectContaining({ credentials: 'include' }));
  fireEvent.click(button());
  expect(document.activeElement).toBe(screen.getByRole('dialog'));
  expect(screen.getByTitle(user.account).textContent).toBe(user.account);
  expect(screen.getByText('BDOM')).toBeTruthy();
  expect(screen.getByText('Access level').nextElementSibling.textContent).toBe('Viewer');
  expect(screen.getByText('11/5/2026, 9:54:10 PM')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(document.activeElement).toBe(button());
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(button());
  fireEvent.click(document.body);
  expect(button().getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(button());
  fireEvent.click(button());
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('allows retry after an anonymous response and prefers display initials', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(response({ ...user, displayName: 'Jane A Smith', lastVerified: null })));
  render(<Header />);
  await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
  fireEvent.click(button());
  expect(screen.getByText('Unable to load user information')).toBeTruthy();
  expect(screen.queryByText('Viewer')).toBeNull();
  fireEvent.click(screen.getByText('Retry'));
  await screen.findAllByText('Jane A Smith');
  expect(button().textContent).toBe('JS');
  expect(fetch).toHaveBeenCalledTimes(2);
});
