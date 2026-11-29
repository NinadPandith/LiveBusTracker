import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { formatDistance, formatDuration, t, type TripSummary } from '@bus/shared';
import { supabase } from '@/lib/supabase';
import { BigButton, Body, Notice, Screen, Title } from '@/components/ui';

/** Trip summary (App Flow): duration, distance, stops passed, tracking gaps. */
export default function Summary() {
  const { tripId, note } = useLocalSearchParams<{ tripId: string; note?: string }>();
  const [summary, setSummary] = useState<TripSummary | null>(null);

  useEffect(() => {
    void supabase.rpc('trip_summary', { p_trip: tripId }).then(({ data }) => setSummary(data as TripSummary | null));
  }, [tripId]);

  return (
    <Screen>
      <Title>{t('driver.summary.title')}</Title>
      {note === 'auto' ? <Notice>{t('driver.msg.autoEnded')}</Notice> : null}
      {note === 'admin' ? <Notice>{t('driver.msg.endedByAdmin')}</Notice> : null}
      {summary ? (
        <>
          <Body>
            {t('driver.summary.body', {
              duration: formatDuration(summary.duration_s),
              distance: formatDistance(Number(summary.distance_m)),
              stops: summary.stops_passed,
            })}
          </Body>
          <Body>{summary.gaps > 0 ? t('driver.summary.gaps', { n: summary.gaps }) : t('driver.summary.noGaps')}</Body>
        </>
      ) : (
        <ActivityIndicator size="large" />
      )}
      <BigButton label={t('driver.summary.done')} onPress={() => router.replace('/choose')} />
    </Screen>
  );
}
