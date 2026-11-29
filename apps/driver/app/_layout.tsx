import '@/tasks/location-task'; // registers the background task before anything else
import * as Sentry from '@sentry/react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
if (dsn) {
  // Crash reports from drivers' phones we can't see (Tech Stack: Sentry free tier).
  Sentry.init({ dsn, tracesSampleRate: 0, sendDefaultPii: false });
}

function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
    </SafeAreaProvider>
  );
}

export default dsn ? Sentry.wrap(RootLayout) : RootLayout;
