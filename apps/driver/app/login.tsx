import { useState } from 'react';
import { router } from 'expo-router';
import { PIN_LENGTH, normaliseIndianPhone, t, type DriverLoginResponse } from '@bus/shared';
import { functionUrl, supabase, supabaseAnonKey } from '@/lib/supabase';
import { BigButton, Input, Notice, Screen, Title } from '@/components/ui';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn() {
    const normalised = normaliseIndianPhone(phone);
    if (!normalised) return setError(t('admin.msg.phoneFormat'));
    if (pin.length !== PIN_LENGTH) return setError(t('driver.login.pin'));
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(functionUrl('driver-login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}` },
        body: JSON.stringify({ phone: normalised, pin }),
      });
      const data = (await res.json()) as DriverLoginResponse;
      if ('access_token' in data) {
        await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
        router.replace('/permissions');
        return;
      }
      if (data.error === 'wrong_pin') setError(t('driver.msg.wrongPin', { n: data.tries_left }));
      else if (data.error === 'locked') setError(t('driver.msg.locked'));
      else if (data.error === 'not_registered') setError(t('driver.msg.notRegistered'));
      else setError(t('driver.msg.network'));
    } catch {
      setError(t('driver.msg.network'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll>
      <Title>{t('driver.pwa.title')}</Title>
      <Input label={t('driver.login.phone')} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" value={phone} onChangeText={setPhone} placeholder="98765 43210" />
      <Input
        label={t('driver.login.pin')}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={PIN_LENGTH}
        value={pin}
        onChangeText={(v) => setPin(v.replace(/\D/g, ''))}
        onSubmitEditing={() => void signIn()}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <BigButton label={t('driver.login.button')} onPress={() => void signIn()} busy={busy} />
    </Screen>
  );
}
