import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AccountContext } from './account';
import './UserAccount.css';

function initials(username: string, displayName?: string | null) {
  const [first, ...rest] = displayName?.trim().split(/\s+/) ?? [];
  const last = rest.at(-1);
  if (first && last) {
    return (first.charAt(0) + last.charAt(0)).toUpperCase();
  }
  return username.slice(0, 2).toUpperCase();
}

function verifiedTime(value: string | null) {
  if (!value || Number.isNaN(Date.parse(value))) return 'Unavailable';
  return new Date(value).toLocaleString('en-US', {
    timeZone: 'Asia/Ulaanbaatar', hour12: true,
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit',
  });
}

export default function UserAccount() {
  const account = useContext(AccountContext);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const trigger = button.current;
    const panel = card.current;
    if (!open || !trigger || !panel) return;

    const position = () => {
      const rect = trigger.getBoundingClientRect();
      const right = Math.min(window.innerWidth - panel.offsetWidth - 8, window.innerWidth - rect.right);
      const top = Math.max(8, rect.bottom + 8);
      panel.style.right = Math.max(8, right) + 'px';
      panel.style.top = top + 'px';
      panel.style.maxHeight = 'calc(100dvh - ' + (top + 8) + 'px)';
    };
    const close = () => {
      setOpen(false);
      trigger.focus({ preventScroll: true });
    };
    const outside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(trigger) && !path.includes(panel)) close();
    };
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
    }

    position();
    panel.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
      document.removeEventListener('click', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  if (!account) return null;
  const { user, retry } = account;
  const loading = user === undefined;
  const letters = user && !user.guest && initials(user.username, user.displayName);

  return (
    <>
      {user && <span className="account-name" title={user.displayName || user.username}>{user.displayName || user.username}</span>}
      <button
        type="button" ref={button} aria-label="User account" aria-haspopup="dialog"
        title={user?.displayName || user?.username}
        aria-expanded={open} aria-busy={loading}
        className="account-avatar" data-loaded={!!user && !user.guest}
        onClick={() => setOpen(!open)}
      >
        {letters}
        {(user === null || user?.guest) && (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0" />
          </svg>
        )}
      </button>
      {open && createPortal(
        <div ref={card} tabIndex={-1} role="dialog" aria-label="User account" className="account-card">
          {user?.guest ? (
            <>
              <div className="account-card__heading">Guest</div>
              <dl><dt>Access level</dt><dd>Open access</dd></dl>
            </>
          ) : user ? (
            <>
              <div className="account-card__heading">
                <span className="account-avatar" aria-hidden="true">{letters}</span>
                <span title={user.displayName || user.username}>{user.displayName || user.username}</span>
              </div>
              <dl>
                <dt>Account</dt><dd title={user.account}>{user.account}</dd>
                <dt>Domain</dt><dd title={user.domain ?? undefined}>{user.domain || 'Unavailable'}</dd>
                {user.department && <><dt>Department</dt><dd title={user.department}>{user.department}</dd></>}
                <dt>Access level</dt><dd title={user.roles.join(', ')}>{user.openAccess ? 'Open access' : user.roles.join(', ') || 'Read only'}</dd>
                {user.openAccess && user.roles.length > 0 && <><dt>Groups</dt><dd>{user.roles.join(', ')}</dd></>}
                <dt>Status</dt><dd>{account.status === 'offline' ? 'Offline' : 'Online'}</dd>
                <dt>Last verified</dt><dd>{verifiedTime(user.lastVerified)}</dd>
              </dl>
            </>
          ) : (
            <div role="status">
              {loading ? 'Loading…' : 'Unable to load user information'}
              {!loading && <button type="button" onClick={() => {
                card.current?.focus();
                retry();
              }}>Retry</button>}
            </div>
          )}
        </div>, document.body,
      )}
    </>
  );
}
