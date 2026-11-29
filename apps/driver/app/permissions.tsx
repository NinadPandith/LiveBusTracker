import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { t } from '@bus/shared';
import { batteryGuide, openBatterySettings } from '@/lib/battery';
import { BigButton, Body, Notice, Screen, Title } from '@/components/ui';

type Perm = 'none' | 'foreground' | 'always';

/** Permissions check (App Flow): location "All the time" + battery saver off. */
export default function Permissions() {
  const [perm, setPerm] = useState<Perm>('none');
  const [servicesOn, setServicesOn] = useState(true);

  const check = useCallback(async () => {
    const fg = await Location.getForegroundPermissionsAsync();
    const bg = await Location.getBackgroundPermissionsAsync();
    setPerm(bg.granted ? 'always' : fg.granted ? 'foreground' : 'none');
    setServicesOn(await Location.hasServicesEnabledAsync());
  }, []);

  useEffect(() => {
    void check();
    // Re-check when the driver comes back from the settings app.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void check());
    return () => sub.remove();
  }, [check]);

  async function allow() {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (!fg.granted) {
      if (!fg.canAskAgain) await Linking.openSettings();
      return check();
    }
    // Android 11+ sends the driver to settings to pick "Allow all the time".
    await Location.requestBackgroundPermissionsAsync();
    await check();
  }

  const webUrl = process.env.EXPO_PUBLIC_WEB_URL;

  return (
    <Screen scroll>
      <Title>{t('driver.perm.title')}</Title>
      <Body>{t('driver.perm.body')}</Body>
      {!servicesOn ? <Notice tone="error">{t('driver.msg.locationOff')}</Notice> : null}

      {perm === 'always' ? (
        <Notice>✓ {t('driver.perm.done')}</Notice>
      ) : (
        <>
          {perm === 'foreground' ? (
            <Notice tone="warning">{t('driver.msg.whileUsingOnly')}</Notice>
          ) : null}
          {perm === 'foreground' ? <Body muted>{t('driver.perm.background')}</Body> : null}
          <BigButton label={perm === 'foreground' ? t('driver.msg.fix') : t('driver.perm.allow')} onPress={() => void allow()} />
          {perm === 'foreground' && webUrl ? (
            <BigButton variant="secondary" label={t('driver.perm.useBrowser')} onPress={() => void Linking.openURL(`${webUrl}/drive`)} />
          ) : null}
        </>
      )}

      <View style={{ gap: 8 }}>
        <Notice tone="warning">{t('driver.perm.battery')}</Notice>
        {batteryGuide().map((step, i) => (
          <Body key={i}>{`${i + 1}. ${step}`}</Body>
        ))}
        <BigButton variant="secondary" label={t('driver.perm.batteryHow')} onPress={() => void openBatterySettings()} />
      </View>

      <BigButton label={t('driver.perm.continue')} variant="live" disabled={perm !== 'always'} onPress={() => router.replace('/choose')} />
    </Screen>
  );
}
