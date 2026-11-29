'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { t } from '@bus/shared';
import { getSupabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';

type Mode = 'signIn' | 'signUp';

export default function AdminLogin() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const supabase = getSupabase();
    if (mode === 'signIn') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setMessage({ tone: 'error', text: t('admin.signIn.failed') });
      router.replace('/admin');
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/admin` },
      });
      setBusy(false);
      if (error) return setMessage({ tone: 'error', text: t('admin.msg.saveFailed') });
      if (data.session) return router.replace('/admin');
      setMessage({ tone: 'success', text: t('admin.signUp.done') });
      setMode('signIn');
    }
  }

  async function magicLink() {
    if (!email) return;
    setBusy(true);
    const { error } = await getSupabase().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/admin`, shouldCreateUser: false },
    });
    setBusy(false);
    setMessage(error ? { tone: 'error', text: t('admin.signIn.failed') } : { tone: 'success', text: t('admin.signIn.magicSent') });
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-4">
      <Card>
        <h1 className="mb-4 text-xl font-semibold">
          {mode === 'signIn' ? t('admin.signIn.title') : t('admin.signUp.title')}
        </h1>
        <form className="space-y-3" onSubmit={submit}>
          <Field label={t('admin.signIn.email')} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field
            label={t('admin.signIn.password')}
            type="password"
            autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
          <Button type="submit" className="w-full" disabled={busy}>
            {mode === 'signIn' ? t('common.signIn') : t('admin.signUp.button')}
          </Button>
        </form>
        {mode === 'signIn' ? (
          <div className="mt-3 flex flex-col gap-1">
            <Button variant="ghost" onClick={magicLink} disabled={busy || !email}>
              {t('admin.signIn.magic')}
            </Button>
            <Button variant="ghost" onClick={() => setMode('signUp')}>
              {t('admin.signIn.noAccount')}
            </Button>
          </div>
        ) : (
          <Button variant="ghost" className="mt-3 w-full" onClick={() => setMode('signIn')}>
            {t('common.back')}
          </Button>
        )}
      </Card>
    </main>
  );
}
