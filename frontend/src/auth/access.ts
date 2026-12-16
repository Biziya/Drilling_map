import { useContext } from 'react';
import { AccountContext } from '../components/UserAccount/account';

export function useAuth() {
  const state = useContext(AccountContext);
  const open = state?.status === 'open';
  const user = open ? state.profile : state?.user;
  return {
    user, status: state?.status, refreshIdentity: state?.retry,
    isAuthenticated: open ? !!user : state?.status === 'authenticated', isOffline: state?.status === 'offline',
    hasAccess: open || !!user,
    hasPermission: (permission: string) => open
      ? ['data.read', 'data.export', 'data.upload'].includes(permission)
      : !!state?.user?.permissions.includes(permission),
    hasRole: (role: string) => !!state?.user?.roles.includes(role),
  };
}
