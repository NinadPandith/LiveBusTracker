// Expo's default Metro config already understands pnpm workspaces
// (packages/shared is resolved from the monorepo root).
const { getDefaultConfig } = require('expo/metro-config');
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = process.env.SENTRY_DSN || process.env.EXPO_PUBLIC_SENTRY_DSN
  ? getSentryExpoConfig(__dirname)
  : getDefaultConfig(__dirname);
