'use client';
import Link from 'next/link';
import { formatDistance, t } from '@bus/shared';
import { useAdmin } from '@/components/admin/AdminContext';
import { useAdminNetwork } from '@/components/admin/useAdminNetwork';
import { Card } from '@/components/ui/Card';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

export default function RoutesPage() {
  const { org } = useAdmin();
  const { network, error, reload } = useAdminNetwork(org.id);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('admin.routes.title')}</h1>
        <Link href="/admin/routes/new" className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-text">
          {t('admin.routes.new')}
        </Link>
      </div>
      {error ? (
        <Banner tone="error" action={<Button variant="secondary" onClick={() => void reload()}>{t('common.retry')}</Button>}>
          {t('admin.msg.saveFailed')}
        </Banner>
      ) : null}
      {!network && !error ? <Skeleton className="h-40" /> : null}
      {network && network.routes.length === 0 ? (
        <Card className="text-center">
          <p className="mb-3">{t('admin.routes.empty')}</p>
          <Link href="/admin/routes/new" className="font-medium text-primary underline">
            {t('admin.routes.new')}
          </Link>
        </Card>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {network?.routes.map((r) => (
          <li key={r.id}>
            <Link href={`/admin/routes/${r.id}`} className="block">
              <Card className={`hover:border-primary ${r.active ? '' : 'opacity-60'}`}>
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="h-4 w-4 rounded-full" style={{ background: r.colour }} />
                  <span className="font-semibold">{r.name}</span>
                  {!r.active ? <span className="text-sm text-muted">({t('admin.fleet.inactive')})</span> : null}
                </div>
                <p className="mt-1 text-sm text-muted">
                  {t('admin.routes.summary', { stops: r.stops.length, length: formatDistance(r.length_m), speed: r.typical_speed_kmh })}
                </p>
                <p className="mt-1 truncate text-sm text-muted">{r.stops.map((s) => s.name).join(' → ')}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
