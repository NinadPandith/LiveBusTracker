'use client';
import { createContext, useContext } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Organisation } from '@bus/shared';

export interface AdminContextValue {
  user: User;
  org: Organisation;
  orgs: Organisation[];
  switchOrg: (id: string) => void;
  reloadOrgs: () => Promise<void>;
}

export const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside the admin panel');
  return ctx;
}
