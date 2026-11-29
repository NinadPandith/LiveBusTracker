'use client';
import { t } from '@bus/shared';
import type { NetworkState } from '@/hooks/useOrgNetwork';
import { LoadingScreen } from '@/components/ui/Skeleton';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { supabaseConfigured } from '@/lib/supabase';

/** Loading, wrong link and load-failed screens shared by rider pages. */
export function RiderStates({ net }: { net: NetworkState }) {
  if (!supabaseConfigured) {
    return <main className="p-6"><Banner tone="error">Supabase is not configured. See apps/web/.env.example.</Banner></main>;
  }
  if (net.state === 'loading') return <LoadingScreen label={t('common.loading')} />;
  if (net.state === 'not_found') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center p-6 text-center">
        <p className="text-lg">{t('rider.msg.notFound')}</p>
      </main>
    );
  }
  if (net.state === 'error') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center p-6">
        <Banner tone="error" action={<Button variant="secondary" onClick={net.retry}>{t('common.retry')}</Button>}>
          {t('rider.msg.loadFailed')}
        </Banner>
      </main>
    );
  }
  return null;
}
