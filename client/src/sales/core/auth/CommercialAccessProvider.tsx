import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useSalesAuth } from './SalesAuthProvider';
import { salesRequest } from '../api/salesApi';

export type CommercialRole = 'leadership' | 'demand_generation' | 'bdr' | 'ae' | 'am';
export interface CommercialAccess {
  roles: CommercialRole[];
  can_manage_accounts: boolean;
  can_manage_leads: boolean;
  can_manage_roles: boolean;
  can_work_prospects: boolean;
  can_view_prospect_team: boolean;
  can_configure_prospecting: boolean;
  can_view_targets: boolean;
  can_manage_handoffs: boolean;
}
interface CommercialContext {
  access: CommercialAccess | null;
  loading: boolean;
  error: string;
  reload: () => void;
}
const Context = createContext<CommercialContext | undefined>(undefined);

export function CommercialAccessProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useSalesAuth();
  const userId = profile?.id || '';
  const platformRole = profile?.role || '';
  const [result, setResult] = useState<{
    userId: string;
    platformRole: string;
    access: CommercialAccess | null;
    error: string;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => {
    setResult(null);
    setRevision(v => v + 1);
  }, []);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    let live = true;
    salesRequest<CommercialAccess>('/commercial/access', { signal: controller.signal })
      .then(access => {
        if (live) setResult({ userId, platformRole, access, error: '' });
      })
      .catch(e => {
        if (live) setResult({ userId, platformRole, access: null,
          error: e instanceof Error ? e.message : 'Unable to verify commercial access.' });
      });
    return () => { live = false; controller.abort(); };
  }, [userId, platformRole, revision]);

  // Never carry the previous user's permissions across a session change.
  const current = result && result.userId === userId && result.platformRole === platformRole ? result : null;
  return <Context.Provider value={{
    access: current?.access || null,
    loading: !!userId && !current,
    error: current?.error || '',
    reload,
  }}>{children}</Context.Provider>;
}

export function useCommercialAccess() {
  const value = useContext(Context);
  if (!value) throw new Error('CommercialAccessProvider is required.');
  return value;
}
