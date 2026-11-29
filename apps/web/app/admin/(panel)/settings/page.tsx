'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { t } from '@bus/shared';
import { getSupabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAdmin } from '@/components/admin/AdminContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, SelectField } from '@/components/ui/Field';
import { Banner } from '@/components/ui/Banner';

const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'UTC'];

interface Admin {
  user_id: string;
  email: string;
  role: 'owner' | 'admin';
}

/** A print-ready A4 poster: org name, big QR code and the link as text. */
async function posterDataUrl(orgName: string, link: string): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1240; // A4 at 150 dpi
  canvas.height = 1754;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText(orgName, canvas.width / 2, 200, 1100);
  ctx.font = '56px system-ui, sans-serif';
  ctx.fillText(t('admin.settings.qrTitle'), canvas.width / 2, 300, 1100);
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, link, { width: 900, margin: 2, errorCorrectionLevel: 'M' });
  ctx.drawImage(qr, (canvas.width - 900) / 2, 400);
  ctx.font = '44px system-ui, sans-serif';
  ctx.fillText(link.replace(/^https?:\/\//, ''), canvas.width / 2, 1420, 1100);
  return canvas.toDataURL('image/png');
}

export default function SettingsPage() {
  const { org, reloadOrgs } = useAdmin();
  const supabase = getSupabase();
  const [name, setName] = useState(org.name);
  const [timezone, setTimezone] = useState(org.timezone);
  const [qr, setQr] = useState<string | null>(null);
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [link, setLink] = useState('');

  const loadAdmins = useCallback(async () => {
    const { data } = await supabase.rpc('list_admins', { p_org: org.id });
    setAdmins((data ?? []) as Admin[]);
  }, [supabase, org.id]);

  useEffect(() => {
    const url = `${window.location.origin}/t/${org.slug}`;
    setLink(url);
    void QRCode.toDataURL(url, { width: 320, margin: 1 }).then(setQr);
    void loadAdmins();
  }, [org.slug, loadAdmins]);

  async function saveOrg(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('organisations').update({ name: name.trim(), timezone }).eq('id', org.id);
    setNotice(error ? { tone: 'error', text: friendlyError(error) } : { tone: 'success', text: t('admin.settings.saved') });
    if (!error) await reloadOrgs();
  }

  async function invite(e: FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase.rpc('invite_admin', { p_org: org.id, p_email: email });
    if (error) return setNotice({ tone: 'error', text: t('admin.msg.saveFailed') });
    if (data === false) return setNotice({ tone: 'error', text: t('admin.settings.inviteMissing') });
    setEmail('');
    setNotice({ tone: 'success', text: t('admin.settings.invited') });
    await loadAdmins();
  }

  async function downloadPoster() {
    const a = document.createElement('a');
    a.href = await posterDataUrl(org.name, link);
    a.download = `${org.slug}-bus-qr.png`;
    a.click();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t('admin.settings.title')}</h1>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

      <Card className="space-y-3">
        <p className="font-medium">{t('admin.settings.link')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="flex-1 break-all rounded bg-surface-2 px-3 py-2">{link}</code>
          <Button
            variant="secondary"
            onClick={() => {
              void navigator.clipboard.writeText(link).then(() => setNotice({ tone: 'success', text: t('admin.settings.copied') }));
            }}
          >
            {t('admin.settings.copy')}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL, nothing to optimise
            <img src={qr} alt={`QR code for ${link}`} width={160} height={160} className="rounded border border-border bg-white p-1" />
          ) : null}
          <Button onClick={() => void downloadPoster()}>{t('admin.settings.downloadQr')}</Button>
        </div>
      </Card>

      <Card>
        <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={saveOrg}>
          <Field label={t('admin.settings.name')} required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <SelectField label={t('admin.settings.timezone')} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </SelectField>
          <Button type="submit">{t('common.save')}</Button>
        </form>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">{t('admin.settings.admins')}</h2>
        <ul className="space-y-1">
          {admins.map((a) => (
            <li key={a.user_id} className="flex justify-between gap-2">
              <span>{a.email}</span>
              <span className="text-sm text-muted">{a.role === 'owner' ? t('admin.settings.owner') : t('admin.settings.admin')}</span>
            </li>
          ))}
        </ul>
        <form className="grid items-end gap-3 sm:grid-cols-[1fr_auto]" onSubmit={invite}>
          <Field label={t('admin.settings.invite')} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} hint={t('admin.settings.inviteHint')} />
          <Button type="submit">{t('common.save')}</Button>
        </form>
      </Card>
    </div>
  );
}
