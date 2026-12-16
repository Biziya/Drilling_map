import type { WebsiteAccess } from '../../services/websiteAccess';
import { APP_CONFIG } from '../../config/app';

interface Props {
  // null while the first access check runs.
  access: WebsiteAccess | null;
  onRetry: () => void;
}

/*
 * Shown instead of the whole app when the signed-in Windows user may not use
 * it (not in an allowed AD group), or cannot be verified yet.
 */
function AccessDenied({ access, onRetry }: Props) {
  const checking = access === null;
  const denied = access?.status === 'denied';

  const title = checking
    ? 'Checking your Windows account…'
    : denied
      ? 'Access denied'
      : "Can't verify your Windows account";

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-4 text-ink">
      <section
        aria-live="polite"
        className="w-full max-w-md rounded-xl border border-line bg-paper p-6 shadow-sm"
      >
        <p className="m-0 mb-2 text-sm font-semibold text-muted">{APP_CONFIG.title}</p>
        <h1 className={`m-0 mb-3 text-xl font-bold ${denied ? 'text-error' : 'text-brand'}`}>
          {title}
        </h1>

        {denied && (
          <>
            <p className="m-0 mb-2">
              <strong>{access.userName}</strong> isn't in the group that can use this website.
            </p>
            <p className="m-0 mb-4 text-muted">
              Ask IT to add you, then sign out of Windows and back in.
            </p>
          </>
        )}

        {!checking && !denied && (
          <p className="m-0 mb-4 text-muted">
            Check that you're on the company network and signed in to Windows with your BDOM account.
          </p>
        )}

        {!checking && (
          <button
            type="button"
            onClick={onRetry}
            className="cursor-pointer rounded-lg bg-brand px-4 py-2 font-semibold text-on-primary hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Check again
          </button>
        )}
      </section>
    </main>
  );
}

export default AccessDenied;
