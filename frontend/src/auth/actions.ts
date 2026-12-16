import { showToast } from '../components/Toast/toastStore';
import { apiUrl } from '../services/api/http';
import { currentScope, rejected } from './session';

export async function authorize(action: 'export-table' | 'export-map' | 'import-hexagons' | 'offline-restored' | 'offline-expired' | 'offline-started' | 'account-changed') {
  const scope = currentScope();
  if (!scope || scope.offline) return false;
  if (scope.openAccess) return action === 'export-table' || action === 'export-map' || action === 'import-hexagons';
  try {
    const response = await fetch(apiUrl('/api/auth/actions/' + action), {
      method: 'POST', credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { 'X-Drilling-Action': '1', 'X-Access-User': String(scope.id) },
    });
    rejected(response.status, scope);
    if (response.status === 204 && scope === currentScope()) return true;
  } catch { /* No authorization while disconnected. */ }
  if (scope === currentScope()) showToast('error', 'Unable to authorize this action.');
  return false;
}
