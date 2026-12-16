import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import UserAccount from '../../src/components/UserAccount/UserAccount';
import { AccountContext, useAccount } from '../../src/components/UserAccount/account';

function Header() {
  return <AccountContext value={useAccount()}><UserAccount /></AccountContext>;
}

const user = { username: 'bsarangerel', domain: 'BDOM', account: 'BDOM\\bsarangerel', lastVerified: '2026-11-05T13:54:10Z', isVerified: true, isAuthorized: true };
const button = () => screen.getByRole('button', { name: 'User account' });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('loads once, displays local details, toggles and restores focus', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(user)));
  render(<StrictMode><Header /></StrictMode>);
  expect(button().getAttribute('aria-busy')).toBe('true');
  await screen.findByText('BS');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/api\/me$/), expect.objectContaining({ credentials: 'include' }));
  fireEvent.click(button());
  expect(document.activeElement).toBe(screen.getByRole('dialog'));
  expect(screen.getByTitle(user.account).textContent).toBe(user.account);
  expect(screen.getByText('BDOM')).toBeTruthy();
  expect(screen.getByText('Access level').nextElementSibling.textContent).toBe('Developer');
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
    .mockResolvedValueOnce(Response.json({ ...user, displayName: 'Jane A Smith', lastVerified: null })));
  render(<Header />);
  await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
  fireEvent.click(button());
  expect(screen.getByText('Unable to load user information')).toBeTruthy();
  expect(screen.queryByText('Developer')).toBeNull();
  fireEvent.click(screen.getByText('Retry'));
  await screen.findByText('Unavailable');
  expect(button().textContent).toBe('JS');
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('rejects an answer whose isVerified is not a boolean', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...user, isVerified: 'yes' })));
  render(<Header />);
  await waitFor(() => expect(button().getAttribute('aria-busy')).toBe('false'));
  fireEvent.click(button());
  expect(screen.getByText('Unable to load user information')).toBeTruthy();
});
