import { useContext } from 'react';
import { AccountContext } from '../components/UserAccount/account';

export function useAuth() {
  const state = useContext(AccountContext);
  const user = state?.user;
  return {
    user, status: state?.status, refreshIdentity: state?.retry,
    isAuthenticated: state?.status === 'authenticated' && !user?.guest, isOffline: state?.status === 'offline',
    hasAccess: !!user, hasPermission: (permission: string) => !!user?.permissions.includes(permission),
    hasRole: (role: string) => !!user?.roles.includes(role),
  };
}
