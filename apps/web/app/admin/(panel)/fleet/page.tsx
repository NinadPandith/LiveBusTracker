'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BUS_LABEL_MAX,
  maskPhone,
  normaliseIndianPhone,
  t,
  type Bus,
  type DriverRow,
  type Network,
} from '@bus/shared';
import { callFunction, getSupabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAdmin } from '@/components/admin/AdminContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, SelectField } from '@/components/ui/Field';
import { Banner } from '@/components/ui/Banner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

type Notice = { tone: 'success' | 'error'; text: string; pin?: string } | null;

export default function FleetPage() {
  const { org } = useAdmin();
  const supabase = getSupabase();
  const [buses, setBuses] = useState<Bus[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [routes, setRoutes] = useState<Network['routes']>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const [confirmBus, setConfirmBus] = useState<Bus | null>(null);

  const load = useCallback(async () => {
    const [b, d, n] = await Promise.all([
      supabase.from('buses').select('id, org_id, label, plate_number, default_route_id, active').eq('org_id', org.id).order('label'),
      supabase.from('drivers').select('id, org_id, name, phone, active, locked_until').eq('org_id', org.id).order('name'),
      supabase.rpc('get_network', { p_org: org.id }),
    ]);
    if (b.error || d.error) setNotice({ tone: 'error', text: t('admin.msg.saveFailed') });
    setBuses((b.data ?? []) as Bus[]);
    setDrivers((d.data ?? []) as DriverRow[]);
    setRoutes(((n.data as Network | null)?.routes ?? []));
  }, [supabase, org.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setBusActive(bus: Bus, active: boolean) {
    const { error } = await supabase.from('buses').update({ active }).eq('id', bus.id);
    if (error) setNotice({ tone: 'error', text: friendlyError(error) });
    await load();
  }

  async function driverAction(action: 'reset_pin' | 'deactivate' | 'activate', driver: DriverRow) {
    const { data: session } = await supabase.auth.getSession();
    const res = await callFunction<{ pin?: string }>('manage-driver', {
      body: { action, driver_id: driver.id },
      accessToken: session.session?.access_token,
    });
    if (res.status !== 200) return setNotice({ tone: 'error', text: t('admin.msg.saveFailed') });
    if (action === 'reset_pin' && res.data?.pin) {
      setNotice({ tone: 'success', text: `${driver.name}: ${t('admin.fleet.pinReset')}`, pin: res.data.pin });
    }
    await load();
  }

  return (
    <div className="space-y-6">
      {notice ? (
        <Banner tone={notice.tone} action={<Button variant="ghost" onClick={() => setNotice(null)}>✕</Button>}>
          {notice.text}
          {notice.pin ? (
            <>
              {' '}
              <strong className="text-lg tracking-widest">{t('admin.fleet.pinIs', { pin: notice.pin })}</strong>
              <span className="block text-sm">{t('admin.fleet.pinOnce')}</span>
            </>
          ) : null}
        </Banner>
      ) : null}

      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">{t('admin.fleet.buses')}</h1>
        <AddBus orgId={org.id} routes={routes} onAdded={load} onError={(text) => setNotice({ tone: 'error', text })} />
        {buses.length === 0 ? <p className="text-muted">{t('admin.fleet.noBuses')}</p> : null}
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {buses.map((bus) => (
            <BusRow
              key={bus.id}
              bus={bus}
              routes={routes}
              onSaved={load}
              onError={(text) => setNotice({ tone: 'error', text })}
              onToggle={() => (bus.active ? setConfirmBus(bus) : void setBusActive(bus, true))}
            />
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl font-semibold">{t('admin.fleet.drivers')}</h2>
        <AddDriver
          orgId={org.id}
          onAdded={async (name, pin) => {
            setNotice({ tone: 'success', text: `${name}: ${t('admin.fleet.driverAdded')}`, pin });
            await load();
          }}
          onError={(text) => setNotice({ tone: 'error', text })}
        />
        {drivers.length === 0 ? <p className="text-muted">{t('admin.fleet.noDrivers')}</p> : null}
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {drivers.map((d) => (
            <li key={d.id} className={`flex flex-wrap items-center gap-3 p-3 ${d.active ? '' : 'opacity-60'}`}>
              <span className="min-w-32 flex-1 font-medium">
                {d.name}
                {!d.active ? <span className="ml-2 text-sm text-muted">({t('admin.fleet.inactive')})</span> : null}
              </span>
              <span className="text-muted">{maskPhone(d.phone)}</span>
              {d.locked_until && new Date(d.locked_until) > new Date() ? (
                <span className="text-sm text-delayed">{t('admin.fleet.locked')}</span>
              ) : null}
              <Button variant="secondary" onClick={() => void driverAction('reset_pin', d)}>
                {t('admin.fleet.resetPin')}
              </Button>
              <Button variant="ghost" onClick={() => void driverAction(d.active ? 'deactivate' : 'activate', d)}>
                {d.active ? t('admin.fleet.deactivate') : t('admin.fleet.activate')}
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <ConfirmDialog
        open={confirmBus !== null}
        message={`${confirmBus?.label ?? ''}: ${t('admin.fleet.deactivateBusLive')}`}
        confirmLabel={t('admin.fleet.deactivate')}
        onCancel={() => setConfirmBus(null)}
        onConfirm={() => {
          if (confirmBus) void setBusActive(confirmBus, false);
          setConfirmBus(null);
        }}
      />
    </div>
  );
}

function RouteOptions({ routes }: { routes: Network['routes'] }) {
  return (
    <>
      <option value="">{t('admin.fleet.none')}</option>
      {routes.map((r) => (
        <option key={r.id} value={r.id}>{r.name}</option>
      ))}
    </>
  );
}

function AddBus({ orgId, routes, onAdded, onError }: { orgId: string; routes: Network['routes']; onAdded: () => Promise<void>; onError: (m: string) => void }) {
  const [label, setLabel] = useState('');
  const [plate, setPlate] = useState('');
  const [routeId, setRouteId] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await getSupabase().from('buses').insert({
      org_id: orgId,
      label: label.trim(),
      plate_number: plate.trim() || null,
      default_route_id: routeId || null,
    });
    setBusy(false);
    if (error) return onError(friendlyError(error));
    setLabel('');
    setPlate('');
    setRouteId('');
    await onAdded();
  }
  return (
    <Card>
      <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]" onSubmit={submit}>
        <Field label={t('admin.fleet.label')} required maxLength={BUS_LABEL_MAX} placeholder="Bus 3" value={label} onChange={(e) => setLabel(e.target.value)} />
        <Field label={t('admin.fleet.plate')} maxLength={20} placeholder="KA01AB1234" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} />
        <SelectField label={t('admin.fleet.defaultRoute')} value={routeId} onChange={(e) => setRouteId(e.target.value)}>
          <RouteOptions routes={routes} />
        </SelectField>
        <Button type="submit" disabled={busy}>{t('admin.fleet.addBus')}</Button>
      </form>
    </Card>
  );
}

function BusRow({ bus, routes, onSaved, onError, onToggle }: { bus: Bus; routes: Network['routes']; onSaved: () => Promise<void>; onError: (m: string) => void; onToggle: () => void }) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(bus.label);
  const [plate, setPlate] = useState(bus.plate_number ?? '');
  const [routeId, setRouteId] = useState(bus.default_route_id ?? '');
  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await getSupabase()
      .from('buses')
      .update({ label: label.trim(), plate_number: plate.trim() || null, default_route_id: routeId || null })
      .eq('id', bus.id);
    if (error) return onError(friendlyError(error));
    setEditing(false);
    await onSaved();
  }
  if (editing) {
    return (
      <li className="p-3">
        <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto_auto]" onSubmit={save}>
          <Field label={t('admin.fleet.label')} required maxLength={BUS_LABEL_MAX} value={label} onChange={(e) => setLabel(e.target.value)} />
          <Field label={t('admin.fleet.plate')} maxLength={20} value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} />
          <SelectField label={t('admin.fleet.defaultRoute')} value={routeId} onChange={(e) => setRouteId(e.target.value)}>
            <RouteOptions routes={routes} />
          </SelectField>
          <Button type="submit">{t('common.save')}</Button>
          <Button type="button" variant="secondary" onClick={() => setEditing(false)}>{t('common.cancel')}</Button>
        </form>
      </li>
    );
  }
  const route = routes.find((r) => r.id === bus.default_route_id);
  return (
    <li className={`flex flex-wrap items-center gap-3 p-3 ${bus.active ? '' : 'opacity-60'}`}>
      <span className="min-w-24 flex-1 font-medium">
        {bus.label}
        {!bus.active ? <span className="ml-2 text-sm text-muted">({t('admin.fleet.inactive')})</span> : null}
      </span>
      <span className="text-muted">{bus.plate_number ?? '—'}</span>
      <span className="text-muted">{route?.name ?? '—'}</span>
      <Button variant="secondary" onClick={() => setEditing(true)}>{t('admin.fleet.edit')}</Button>
      <Button variant="ghost" onClick={onToggle}>
        {bus.active ? t('admin.fleet.deactivate') : t('admin.fleet.activate')}
      </Button>
    </li>
  );
}

function AddDriver({ orgId, onAdded, onError }: { orgId: string; onAdded: (name: string, pin: string) => Promise<void>; onError: (m: string) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const normalised = normaliseIndianPhone(phone);
    if (!normalised) return onError(t('admin.msg.phoneFormat'));
    setBusy(true);
    const { data: session } = await getSupabase().auth.getSession();
    const res = await callFunction<{ pin?: string; error?: string }>('manage-driver', {
      body: { action: 'create', org_id: orgId, name: name.trim(), phone: normalised },
      accessToken: session.session?.access_token,
    });
    setBusy(false);
    if (res.status === 409) return onError(t('admin.msg.duplicatePhone'));
    if (res.status !== 200 || !res.data?.pin) return onError(t('admin.msg.saveFailed'));
    const added = name.trim();
    setName('');
    setPhone('');
    await onAdded(added, res.data.pin);
  }
  return (
    <Card>
      <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={submit}>
        <Field label={t('admin.fleet.name')} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label={t('admin.fleet.phone')} required inputMode="tel" autoComplete="off" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Button type="submit" disabled={busy}>{t('admin.fleet.addDriver')}</Button>
      </form>
    </Card>
  );
}
