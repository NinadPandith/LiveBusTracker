import * as Device from 'expo-device';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Application from 'expo-application';
import { Linking, Platform } from 'react-native';
import { t, type MessageKey } from '@bus/shared';

/**
 * Battery savers on Xiaomi, Oppo, Vivo and friends kill background apps
 * (PRD top risk). Steps per brand live in en.json (driver.battery.*); the
 * "Show me how" button opens the closest settings page.
 */
const BRANDS = ['xiaomi', 'redmi', 'poco', 'oppo', 'realme', 'oneplus', 'vivo', 'iqoo', 'samsung', 'huawei'] as const;

export function batteryGuide(): string[] {
  const brand = (Device.manufacturer ?? Device.brand ?? '').toLowerCase();
  const key = (BRANDS as readonly string[]).includes(brand) ? `driver.battery.${brand}` : 'driver.battery.default';
  return t(key as MessageKey).split('\n');
}

export async function openBatterySettings(): Promise<void> {
  if (Platform.OS !== 'android') return Linking.openSettings();
  try {
    // Asks directly: "Let app always run in background?"
    await IntentLauncher.startActivityAsync('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', {
      data: `package:${Application.applicationId}`,
    });
  } catch {
    try {
      await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
    } catch {
      await Linking.openSettings();
    }
  }
}
