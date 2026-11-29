'use client';
import { useState, type FormEvent } from 'react';
import { slugify, t, type OrgType } from '@bus/shared';
import { getSupabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { Button } from '@/components/ui/Button';
import { Field, SelectField } from '@/components/ui/Field';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';

const types: { value: OrgType; label: string }[] = [
  { value: 'college', label: t('admin.onboard.typeCollege') },
  { value: 'school', label: t('admin.onboard.typeSchool') },
  { value: 'company', label: t('admin.onboard.typeCompany') },
  { value: 'city', label: t('admin.onboard.typeCity') },
];

/** First admin creates the organisation (App Flow: Admin login → Create org). */
export function Onboarding({ onCreated }: { onCreated: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [type, setType] = useState<OrgType>('college');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const effectiveSlug = slugEdited ? slug : slugify(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: rpcError } = await getSupabase().rpc('create_organisation', {
      p_name: name.trim(),
      p_slug: effectiveSlug,
      p_type: type,
    });
    setBusy(false);
    if (rpcError) {
      setError(friendlyError(rpcError));
      if (rpcError.message.includes('slug_taken') && rpcError.hint) {
        setSlug(rpcError.hint);
        setSlugEdited(true);
      }
      return;
    }
    await onCreated();
  }

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
      <Card>
        <h1 className="mb-1 text-xl font-semibold">{t('admin.onboard.title')}</h1>
        <p className="mb-4 text-sm text-muted">{t('admin.msg.notAdmin')}</p>
        <form className="space-y-3" onSubmit={submit}>
          <Field label={t('admin.onboard.name')} required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <Field
            label={t('admin.onboard.slug')}
            required
            pattern="[a-z0-9-]{3,40}"
            value={effectiveSlug}
            onChange={(e) => {
              setSlug(e.target.value.toLowerCase());
              setSlugEdited(true);
            }}
            hint={t('admin.onboard.hint', { link: `${origin}/t/${effectiveSlug || '…'}` })}
          />
          <SelectField label={t('admin.onboard.type')} value={type} onChange={(e) => setType(e.target.value as OrgType)}>
            {types.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </SelectField>
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button type="submit" className="w-full" disabled={busy}>
            {t('admin.onboard.create')}
          </Button>
        </form>
      </Card>
    </main>
  );
}
