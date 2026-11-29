import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { supabase } from '@/lib/supabase';
import { activeTrip } from '@/lib/state';
import { Screen } from '@/components/ui';

/** Decides where the driver lands: login → permissions → trip or choose (App Flow). */
export default function Gate() {
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return router.replace('/login');
      const fg = await Location.getForegroundPermissionsAsync();
      const bg = await Location.getBackgroundPermissionsAsync();
      if (!fg.granted || !bg.granted) return router.replace('/permissions');
      if (activeTrip.get()) return router.replace('/trip');
      router.replace('/choose');
    })();
  }, []);
  return (
    <Screen>
      <ActivityIndicator size="large" style={{ flex: 1 }} />
    </Screen>
  );
}
