'use client';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { t, type Organisation } from '@bus/shared';
import { getSupabase, supabaseConfigured } from '@/lib/supabase';
import { keys, readLocal, writeLocal } from '@/lib/storage';
import { LoadingScreen } from '@/components/ui/Skeleton';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { AdminContext } from './AdminContext';
import { Onboarding } from './Onboarding';

const nav = [
  { href: '/admin', label: t('admin.nav.fleet') },
  { href: '/admin/routes', label: t('admin.nav.routes') },
  { href: '/admin/fleet', label: t('admin.nav.fleetSetup') },
  { href: '/admin/settings', label: t('admin.nav.settings') },
];

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'onboarding'; user: User }
  | { kind: 'ready'; user: User; orgs: Organisation[] };

export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [orgId, setOrgId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) {
      router.replace('/admin/login');
      return;
    }
    const { data: rows, error } = await supabase
      .from('org_members')
      .select('organisations(id, name, slug, type, timezone, is_public)')
      .eq('user_id', user.id);
    if (error) return setState({ kind: 'error' });
    const orgs = (rows ?? [])
      .map((r) => r.organisations as unknown as Organisation | null)
      .filter((o): o is Organisation => o !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (orgs.length === 0) return setState({ kind: 'onboarding', user });
    const remembered = readLocal<string | null>(keys.adminOrg, null);
    setOrgId((current) => current ?? (orgs.some((o) => o.id === remembered) ? remembered : orgs[0]!.id));
    setState({ kind: 'ready', user, orgs });
  }, [router]);

  useEffect(() => {
    if (!supabaseConfigured) return;
    void load();
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') router.replace('/admin/login');
    });
    return () => data.subscription.unsubscribe();
  }, [load, router]);

  const value = useMemo(() => {
    if (state.kind !== 'ready') return null;
    const org = state.orgs.find((o) => o.id === orgId) ?? state.orgs[0]!;
    return {
      user: state.user,
      org,
      orgs: state.orgs,
      switchOrg: (id: string) => {
        setOrgId(id);
        writeLocal(keys.adminOrg, id);
      },
      reloadOrgs: load,
    };
  }, [state, orgId, load]);

  if (!supabaseConfigured) {
    return <main className="p-6"><Banner tone="error">Supabase is not configured. See apps/web/.env.example.</Banner></main>;
  }
  if (state.kind === 'loading') return <LoadingScreen label={t('common.loading')} />;
  if (state.kind === 'error') {
    return (
      <main className="p-6">
        <Banner tone="error" action={<Button variant="secondary" onClick={() => void load()}>{t('common.retry')}</Button>}>
          {t('admin.msg.saveFailed')}
        </Banner>
      </main>
    );
  }
  if (state.kind === 'onboarding') return <Onboarding onCreated={load} />;
  if (!value) return null;

  return (
    <AdminContext.Provider value={value}>
      <div className="flex min-h-dvh flex-col">
        <header className="border-b border-border bg-surface">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            {value.orgs.length > 1 ? (
              <select
                aria-label={t('admin.onboard.name')}
                className="rounded-lg border border-border bg-surface px-2 py-1 font-semibold"
                value={value.org.id}
                onChange={(e) => value.switchOrg(e.target.value)}
              >
                {value.orgs.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            ) : (
              <span className="font-semibold">{value.org.name}</span>
            )}
            <nav aria-label="Admin" className="flex flex-1 flex-wrap gap-1">
              {nav.map((item) => {
                const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`rounded-lg px-3 py-2 text-sm font-medium ${active ? 'bg-surface-2 text-text' : 'text-muted hover:text-text'}`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <Button variant="ghost" onClick={() => void getSupabase().auth.signOut()}>
              {t('common.signOut')}
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4">{children}</main>
      </div>
    </AdminContext.Provider>
  );
}
