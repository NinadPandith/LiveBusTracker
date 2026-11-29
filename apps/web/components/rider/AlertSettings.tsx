'use client';
import { useEffect, useState } from 'react';
import { ALERT_LEAD_OPTIONS_MIN, DEFAULT_ALERT_LEAD_MIN, t } from '@bus/shared';
import { keys } from '@/lib/storage';
import { isIos, isStandalone } from '@/lib/rider';
import { pushSupported, subscribeAlert, unsubscribeAlert } from '@/lib/push';
import { useLocalState } from '@/hooks/useLocalState';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';

interface SavedAlert {
  routeId: string;
  stopId: string;
  lead: number;
}

type Blocker = 'iphone' | 'unsupported' | 'blocked' | null;

/** Alert settings (App Flow): lead time 3 / 5 / 10 min, on/off, push-denied and iPhone states. */
export function AlertSettings({
  slug,
  routeId,
  stopId,
  stopName,
  busLabel,
}: {
  slug: string;
  routeId: string;
  stopId: string;
  stopName: string;
  busLabel: string;
}) {
  const [saved, setSaved] = useLocalState<SavedAlert | null>(keys.alert(slug), null);
  const [lead, setLead] = useState<number>(DEFAULT_ALERT_LEAD_MIN);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [blocker, setBlocker] = useState<Blocker>(null);
  const on = saved !== null && saved.routeId === routeId && saved.stopId === stopId;

  useEffect(() => {
    if (isIos() && !isStandalone()) setBlocker('iphone');
    else if (!pushSupported()) setBlocker('unsupported');
    else if (Notification.permission === 'denied') setBlocker('blocked');
    if (on) setLead(saved.lead);
  }, [on, saved]);

  async function turnOn(leadMin: number) {
    setBusy(true);
    setMessage(null);
    const { result } = await subscribeAlert(routeId, stopId, leadMin);
    setBusy(false);
    if (result === 'denied') {
      setBlocker('blocked');
      return;
    }
    if (result === 'failed') return setMessage({ tone: 'error', text: t('admin.msg.saveFailed') });
    setSaved({ routeId, stopId, lead: leadMin });
    setMessage({ tone: 'success', text: t('rider.alert.on', { bus: busLabel, min: leadMin, stop: stopName }) });
  }

  async function turnOff() {
    setBusy(true);
    await unsubscribeAlert();
    setBusy(false);
    setSaved(null);
    setMessage({ tone: 'info', text: t('rider.alert.off') });
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
      <h2 className="font-semibold">{t('rider.alert.title')}</h2>
      {blocker === 'iphone' ? <Banner>{t('rider.alert.iphone')}</Banner> : null}
      {blocker === 'unsupported' ? <Banner>{t('rider.alert.unsupported')}</Banner> : null}
      {blocker === 'blocked' ? <Banner tone="warning">{t('rider.msg.alertsBlocked')}</Banner> : null}
      {blocker === null ? (
        <>
          <fieldset>
            <legend className="mb-2">{t('rider.alert.lead', { min: lead })}</legend>
            <div className="flex gap-2">
              {ALERT_LEAD_OPTIONS_MIN.map((m) => (
                <label key={m} className={`flex min-h-11 min-w-16 cursor-pointer items-center justify-center rounded-lg border px-3 ${lead === m ? 'border-primary bg-surface font-semibold' : 'border-border'}`}>
                  <input
                    type="radio"
                    name="lead"
                    className="sr-only"
                    value={m}
                    checked={lead === m}
                    onChange={() => {
                      setLead(m);
                      if (on) void turnOn(m);
                    }}
                  />
                  {t('common.min', { min: m })}
                </label>
              ))}
            </div>
          </fieldset>
          {on ? (
            <Button variant="secondary" disabled={busy} onClick={() => void turnOff()}>
              {t('rider.alert.turnOff')}
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => void turnOn(lead)}>
              {t('rider.bus.alertMe')}
            </Button>
          )}
        </>
      ) : null}
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
    </div>
  );
}
